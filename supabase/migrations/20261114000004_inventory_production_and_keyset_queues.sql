-- Redesign V2 Phases 7-9: Production Batch & Recipe Model (Grill + Foods),
-- Keyset-Paginated Operational Queues & PII-Stripped Realtime Outbox Envelopes

-- ── 1. UNIT CONVERSION HELPER FOR RECIPES & INVENTORY ─────────
CREATE OR REPLACE FUNCTION public.convert_inventory_unit(
  p_qty       numeric,
  p_from_unit text,
  p_to_unit   text
)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_from text := lower(trim(COALESCE(p_from_unit, '')));
  v_to   text := lower(trim(COALESCE(p_to_unit, '')));
BEGIN
  IF v_from = v_to OR v_from = '' OR v_to = '' THEN
    RETURN p_qty;
  END IF;

  -- Mass conversions
  IF v_from IN ('g', 'gram', 'grams') AND v_to IN ('kg', 'kilogram', 'kilograms') THEN
    RETURN p_qty / 1000.0;
  ELSIF v_from IN ('kg', 'kilogram', 'kilograms') AND v_to IN ('g', 'gram', 'grams') THEN
    RETURN p_qty * 1000.0;
  END IF;

  -- Volume conversions
  IF v_from IN ('ml', 'milliliter', 'milliliters') AND v_to IN ('l', 'liter', 'liters', 'litre', 'litres') THEN
    RETURN p_qty / 1000.0;
  ELSIF v_from IN ('l', 'liter', 'liters', 'litre', 'litres') AND v_to IN ('ml', 'milliliter', 'milliliters') THEN
    RETURN p_qty * 1000.0;
  ELSIF v_from IN ('cl') AND v_to IN ('l', 'liter', 'liters', 'litre', 'litres') THEN
    RETURN p_qty / 100.0;
  ELSIF v_from IN ('l', 'liter', 'liters', 'litre', 'litres') AND v_to IN ('cl') THEN
    RETURN p_qty * 100.0;
  ELSIF v_from IN ('cl') AND v_to IN ('ml', 'milliliter', 'milliliters') THEN
    RETURN p_qty * 10.0;
  ELSIF v_from IN ('ml', 'milliliter', 'milliliters') AND v_to IN ('cl') THEN
    RETURN p_qty / 10.0;
  END IF;

  -- Discrete count conversions
  IF v_from IN ('unit', 'units', 'pc', 'pcs', 'piece', 'pieces', 'bowl', 'bowls', 'bottle', 'bottles')
     AND v_to IN ('unit', 'units', 'pc', 'pcs', 'piece', 'pieces', 'bowl', 'bowls', 'bottle', 'bottles') THEN
    RETURN p_qty;
  END IF;

  RAISE EXCEPTION 'Incompatible inventory unit conversion from "%" to "%".', p_from_unit, p_to_unit;
END;
$$;

-- ── 2. RECIPES & MASTER PRODUCTION BATCHES (GRILL + FOODS) ────
CREATE TABLE IF NOT EXISTS public.product_recipes (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id         bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  ingredient_item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  qty_per_unit       numeric NOT NULL CHECK (qty_per_unit > 0),
  recipe_unit        text NOT NULL DEFAULT 'units',
  yield_units        numeric NOT NULL DEFAULT 1 CHECK (yield_units > 0),
  notes              text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, ingredient_item_id)
);

ALTER TABLE public.product_recipes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage product_recipes" ON public.product_recipes;
CREATE POLICY "Staff manage product_recipes"
  ON public.product_recipes FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE TABLE IF NOT EXISTS public.production_batches (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code text NOT NULL UNIQUE,
  category   text NOT NULL DEFAULT 'foods',
  batch_date date NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'closed', 'cancelled')),
  notes      text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at  timestamptz
);

