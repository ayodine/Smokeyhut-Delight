-- Redesign V2 Phase 1: Catalog Groups, Order State Separation, Payment Audit Tables, Indexes & RPC Security
-- Isolated migration for Smokeyhut Delight Redesign V2

-- ── 1. CANONICAL CATEGORIES ───────────────────────────────────
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS sort_order int4 NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS description text;

INSERT INTO public.categories (id, label, sort_order, is_active, description) VALUES
  ('guineafowl', 'Guinea Fowl',    1, true, 'Signature firewood-smoked guinea fowl cuts & birds'),
  ('foods',      'Foods',          2, true, 'Firewood jollof, native rice & hearty bowls'),
  ('combo',      'Combos & Packs', 3, true, 'Sharing boxes, party packs & seasonal bundles'),
  ('chicken',    'Chicken',        4, true, 'Smoked whole & chopped chicken'),
  ('drinks',     'Drinks',         5, true, 'Chilled zobo & traditional beverages'),
  ('sides',      'Sides & Extras', 6, true, 'Kilishi, peppered gizzard & add-on packs')
ON CONFLICT (id) DO UPDATE SET
  label       = EXCLUDED.label,
  sort_order  = EXCLUDED.sort_order,
  is_active   = EXCLUDED.is_active,
  description = COALESCE(EXCLUDED.description, public.categories.description);

-- ── 2. PRODUCTS EXTENSIONS & PARENT CATALOG GROUPS ────────────
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS collection_tags text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS is_mock boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sku text;

CREATE TABLE IF NOT EXISTS public.catalog_groups (
  id              text PRIMARY KEY,
  slug            text NOT NULL UNIQUE,
  name            text NOT NULL,
  category_id     text REFERENCES public.categories(id) ON DELETE SET NULL,
  description     text,
  short_desc      text,
  image           text,
  badge           text,
  collection_tags text[] NOT NULL DEFAULT '{}'::text[],
  sort_order      int4 NOT NULL DEFAULT 0,
  is_active       boolean NOT NULL DEFAULT true,
  is_mock         boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.catalog_groups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read catalog_groups" ON public.catalog_groups;
CREATE POLICY "Public read catalog_groups"
  ON public.catalog_groups FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Staff manage catalog_groups" ON public.catalog_groups;
CREATE POLICY "Staff manage catalog_groups"
  ON public.catalog_groups FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE TABLE IF NOT EXISTS public.catalog_group_items (
  group_id      text NOT NULL REFERENCES public.catalog_groups(id) ON DELETE CASCADE,
  product_id    bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_label text NOT NULL,
  sort_order    int4 NOT NULL DEFAULT 0,
  is_default    boolean NOT NULL DEFAULT false,
  PRIMARY KEY (group_id, product_id)
);

ALTER TABLE public.catalog_group_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read catalog_group_items" ON public.catalog_group_items;
CREATE POLICY "Public read catalog_group_items"
  ON public.catalog_group_items FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Staff manage catalog_group_items" ON public.catalog_group_items;
CREATE POLICY "Staff manage catalog_group_items"
  ON public.catalog_group_items FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- ── 3. SEPARATE PAYMENT & FULFILLMENT STATE + ORDER SNAPSHOTS ─
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_status     text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS fulfillment_status text NOT NULL DEFAULT 'awaiting_payment',
  ADD COLUMN IF NOT EXISTS idempotency_key    text,
  ADD COLUMN IF NOT EXISTS version            int4 NOT NULL DEFAULT 1;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_idempotency_key_unique'
  ) THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_idempotency_key_unique UNIQUE (idempotency_key);
  END IF;
END $$;

UPDATE public.orders
SET
  payment_status = CASE
    WHEN status = 'cancelled' THEN 'reversed'
    WHEN paid_at IS NOT NULL OR status IN ('processing', 'shipped', 'delivered') THEN 'paid'
    WHEN status = 'pending_payment' THEN 'pending'
    ELSE 'pending'
  END,
  fulfillment_status = CASE
    WHEN status = 'cancelled' THEN 'cancelled'
    WHEN status = 'delivered' THEN 'delivered'
    WHEN status = 'shipped' OR lower(COALESCE(delivery_status, '')) = 'in transit' THEN 'dispatched'
    WHEN lower(COALESCE(packaging_status, '')) = 'packaged' THEN 'packaged'
    WHEN status = 'pending_payment' THEN 'awaiting_payment'
    WHEN paid_at IS NOT NULL OR status = 'processing' THEN 'payment_confirmed'
    ELSE 'pending'
  END