ALTER TABLE public.production_batches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage production_batches" ON public.production_batches;
CREATE POLICY "Staff manage production_batches"
  ON public.production_batches FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE TABLE IF NOT EXISTS public.production_batch_branches (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id     uuid NOT NULL REFERENCES public.production_batches(id) ON DELETE CASCADE,
  store_id     bigint REFERENCES public.stores(id) ON DELETE SET NULL,
  product_id   bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  planned_qty  numeric NOT NULL DEFAULT 0,
  produced_qty numeric NOT NULL DEFAULT 0,
  waste_qty    numeric NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.production_batch_branches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage production_batch_branches" ON public.production_batch_branches;
CREATE POLICY "Staff manage production_batch_branches"
  ON public.production_batch_branches FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- ── 3. KEYSET-PAGINATED OPERATIONAL QUEUE RPCs ────────────────
CREATE OR REPLACE FUNCTION public.get_orders_queue_page(
  p_store_id          int         DEFAULT NULL,
  p_status            text        DEFAULT NULL,
  p_search            text        DEFAULT NULL,
  p_cursor_created_at timestamptz DEFAULT NULL,
  p_cursor_id         text        DEFAULT NULL,
  p_limit             int         DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lim   int  := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_q     text := NULLIF(trim(COALESCE(p_search, '')), '');
  v_rows  jsonb;
  v_more  boolean := false;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  WITH filtered AS (
    SELECT
      o.id,
      o.store_id,
      o.customer_name,
      o.customer_phone,
      o.delivery_address,
      o.delivery_zone,
      o.total,
      o.delivery_fee,
      o.status,
      o.payment_status,
      o.fulfillment_status,
      o.packaging_status,
      o.delivery_status,
      o.rider_name,
      o.is_preorder,
      o.scheduled_delivery_date,
      o.created_at,
      o.version
    FROM public.orders o
    WHERE o.deleted_at IS NULL
      AND (p_store_id IS NULL OR o.store_id = p_store_id)
      AND (p_status IS NULL OR p_status = 'all' OR o.status = p_status)
      AND (
        v_q IS NULL
        OR o.id ILIKE '%' || v_q || '%'
        OR o.customer_name ILIKE '%' || v_q || '%'
        OR o.customer_phone ILIKE '%' || v_q || '%'
      )
      AND (
        p_cursor_created_at IS NULL
        OR (o.created_at, o.id) < (p_cursor_created_at, p_cursor_id)
      )
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT v_lim + 1
  ),
  page AS (SELECT * FROM filtered LIMIT v_lim)
  SELECT
    COALESCE((SELECT jsonb_agg(to_jsonb(pg)) FROM page pg), '[]'::jsonb),
    ((SELECT count(*) FROM filtered) > v_lim)
  INTO v_rows, v_more;

  RETURN jsonb_build_object(
    'rows', v_rows,
    'has_more', COALESCE(v_more, false)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_orders_queue_page(int, text, text, timestamptz, text, int) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_orders_queue_page(int, text, text, timestamptz, text, int) TO authenticated, service_role;


CREATE OR REPLACE FUNCTION public.get_packaging_queue_page(
  p_store_id          int         DEFAULT NULL,
  p_cursor_created_at timestamptz DEFAULT NULL,
  p_cursor_id         text        DEFAULT NULL,
  p_limit             int         DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lim  int := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_rows jsonb;
  v_more boolean := false;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  WITH filtered AS (
    SELECT
      o.id,
      o.store_id,
      o.customer_name,
      o.delivery_zone,
      o.packaging_status,
      o.delivery_status,
      o.status,
      o.scheduled_delivery_date,
      o.created_at
    FROM public.orders o
    WHERE o.deleted_at IS NULL
      AND o.status NOT IN ('cancelled', 'delivered', 'pending_payment')
      AND COALESCE(o.packaging_status, 'ready_for_fulfillment') != 'packaged'
      AND (p_store_id IS NULL OR o.store_id = p_store_id)
      AND (
        p_cursor_created_at IS NULL
        OR (o.created_at, o.id) < (p_cursor_created_at, p_cursor_id)
      )
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT v_lim + 1
  ),
  page AS (SELECT * FROM filtered LIMIT v_lim)
  SELECT
    COALESCE((SELECT jsonb_agg(to_jsonb(pg)) FROM page pg), '[]'::jsonb),
    ((SELECT count(*) FROM filtered) > v_lim)
  INTO v_rows, v_more;

  RETURN jsonb_build_object('rows', v_rows, 'has_more', COALESCE(v_more, false));
END;
$$;

REVOKE ALL ON FUNCTION public.get_packaging_queue_page(int, timestamptz, text, int) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_packaging_queue_page(int, timestamptz, text, int) TO authenticated, service_role;


CREATE OR REPLACE FUNCTION public.get_dispatch_board_page(
  p_store_id          int         DEFAULT NULL,
  p_cursor_created_at timestamptz DEFAULT NULL,
  p_cursor_id         text        DEFAULT NULL,
  p_limit             int         DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lim  int := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_rows jsonb;
  v_more boolean := false;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  WITH filtered AS (
    SELECT
      o.id,
      o.store_id,
      o.customer_name,
      o.delivery_address,
      o.delivery_zone,
      o.delivery_fee,
      o.packaging_status,
      o.delivery_status,
      o.rider_name,
      o.rider_id,
      o.requires_dedicated_dispatch,
      o.created_at
    FROM public.orders o
    WHERE o.deleted_at IS NULL
      AND o.status NOT IN ('cancelled', 'delivered', 'pending_payment')
      AND lower(COALESCE(o.delivery_zone, '')) != 'store pickup'
      AND COALESCE(o.delivery_address, '') NOT ILIKE 'store pickup%'
      AND (p_store_id IS NULL OR o.store_id = p_store_id)
      AND (
        p_cursor_created_at IS NULL
        OR (o.created_at, o.id) < (p_cursor_created_at, p_cursor_id)
      )
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT v_lim + 1
  ),
  page AS (SELECT * FROM filtered LIMIT v_lim)
  SELECT
    COALESCE((SELECT jsonb_agg(to_jsonb(pg)) FROM page pg), '[]'::jsonb),
    ((SELECT count(*) FROM filtered) > v_lim)
  INTO v_rows, v_more;

  RETURN jsonb_build_object('rows', v_rows, 'has_more', COALESCE(v_more, false));
END;
$$;

REVOKE ALL ON FUNCTION public.get_dispatch_board_page(int, timestamptz, text, int) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_dispatch_board_page(int, timestamptz, text, int) TO authenticated, service_role;


CREATE OR REPLACE FUNCTION public.get_inventory_movements_page(
  p_item_id           uuid        DEFAULT NULL,
  p_cursor_created_at timestamptz DEFAULT NULL,
  p_cursor_id         uuid        DEFAULT NULL,
  p_limit             int         DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lim  int := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_rows jsonb;
  v_more boolean := false;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  WITH filtered AS (
    SELECT
      m.id,
      m.item_id,
      i.name AS item_name,
      i.unit AS item_unit,
      m.type,
      m.quantity,
      m.reference,
      m.note,
      m.created_at
    FROM public.inventory_movements m
    JOIN public.inventory_items i ON i.id = m.item_id
    WHERE (p_item_id IS NULL OR m.item_id = p_item_id)
      AND (
        p_cursor_created_at IS NULL
        OR (m.created_at, m.id) < (p_cursor_created_at, p_cursor_id)
      )
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT v_lim + 1
  ),
  page AS (SELECT * FROM filtered LIMIT v_lim)
  SELECT
    COALESCE((SELECT jsonb_agg(to_jsonb(pg)) FROM page pg), '[]'::jsonb),
    ((SELECT count(*) FROM filtered) > v_lim)
  INTO v_rows, v_more;

  RETURN jsonb_build_object('rows', v_rows, 'has_more', COALESCE(v_more, false));
END;
$$;

REVOKE ALL ON FUNCTION public.get_inventory_movements_page(uuid, timestamptz, uuid, int) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_inventory_movements_page(uuid, timestamptz, uuid, int) TO authenticated, service_role;


-- ── 4. MINIMAL PII-FREE REALTIME OUTBOX TRIGGER ───────────────
CREATE OR REPLACE FUNCTION public.broadcast_order_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_event   text;
  v_envelope jsonb;
  v_branch  text := COALESCE(NEW.store_id::text, 'all');
  v_outbox_id uuid := gen_random_uuid();
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.payment_status IS NOT DISTINCT FROM OLD.payment_status
       AND NEW.fulfillment_status IS NOT DISTINCT FROM OLD.fulfillment_status
       AND NEW.packaging_status IS NOT DISTINCT FROM OLD.packaging_status
       AND NEW.delivery_status IS NOT DISTINCT FROM OLD.delivery_status
       AND NEW.rider_name IS NOT DISTINCT FROM OLD.rider_name
       AND NEW.rider_id IS NOT DISTINCT FROM OLD.rider_id
       AND NEW.pickup_at IS NOT DISTINCT FROM OLD.pickup_at
       AND NEW.delivered_at IS NOT DISTINCT FROM OLD.delivered_at
       AND NEW.scheduled_delivery_date IS NOT DISTINCT FROM OLD.scheduled_delivery_date
    THEN
      RETURN NEW;
    END IF;
  END IF;

  IF (TG_OP = 'INSERT' AND NEW.status != 'pending_payment') OR
     (TG_OP = 'UPDATE' AND (OLD.status = 'pending_payment' OR OLD.status IS NULL) AND NEW.status != 'pending_payment') THEN
    v_event := 'new_order_alert';
  ELSE
    v_event := 'order_lifecycle_updated';
  END IF;

  -- Strictly zero customer PII (no name, phone, email, address)
  v_envelope := jsonb_build_object(
    'event_id', v_outbox_id,
    'event_type', v_event,
    'entity_type', 'order',
    'entity_id', NEW.id,
    'id', NEW.id,
    'order_ref', NEW.id,
    'entity_version', COALESCE(NEW.version, 1),
    'store_id', NEW.store_id,
    'status', NEW.status,
    'payment_status', NEW.payment_status,
    'fulfillment_status', NEW.fulfillment_status,
    'packaging_status', NEW.packaging_status,
    'delivery_status', NEW.delivery_status,
    'is_preorder', NEW.is_preorder,
    'scheduled_delivery_date', NEW.scheduled_delivery_date,
    'occurred_at', now()
  );

  INSERT INTO public.domain_event_outbox (id, event_type, entity_type, entity_id, entity_version, scope, payload)
  VALUES (v_outbox_id, v_event, 'order', NEW.id, COALESCE(NEW.version, 1), 'ops:orders:' || v_branch, v_envelope);

  -- Scoped channels + backwards-compatible minimal ops channel
  PERFORM realtime.send(v_envelope, v_event, 'ops:orders:' || v_branch, false);
  PERFORM realtime.send(v_envelope, v_event, 'ops:packaging:' || v_branch, false);
  PERFORM realtime.send(v_envelope, v_event, 'ops:dispatch:' || v_branch, false);
  PERFORM realtime.send(v_envelope, v_event, 'customer:order:' || NEW.id, false);
  PERFORM realtime.send(v_envelope, v_event, 'ops_context_system_broadcast', false);

  RETURN NEW;
END;
$function$;