WHERE payment_status = 'pending' AND fulfillment_status = 'awaiting_payment';

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS sku           text,
  ADD COLUMN IF NOT EXISTS variant_label text,
  ADD COLUMN IF NOT EXISTS group_id      text;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'order_items' AND column_name = 'line_total'
  ) THEN
    ALTER TABLE public.order_items
      ADD COLUMN line_total numeric GENERATED ALWAYS AS (COALESCE(qty, 1) * COALESCE(price, 0)) STORED;
  END IF;
END $$;

-- ── 4. PAYMENT ATTEMPTS, WEBHOOK DEDUPLICATION, HISTORY & OUTBOX ─
CREATE TABLE IF NOT EXISTS public.payment_attempts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     text NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  reference    text NOT NULL UNIQUE,
  amount_kobo  bigint NOT NULL,
  status       text NOT NULL DEFAULT 'initialized',
  channel      text,
  raw_response jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_attempts_order_id ON public.payment_attempts(order_id);
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage payment_attempts" ON public.payment_attempts;
CREATE POLICY "Staff manage payment_attempts"
  ON public.payment_attempts FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider     text NOT NULL DEFAULT 'paystack',
  event_key    text NOT NULL UNIQUE,
  reference    text,
  event_type   text NOT NULL,
  payload      jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_ref ON public.payment_webhook_events(reference);
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff read payment_webhook_events" ON public.payment_webhook_events;
CREATE POLICY "Staff read payment_webhook_events"
  ON public.payment_webhook_events FOR SELECT TO authenticated
  USING (public.is_staff());

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    text NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  from_status text,
  to_status   text NOT NULL,
  actor_id    uuid,
  actor_role  text,
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order ON public.order_status_history(order_id, created_at DESC);
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage order_status_history" ON public.order_status_history;
CREATE POLICY "Staff manage order_status_history"
  ON public.order_status_history FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Customer read own order_status_history" ON public.order_status_history;
CREATE POLICY "Customer read own order_status_history"
  ON public.order_status_history FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_status_history.order_id AND o.user_id = auth.uid())
  );

CREATE TABLE IF NOT EXISTS public.domain_event_outbox (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type     text NOT NULL,
  entity_type    text NOT NULL,
  entity_id      text NOT NULL,
  entity_version int4 NOT NULL DEFAULT 1,
  scope          text NOT NULL,
  payload        jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_domain_event_outbox_scope ON public.domain_event_outbox(scope, occurred_at DESC);
ALTER TABLE public.domain_event_outbox ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff read domain_event_outbox" ON public.domain_event_outbox;
CREATE POLICY "Staff read domain_event_outbox"
  ON public.domain_event_outbox FOR SELECT TO authenticated
  USING (public.is_staff());

-- ── 5. COMPOSITE KEYSET & CATALOG INDEXES ─────────────────────
CREATE INDEX IF NOT EXISTS idx_orders_fulfillment_cursor
  ON public.orders(fulfillment_status, created_at DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_orders_payment_cursor
  ON public.orders(payment_status, created_at DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_orders_status_cursor
  ON public.orders(status, created_at DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_active_cat
  ON public.products(category_id, is_active)
  WHERE deleted_at IS NULL;

-- ── 6. HARDEN STAFF LIFECYCLE RPC GRANTS (REVOKE ANON) ────────
REVOKE EXECUTE ON FUNCTION public.confirm_rider_collection(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.confirm_rider_collection(text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.mark_order_delivered(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.mark_order_delivered(text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.accept_order_delivery(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.accept_order_delivery(text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.decline_order_delivery(text, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.decline_order_delivery(text, text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.confirm_order_packaging(text, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.confirm_order_packaging(text, text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.mark_store_pickup_collected(text, text, text, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.mark_store_pickup_collected(text, text, text, text) TO authenticated, service_role;

