-- ============================================================================
-- Storefront Mobile PWA -> Smokey Ops Dashboard Integrity Hardening
-- 1. Orders schema: idempotency_key, vat_amount, payment_webhook_events
-- 2. Stock & pre-order capacity triggers: never deduct on pending_payment;
--    deduct atomically on inactive -> active transition; restore on active -> cancelled
-- 3. Auto-convert cart_sessions trigger on paid order insert/update
-- 4. Authoritative quote_checkout(jsonb) & create_storefront_order(jsonb)
-- 5. Idempotent confirm_payment_webhook(...) RPC
-- 6. Harden schedule_preorder_delivery & get_order_tracking against mid-dispatch reschedules
-- 7. Increase pg_net timeout on invoke_reconcile_payments()
-- 8. Safe backfills (Option A: expire >48h pending_payment without touching stock,
--    recompute preorder_reserved_qty, backfill vat_amount=200 & false-abandoned carts)
-- ============================================================================

-- ── 1. Schema Columns & Webhook Dedup Table ──────────────────────────────────
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS vat_amount numeric DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key_unique
  ON public.orders (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'paystack',
  event_key text NOT NULL UNIQUE,
  reference text,
  event_type text,
  order_id text,
  payload jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

-- ── 2. Stock & Pre-Order Reservation Triggers ────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_order_item_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order_status text;
  v_is_active_status boolean;
BEGIN
  IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    SELECT status INTO v_order_status FROM public.orders WHERE id = NEW.order_id;
  ELSE
    SELECT status INTO v_order_status FROM public.orders WHERE id = OLD.order_id;
  END IF;

  -- CRITICAL: Never lock/deduct inventory on unpaid pending_payment checkouts or cancelled orders
  v_is_active_status := (
    v_order_status IS NOT NULL
    AND v_order_status NOT IN ('cancelled', 'pending_payment')
  );

  IF TG_OP = 'INSERT' THEN
    IF NEW.product_id IS NULL AND NEW.name IS NOT NULL THEN
      SELECT id INTO NEW.product_id FROM public.products WHERE name ILIKE NEW.name LIMIT 1;
    END IF;

    IF v_is_active_status AND NEW.product_id IS NOT NULL THEN
      UPDATE public.products
      SET stock = GREATEST(0, stock - COALESCE(NEW.qty, 1))
      WHERE id = NEW.product_id;
    END IF;
    RETURN NEW;

  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.product_id IS NULL AND NEW.name IS NOT NULL THEN
      SELECT id INTO NEW.product_id FROM public.products WHERE name ILIKE NEW.name LIMIT 1;
    END IF;

    IF v_is_active_status THEN
      IF OLD.product_id IS DISTINCT FROM NEW.product_id THEN
        IF OLD.product_id IS NOT NULL THEN
          UPDATE public.products SET stock = stock + COALESCE(OLD.qty, 1) WHERE id = OLD.product_id;
        END IF;
        IF NEW.product_id IS NOT NULL THEN
          UPDATE public.products SET stock = GREATEST(0, stock - COALESCE(NEW.qty, 1)) WHERE id = NEW.product_id;
        END IF;
      ELSIF NEW.product_id IS NOT NULL AND OLD.qty IS DISTINCT FROM NEW.qty THEN
        UPDATE public.products
        SET stock = GREATEST(0, stock - (COALESCE(NEW.qty, 1) - COALESCE(OLD.qty, 1)))
        WHERE id = NEW.product_id;
      END IF;
    END IF;
    RETURN NEW;

  ELSIF TG_OP = 'DELETE' THEN
    IF v_is_active_status AND OLD.product_id IS NOT NULL THEN
      UPDATE public.products
      SET stock = stock + COALESCE(OLD.qty, 1)
      WHERE id = OLD.product_id;
    END IF;
    RETURN OLD;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_order_cancellation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_old_active boolean := (OLD.status IS NOT NULL AND OLD.status NOT IN ('cancelled', 'pending_payment'));
  v_new_active boolean := (NEW.status IS NOT NULL AND NEW.status NOT IN ('cancelled', 'pending_payment'));
BEGIN
  -- Transition Active -> Cancelled: restore stock and release pre-order reservation
  IF v_old_active AND NEW.status = 'cancelled' THEN
    UPDATE public.products p
    SET stock = p.stock + agg.total_qty,
        preorder_reserved_qty = CASE
          WHEN p.preorder_enabled = true THEN GREATEST(0, COALESCE(p.preorder_reserved_qty, 0) - agg.total_qty)
          ELSE p.preorder_reserved_qty
        END
    FROM (
      SELECT oi.product_id, SUM(COALESCE(oi.qty, 1))::int AS total_qty
      FROM public.order_items oi
      WHERE oi.order_id = NEW.id
        AND oi.product_id IS NOT NULL
      GROUP BY oi.product_id
    ) agg
    WHERE p.id = agg.product_id;

  -- Transition Inactive (pending_payment / cancelled) -> Active: deduct stock & reserve pre-order qty
  ELSIF NOT v_old_active AND v_new_active THEN
    UPDATE public.products p
    SET stock = GREATEST(0, p.stock - agg.total_qty),
        preorder_reserved_qty = CASE
          WHEN p.preorder_enabled = true THEN COALESCE(p.preorder_reserved_qty, 0) + agg.total_qty
          ELSE p.preorder_reserved_qty
        END
    FROM (
      SELECT oi.product_id, SUM(COALESCE(oi.qty, 1))::int AS total_qty
      FROM public.order_items oi
      WHERE oi.order_id = NEW.id
        AND oi.product_id IS NOT NULL
      GROUP BY oi.product_id
    ) agg
    WHERE p.id = agg.product_id;
  END IF;

  -- Transition pending_payment -> cancelled: intentionally do nothing to stock/preorder_reserved_qty
  RETURN NEW;
END;
$function$;

-- ── 3. Auto-Convert cart_sessions When Order Becomes Paid ────────────────────
CREATE OR REPLACE FUNCTION public.handle_order_paid_convert_cart()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_new_is_paid boolean := (
    NEW.deleted_at IS NULL
    AND (NEW.paid_at IS NOT NULL OR (NEW.status IS NOT NULL AND NEW.status NOT IN ('pending_payment', 'cancelled')))
  );
  v_was_paid boolean := false;
  v_phone_clean text;
  v_phone_tail text;
  v_email_clean text;
BEGIN
  IF NOT v_new_is_paid THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_was_paid := (
      OLD.paid_at IS NOT NULL
      OR (OLD.status IS NOT NULL AND OLD.status NOT IN ('pending_payment', 'cancelled'))
    );
    IF v_was_paid THEN
      RETURN NEW;
    END IF;
  END IF;

  -- 1. Convert any directly linked cart_session
  UPDATE public.cart_sessions
  SET stage          = 'converted',
      order_id       = COALESCE(order_id, NEW.id),
      converted_at   = COALESCE(converted_at, now()),
      last_active_at = now()
  WHERE order_id = NEW.id
    AND stage <> 'converted';

  -- 2. Also convert recent matching unconverted sessions (covers mobile PWA <-> external browser hops)
  v_phone_clean := regexp_replace(COALESCE(NEW.customer_phone, ''), '\D', '', 'g');
  v_phone_tail := CASE WHEN length(v_phone_clean) >= 10 THEN right(v_phone_clean, 10) ELSE '' END;
  v_email_clean := lower(trim(COALESCE(NEW.customer_email, '')));

  IF v_phone_tail <> '' OR v_email_clean <> '' THEN
    UPDATE public.cart_sessions cs
    SET stage          = 'converted',
        order_id       = COALESCE(cs.order_id, NEW.id),
        converted_at   = COALESCE(cs.converted_at, now()),
        last_active_at = GREATEST(COALESCE(cs.last_active_at, now()), now())
    WHERE cs.stage <> 'converted'
      AND cs.last_active_at BETWEEN COALESCE(NEW.created_at, now()) - interval '6 hours' AND COALESCE(NEW.created_at, now()) + interval '15 minutes'
      AND (
        (v_phone_tail <> '' AND length(regexp_replace(COALESCE(cs.customer_phone, ''), '\D', '', 'g')) >= 10
          AND right(regexp_replace(cs.customer_phone, '\D', '', 'g'), 10) = v_phone_tail)
        OR (v_email_clean <> '' AND lower(trim(COALESCE(cs.customer_email, ''))) = v_email_clean)
      );
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_convert_cart_on_order_paid ON public.orders;
CREATE TRIGGER trg_convert_cart_on_order_paid
  AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_order_paid_convert_cart();

-- ── 4. Authoritative quote_checkout(p jsonb) RPC ─────────────────────────────
CREATE OR REPLACE FUNCTION public.quote_checkout(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_items                      jsonb := COALESCE(p->'items', '[]'::jsonb);
  v_delivery_zone              text := trim(COALESCE(p->>'delivery_zone', ''));
  v_delivery_area              text := trim(COALESCE(p->>'delivery_area', ''));
  v_coupon_code                text := NULLIF(UPPER(TRIM(COALESCE(p->>'coupon_code', ''))), '');
  v_customer_phone             text := NULLIF(trim(COALESCE(p->>'customer_phone', '')), '');
  v_customer_email             text := NULLIF(lower(trim(COALESCE(p->>'customer_email', ''))), '');

  v_line_items                 jsonb := '[]'::jsonb;
  v_warnings                   jsonb := '[]'::jsonb;
  v_errors                     jsonb := '[]'::jsonb;
  v_item                       jsonb;
  v_prod_rec                   public.products%ROWTYPE;
  v_prod_id                    bigint;
  v_qty                        int;
  v_line_total                 numeric;
  v_subtotal                   numeric := 0;
  v_qualifying_birds           int := 0;

  v_is_pickup                  boolean := false;
  v_matched_zone_id            bigint := NULL;
  v_matched_area_name          text := '';
  v_authoritative_zone_fee     numeric := NULL;
  v_base_delivery_fee          numeric := 0;
  v_delivery_fee               numeric := 0;
  v_discount_amount            numeric := 0;
  v_vat_amount                 numeric := 0;
  v_total                      numeric := 0;

  -- Free shipping evaluation
  v_non_reward_item_count      int := 0;
  v_all_free_shipping          boolean := true;
  v_all_eligible               boolean := true;
  v_product_promo_delivery_fee numeric := NULL;
  v_has_mixed_sponsor          boolean := false;
  v_best_sponsor_fee           numeric := NULL;
  v_legit_free_delivery        boolean := false;
  v_delivery_promo_cfg         jsonb := NULL;
  v_delivery_promo_enabled     boolean := false;
  v_delivery_promo_discounted  boolean := false;
  v_delivery_promo_free        boolean := false;
  v_promo_area_fee             numeric := NULL;
  v_coupon_free_delivery       boolean := false;

  -- Pre-order & dispatch surcharge
  v_is_preorder                boolean := false;
  v_latest_release_date        date := NULL;
  v_effective_scheduling_mode  text := 'schedule_after_release';
  v_requires_dedicated_dispatch boolean := false;
  v_max_dispatch_multiplier    numeric := 1;
  v_total_fixed_surcharge      numeric := 0;
  v_combined_compatible_qty    int := 0;
  v_combined_rule_prod         public.products%ROWTYPE;
  v_has_combined_rule          boolean := false;
  v_dispatch_message           text := NULL;
  v_dispatch_trigger_items     jsonb := '[]'::jsonb;

  v_now                        timestamptz := now();
  v_now_time_lagos             time := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::time;
  v_coupon_rec                 public.coupons%ROWTYPE;
  v_area_key                   text := '';
  v_customer_coupon_uses       int := 0;
  v_phone_clean                text := regexp_replace(COALESCE(v_customer_phone, ''), '\D', '', 'g');
  v_phone_tail                 text := CASE WHEN length(v_phone_clean) >= 10 THEN right(v_phone_clean, 10) ELSE v_phone_clean END;
BEGIN
  IF jsonb_typeof(v_items) != 'array' OR jsonb_array_length(v_items) = 0 THEN
    RETURN jsonb_build_object(
      'valid', false,
      'errors', jsonb_build_array('Cart is empty.'),
      'warnings', '[]'::jsonb,
      'line_items', '[]'::jsonb,
      'subtotal', 0,
      'discount_amount', 0,
      'base_delivery_fee', 0,
      'delivery_fee', 0,
      'requires_dedicated_dispatch', false,
      'vat_amount', 0,
      'total', 0
    );
  END IF;

  v_is_pickup := (
    lower(trim(v_delivery_zone)) = 'store pickup'
    OR lower(trim(COALESCE(p->>'delivery_address', ''))) LIKE 'store pickup%'
  );

  IF NOT v_is_pickup THEN
    SELECT z.id, lower(trim(a.name)), z.price
    INTO v_matched_zone_id, v_matched_area_name, v_authoritative_zone_fee
    FROM public.delivery_areas a
    JOIN public.delivery_zones z ON z.id = a.zone_id
    WHERE z.is_active = true
      AND lower(z.slug) != 'store-pickup'
      AND (
        lower(trim(a.name)) = lower(trim(COALESCE(NULLIF(v_delivery_area, ''), v_delivery_zone)))
        OR lower(trim(a.name)) = lower(trim(v_delivery_zone))
      )
    ORDER BY z.price DESC
    LIMIT 1;

    IF v_authoritative_zone_fee IS NULL AND v_delivery_zone != '' THEN
      SELECT z.id, z.price
      INTO v_matched_zone_id, v_authoritative_zone_fee
      FROM public.delivery_zones z
      WHERE z.is_active = true
        AND lower(z.slug) != 'store-pickup'
        AND (lower(trim(z.name)) = lower(trim(v_delivery_zone)) OR lower(trim(z.slug)) = lower(trim(v_delivery_zone)))
      LIMIT 1;
    END IF;

    IF COALESCE(v_matched_area_name, '') = '' THEN
      v_matched_area_name := lower(trim(COALESCE(NULLIF(v_delivery_area, ''), v_delivery_zone, '')));
    END IF;

    v_base_delivery_fee := COALESCE(
      NULLIF(v_authoritative_zone_fee, 0),
      NULLIF((p->>'base_delivery_fee')::numeric, 0),
      0
    );
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
  LOOP
    IF COALESCE(v_item->>'is_promo_reward', 'false') = 'true' THEN
      v_line_items := v_line_items || jsonb_build_object(
        'product_id', NULL,
        'name', COALESCE(v_item->>'name', 'Promo Reward'),
        'qty', GREATEST(1, COALESCE((v_item->>'qty')::int, 1)),
        'unit_price', 0,
        'line_total', 0,
        'is_promo_reward', true
      );
      CONTINUE;
    END IF;

    v_non_reward_item_count := v_non_reward_item_count + 1;

    BEGIN
      v_prod_id := COALESCE(NULLIF(v_item->>'product_id', ''), NULLIF(v_item->>'id', ''))::bigint;
    EXCEPTION WHEN OTHERS THEN
      v_errors := v_errors || jsonb_build_array('Invalid product identifier: ' || COALESCE(v_item->>'name', 'Item'));
      v_all_free_shipping := false;
      v_all_eligible := false;
      CONTINUE;
    END;

    v_qty := GREATEST(1, COALESCE((v_item->>'qty')::int, 1));

    SELECT * INTO v_prod_rec
    FROM public.products
    WHERE id = v_prod_id;

    IF NOT FOUND OR v_prod_rec.deleted_at IS NOT NULL THEN
      v_errors := v_errors || jsonb_build_array('Product "' || COALESCE(v_item->>'name', 'Item') || '" is no longer available.');
      v_all_free_shipping := false;
      v_all_eligible := false;
      CONTINUE;
    END IF;

    IF v_prod_rec.is_active = false THEN
      v_errors := v_errors || jsonb_build_array('Product "' || v_prod_rec.name || '" is currently out of stock.');
      v_all_free_shipping := false;
      v_all_eligible := false;
      CONTINUE;
    END IF;

    -- Free shipping / reduced fee override check
    IF COALESCE(v_prod_rec.free_shipping, false) = false THEN
      v_all_free_shipping := false;
      v_all_eligible := false;
    ELSIF NOT v_is_pickup THEN
      DECLARE
        v_fs_mode text := COALESCE(v_prod_rec.free_shipping_zone_mode, 'all');
        v_fs_listed boolean := false;
        v_item_custom_fee numeric := NULL;
        v_item_outcome_fee numeric := NULL;
        v_overrides jsonb := COALESCE(v_prod_rec.free_shipping_fee_overrides, '[]'::jsonb);
      BEGIN
        IF jsonb_typeof(v_overrides) = 'array' AND jsonb_array_length(v_overrides) > 0 THEN
          IF COALESCE(v_matched_area_name, '') != '' THEN
            SELECT (ov->>'fee')::numeric INTO v_item_custom_fee
            FROM jsonb_array_elements(v_overrides) AS ov
            WHERE (ov->>'fee') ~ '^[0-9]+(\.[0-9]+)?$'
              AND (ov->>'fee')::numeric >= 0
              AND jsonb_typeof(ov->'areas') = 'array'
              AND EXISTS (
                SELECT 1 FROM jsonb_array_elements_text(ov->'areas') AS ov_area
                WHERE lower(trim(ov_area)) = v_matched_area_name
              )
            LIMIT 1;
          END IF;

          IF v_item_custom_fee IS NULL AND v_matched_zone_id IS NOT NULL THEN
            SELECT (ov->>'fee')::numeric INTO v_item_custom_fee
            FROM jsonb_array_elements(v_overrides) AS ov
            WHERE (ov->>'fee') ~ '^[0-9]+(\.[0-9]+)?$'
              AND (ov->>'fee')::numeric >= 0
              AND jsonb_typeof(ov->'zone_ids') = 'array'
              AND EXISTS (
                SELECT 1 FROM jsonb_array_elements_text(ov->'zone_ids') AS ov_zid
                WHERE ov_zid ~ '^[0-9]+$' AND ov_zid::bigint = v_matched_zone_id
              )
            LIMIT 1;
          END IF;
        END IF;

        IF v_item_custom_fee IS NOT NULL THEN
          v_item_outcome_fee := v_item_custom_fee;
          IF v_item_custom_fee > 0 THEN
            v_all_free_shipping := false;
          END IF;
          v_product_promo_delivery_fee := GREATEST(COALESCE(v_product_promo_delivery_fee, 0), v_item_custom_fee);
        ELSIF v_fs_mode IN ('exclude', 'include') THEN
          v_fs_listed := (
            (v_matched_zone_id IS NOT NULL AND v_matched_zone_id = ANY(COALESCE(v_prod_rec.free_shipping_zone_ids, ARRAY[]::bigint[])))
            OR (COALESCE(v_matched_area_name, '') != '' AND EXISTS (
              SELECT 1 FROM unnest(COALESCE(v_prod_rec.free_shipping_areas, ARRAY[]::text[])) AS a_name
              WHERE lower(trim(a_name)) = v_matched_area_name
            ))
          );
          IF (v_fs_mode = 'exclude' AND v_fs_listed) OR (v_fs_mode = 'include' AND NOT v_fs_listed) THEN
            v_all_free_shipping := false;
            v_all_eligible := false;
          ELSE
            v_item_outcome_fee := 0;
            v_product_promo_delivery_fee := GREATEST(COALESCE(v_product_promo_delivery_fee, 0), 0);
          END IF;
        ELSE
          v_item_outcome_fee := 0;
          v_product_promo_delivery_fee := GREATEST(COALESCE(v_product_promo_delivery_fee, 0), 0);
        END IF;

        IF COALESCE(v_prod_rec.free_shipping_allow_mixed_cart, false) = true THEN
          v_has_mixed_sponsor := true;
          IF v_item_outcome_fee IS NOT NULL THEN
            v_best_sponsor_fee := LEAST(COALESCE(v_best_sponsor_fee, v_item_outcome_fee), v_item_outcome_fee);
          END IF;
        END IF;
      END;
    END IF;

    -- Pre-order validation
    IF v_prod_rec.preorder_enabled = true THEN
      IF v_prod_rec.preorder_status IN ('closed', 'completed') THEN
        v_errors := v_errors || jsonb_build_array('Pre-orders for "' || v_prod_rec.name || '" are currently closed.');
      ELSIF v_prod_rec.preorder_open_at IS NOT NULL AND v_now < v_prod_rec.preorder_open_at THEN
        v_errors := v_errors || jsonb_build_array('Pre-orders for "' || v_prod_rec.name || '" have not opened yet.');
      ELSIF v_prod_rec.preorder_close_at IS NOT NULL AND v_now > v_prod_rec.preorder_close_at THEN
        v_errors := v_errors || jsonb_build_array('The pre-order window for "' || v_prod_rec.name || '" has closed.');
      ELSIF v_prod_rec.preorder_max_capacity IS NOT NULL AND v_prod_rec.preorder_max_capacity > 0
        AND (COALESCE(v_prod_rec.preorder_reserved_qty, 0) + v_qty) > v_prod_rec.preorder_max_capacity THEN
        v_errors := v_errors || jsonb_build_array('Pre-order capacity for "' || v_prod_rec.name || '" has been reached.');
      END IF;

      v_is_preorder := true;
      IF v_prod_rec.preorder_release_date IS NOT NULL THEN
        IF v_latest_release_date IS NULL OR v_prod_rec.preorder_release_date > v_latest_release_date THEN
          v_latest_release_date := v_prod_rec.preorder_release_date;
        END IF;
      END IF;
      IF v_prod_rec.preorder_scheduling_mode = 'schedule_at_checkout' THEN
        v_effective_scheduling_mode := 'schedule_at_checkout';
      END IF;
    END IF;

    IF v_prod_rec.same_day_cutoff IS NOT NULL AND v_now_time_lagos >= v_prod_rec.same_day_cutoff THEN
      v_warnings := v_warnings || jsonb_build_array(
        v_prod_rec.name || ' passed its same-day cutoff (' || to_char(v_prod_rec.same_day_cutoff, 'HH12:MI AM') || '); ships next operating day.'
      );
    END IF;

    -- Dispatch surcharge check
    IF v_prod_rec.dispatch_surcharge_enabled = true AND NOT v_is_pickup THEN
      IF v_prod_rec.dispatch_aggregation_mode = 'combined_compatible' THEN
        v_combined_compatible_qty := v_combined_compatible_qty + v_qty;
        v_combined_rule_prod := v_prod_rec;
        v_has_combined_rule := true;
      ELSE
        IF (v_prod_rec.dispatch_threshold_operator = 'gte' AND v_qty >= COALESCE(v_prod_rec.dispatch_threshold_qty, 5))
           OR (COALESCE(v_prod_rec.dispatch_threshold_operator, 'gt') != 'gte' AND v_qty > COALESCE(v_prod_rec.dispatch_threshold_qty, 5)) THEN
          v_requires_dedicated_dispatch := true;
          v_max_dispatch_multiplier := GREATEST(v_max_dispatch_multiplier, COALESCE(v_prod_rec.dispatch_fee_multiplier, 2));
          v_total_fixed_surcharge := v_total_fixed_surcharge + COALESCE(v_prod_rec.dispatch_fixed_surcharge, 0);
          v_dispatch_message := COALESCE(
            NULLIF(v_prod_rec.dispatch_customer_message, ''),
            'Large order exceeds standard dispatch-box capacity; dedicated rider dispatch applies.'
          );
          v_dispatch_trigger_items := v_dispatch_trigger_items || jsonb_build_object(
            'product_id', v_prod_rec.id, 'name', v_prod_rec.name, 'qty', v_qty
          );
        END IF;
      END IF;
    END IF;

    -- Qualifying guinea fowl count
    DECLARE
      v_lname text := lower(v_prod_rec.name);
      v_lcat  text := lower(COALESCE(v_prod_rec.category_id, ''));
      v_birds int := 0;
    BEGIN
      IF NOT (
        v_lname LIKE '%rice%' OR v_lname LIKE '%egg%' OR v_lname LIKE '%chips%'
        OR v_lname LIKE '%sauce%' OR v_lname LIKE '%coleslaw%' OR v_lname LIKE '%bread%'
        OR v_lname LIKE '%drink%' OR v_lname LIKE '%water%' OR v_lname LIKE '%juice%'
        OR v_lname LIKE '%palmwine%' OR v_lname LIKE '%zobo%' OR v_lname LIKE '%bag%'
        OR v_lname LIKE '%package%' OR v_lname LIKE '%gizzard%' OR v_lname LIKE '%wing%'
        OR v_lname LIKE '%kilishi%' OR v_lname LIKE '%rabbit%'
        OR (v_lname LIKE '%chicken%' AND v_lname NOT LIKE '%guinea%' AND v_lname NOT LIKE '%fowl%')
        OR v_lcat IN ('drinks', 'sides', 'chicken', 'foods')
      ) THEN
        IF v_lname LIKE '%2-bird%' OR v_lname LIKE '%2 bird%' OR v_lname LIKE '%two bird%' OR v_lname LIKE '%duo%' OR v_lname LIKE '%pair%' THEN
          v_birds := 2;
        ELSIF v_lname LIKE '%3-bird%' OR v_lname LIKE '%3 bird%' OR v_lname LIKE '%three bird%' OR v_lname LIKE '%trio%' THEN
          v_birds := 3;
        ELSIF v_lname LIKE '%4-bird%' OR v_lname LIKE '%4 bird%' OR v_lname LIKE '%four bird%' OR v_lname LIKE '%quad%' THEN
          v_birds := 4;
        ELSIF v_lname LIKE '%5-bird%' OR v_lname LIKE '%5 bird%' OR v_lname LIKE '%five bird%' OR v_lname LIKE '%family pack%' OR v_lname LIKE '%party pack%' OR v_lname LIKE '%feast%' THEN
          v_birds := 5;
        ELSIF v_lname LIKE '%guinea%' OR v_lname LIKE '%fowl%' OR v_lname LIKE '%bird%' THEN
          v_birds := 1;
        END IF;
      END IF;
      v_qualifying_birds := v_qualifying_birds + (v_birds * v_qty);
    END;

    v_line_total := v_prod_rec.price * v_qty;
    v_subtotal := v_subtotal + v_line_total;
    v_line_items := v_line_items || jsonb_build_object(
      'product_id', v_prod_rec.id,
      'sku', COALESCE(v_prod_rec.sku, 'SKU-' || v_prod_rec.id),
      'name', v_prod_rec.name,
      'qty', v_qty,
      'unit_price', v_prod_rec.price,
      'line_total', v_line_total,
      'is_preorder', COALESCE(v_prod_rec.preorder_enabled, false),
      'preorder_release_date', v_prod_rec.preorder_release_date,
      'is_mock', COALESCE(v_prod_rec.is_mock, false)
    );
  END LOOP;

  -- Mixed-cart sponsor resolution
  IF v_non_reward_item_count = 0 THEN
    v_all_free_shipping := false;
    v_product_promo_delivery_fee := NULL;
  ELSIF v_has_mixed_sponsor AND v_best_sponsor_fee IS NOT NULL THEN
    IF v_best_sponsor_fee = 0 THEN
      v_all_free_shipping := true;
      v_product_promo_delivery_fee := 0;
    ELSE
      v_all_free_shipping := false;
      v_product_promo_delivery_fee := v_best_sponsor_fee;
    END IF;
  ELSIF NOT v_all_eligible THEN
    v_all_free_shipping := false;
    v_product_promo_delivery_fee := NULL;
  END IF;

  -- Combined dispatch threshold
  IF v_has_combined_rule AND NOT v_is_pickup THEN
    IF (v_combined_rule_prod.dispatch_threshold_operator = 'gte' AND v_combined_compatible_qty >= COALESCE(v_combined_rule_prod.dispatch_threshold_qty, 5))
       OR (COALESCE(v_combined_rule_prod.dispatch_threshold_operator, 'gt') != 'gte' AND v_combined_compatible_qty > COALESCE(v_combined_rule_prod.dispatch_threshold_qty, 5)) THEN
      v_requires_dedicated_dispatch := true;
      v_max_dispatch_multiplier := GREATEST(v_max_dispatch_multiplier, COALESCE(v_combined_rule_prod.dispatch_fee_multiplier, 2));
      v_total_fixed_surcharge := v_total_fixed_surcharge + COALESCE(v_combined_rule_prod.dispatch_fixed_surcharge, 0);
      v_dispatch_message := COALESCE(
        NULLIF(v_combined_rule_prod.dispatch_customer_message, ''),
        'Your combined order exceeds standard dispatch-box capacity; dedicated rider dispatch applies.'
      );
    END IF;
  END IF;

  -- Coupon validation against real coupons schema
  IF v_coupon_code IS NOT NULL THEN
    SELECT * INTO v_coupon_rec
    FROM public.coupons
    WHERE UPPER(TRIM(code)) = v_coupon_code;

    IF NOT FOUND OR v_coupon_rec.is_active != true THEN
      v_errors := v_errors || jsonb_build_array('Coupon code ' || v_coupon_code || ' is invalid or inactive.');
    ELSIF v_coupon_rec.expires_at IS NOT NULL AND v_coupon_rec.expires_at < v_now THEN
      v_errors := v_errors || jsonb_build_array('Coupon code ' || v_coupon_code || ' has expired.');
    ELSIF v_coupon_rec.max_uses IS NOT NULL AND COALESCE(v_coupon_rec.uses, 0) >= v_coupon_rec.max_uses THEN
      v_errors := v_errors || jsonb_build_array('Coupon code ' || v_coupon_code || ' has reached its usage limit.');
    ELSIF v_coupon_rec.min_order_amount IS NOT NULL AND v_subtotal < v_coupon_rec.min_order_amount THEN
      v_errors := v_errors || jsonb_build_array('Order subtotal does not meet the minimum ₦' || v_coupon_rec.min_order_amount || ' for coupon ' || v_coupon_code || '.');
    ELSIF v_coupon_rec.type = 'free_delivery' AND v_is_pickup THEN
      v_errors := v_errors || jsonb_build_array('Free delivery coupon cannot be used on Store Pickup.');
    ELSIF v_coupon_rec.type = 'free_delivery' AND v_qualifying_birds < 3 THEN
      v_errors := v_errors || jsonb_build_array('Free delivery coupon requires ordering at least 3 Guinea Fowls.');
    ELSE
      IF v_coupon_rec.max_uses_per_customer IS NOT NULL AND (v_phone_tail != '' OR v_customer_email IS NOT NULL) THEN
        SELECT COUNT(*) INTO v_customer_coupon_uses
        FROM public.orders o
        WHERE o.deleted_at IS NULL
          AND o.status NOT IN ('pending_payment', 'cancelled')
          AND UPPER(TRIM(COALESCE(o.coupon_code, ''))) = v_coupon_code
          AND (
            (v_phone_tail != '' AND length(regexp_replace(COALESCE(o.customer_phone, ''), '\D', '', 'g')) >= 10
              AND right(regexp_replace(o.customer_phone, '\D', '', 'g'), 10) = v_phone_tail)
            OR (v_customer_email IS NOT NULL AND lower(trim(COALESCE(o.customer_email, ''))) = v_customer_email)
          );
        IF v_customer_coupon_uses >= v_coupon_rec.max_uses_per_customer THEN
          v_errors := v_errors || jsonb_build_array('You have already used coupon ' || v_coupon_code || ' the maximum number of times.');
        END IF;
      END IF;

      IF v_coupon_rec.type = 'free_delivery' THEN
        v_coupon_free_delivery := true;
      END IF;
    END IF;
  END IF;

  -- Delivery promo check
  IF NOT v_is_pickup THEN
    SELECT value INTO v_delivery_promo_cfg FROM public.app_settings WHERE key = 'delivery_promo' LIMIT 1;
    v_delivery_promo_enabled := COALESCE((v_delivery_promo_cfg->>'enabled')::boolean, false);
    v_area_key := lower(trim(COALESCE(NULLIF(v_delivery_area, ''), v_delivery_zone, '')));
    v_delivery_promo_discounted := (v_delivery_promo_enabled AND v_qualifying_birds >= 3);
    v_delivery_promo_free := (
      v_delivery_promo_discounted
      AND v_area_key != ''
      AND (v_delivery_promo_cfg->'area_fees'->>v_area_key) IS NOT NULL
      AND (v_delivery_promo_cfg->'area_fees'->>v_area_key)::numeric = 0
    );
    v_legit_free_delivery := (
      NOT v_requires_dedicated_dispatch
      AND (v_all_free_shipping OR v_delivery_promo_free OR v_coupon_free_delivery)
    );

    IF v_requires_dedicated_dispatch AND v_base_delivery_fee > 0 THEN
      v_delivery_fee := ROUND((v_base_delivery_fee * v_max_dispatch_multiplier) + v_total_fixed_surcharge);
    ELSIF v_legit_free_delivery THEN
      v_delivery_fee := 0;
    ELSIF v_product_promo_delivery_fee IS NOT NULL AND v_product_promo_delivery_fee > 0 THEN
      v_delivery_fee := v_product_promo_delivery_fee;
    ELSIF v_delivery_promo_discounted AND v_area_key != '' AND (v_delivery_promo_cfg->'area_fees' ? v_area_key) THEN
      v_promo_area_fee := ((v_delivery_promo_cfg->'area_fees')->>v_area_key)::numeric;
      v_delivery_fee := LEAST(GREATEST(0, v_base_delivery_fee), GREATEST(0, v_promo_area_fee));
    ELSE
      v_delivery_fee := v_base_delivery_fee;
    END IF;
  ELSE
    v_delivery_fee := 0;
  END IF;

  -- Compute discount amount after knowing authoritative subtotal & delivery fee
  IF v_coupon_rec.id IS NOT NULL AND jsonb_array_length(v_errors) = 0 THEN
    IF v_coupon_rec.type = 'percent' THEN
      v_discount_amount := ROUND(((v_subtotal + v_delivery_fee) * COALESCE(v_coupon_rec.value, 0)) / 100.0);
      v_discount_amount := LEAST(v_discount_amount, v_subtotal + v_delivery_fee);
    ELSIF v_coupon_rec.type = 'fixed' THEN
      v_discount_amount := LEAST(v_subtotal + v_delivery_fee, GREATEST(0, COALESCE(v_coupon_rec.value, 0)));
    ELSE
      v_discount_amount := 0;
    END IF;
  END IF;

  v_vat_amount := CASE WHEN v_subtotal > 0 THEN 200 ELSE 0 END;
  v_total := GREATEST(0, v_subtotal + v_delivery_fee - v_discount_amount) + v_vat_amount;

  RETURN jsonb_build_object(
    'valid', (jsonb_array_length(v_errors) = 0),
    'line_items', v_line_items,
    'subtotal', v_subtotal,
    'discount_amount', v_discount_amount,
    'base_delivery_fee', v_base_delivery_fee,
    'delivery_fee', v_delivery_fee,
    'free_delivery', (NOT v_is_pickup AND v_delivery_fee = 0 AND v_legit_free_delivery),
    'requires_dedicated_dispatch', v_requires_dedicated_dispatch,
    'dispatch_surcharge_snapshot', CASE WHEN v_requires_dedicated_dispatch THEN jsonb_build_object(
      'base_delivery_fee', v_base_delivery_fee,
      'multiplier', v_max_dispatch_multiplier,
      'fixed_surcharge', v_total_fixed_surcharge,
      'final_delivery_fee', v_delivery_fee,
      'customer_message', v_dispatch_message,
      'triggering_items', v_dispatch_trigger_items
    ) ELSE NULL END,
    'vat_amount', v_vat_amount,
    'total', v_total,
    'qualifying_birds', v_qualifying_birds,
    'has_preorder', v_is_preorder,
    'preorder_release_date', v_latest_release_date,
    'preorder_scheduling_mode', CASE WHEN v_is_preorder THEN v_effective_scheduling_mode ELSE NULL END,
    'warnings', v_warnings,
    'errors', v_errors
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.quote_checkout(jsonb) TO anon, authenticated, service_role;

-- ── 5. Harden create_storefront_order(p jsonb) RPC ───────────────────────────
CREATE OR REPLACE FUNCTION public.create_storefront_order(p jsonb)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id text;
  v_existing_id text;
  v_idempotency_key text;
  v_session_id text;
  v_status text;
  v_coupon_code text;
  v_coupon_rec public.coupons%ROWTYPE;
  v_customer_phone text;
  v_customer_email text;
  v_customer_name text;
  v_promo_id uuid;
  v_promo_offer public.promo_offers%ROWTYPE;
  v_today date;
  v_now timestamptz := now();
  v_claimed_today int;
  v_has_claimed boolean;
  v_promo_claimed boolean := false;
  v_delivery_fee numeric;
  v_base_delivery_fee numeric;
  v_delivery_zone text;
  v_items jsonb;
  v_item jsonb;
  v_item_name text;
  v_item_qty int;
  v_qualifying_birds int := 0;

  -- Server-authoritative subtotal / discount / vat / total
  v_items_subtotal numeric := 0;
  v_coupon_discount numeric := 0;
  v_vat_amount numeric := 200;
  v_authoritative_total numeric := 0;

  -- Free delivery / authoritative zone fee guard variables
  v_non_reward_item_count int := 0;
  v_all_free_shipping boolean := true;
  v_all_items_free_shipping_eligible boolean := true;
  v_product_promo_delivery_fee numeric := NULL;
  v_has_mixed_sponsor boolean := false;
  v_best_sponsor_fee numeric := NULL;
  v_required_delivery_fee numeric := NULL;
  v_delivery_promo_cfg jsonb := NULL;
  v_delivery_promo_enabled boolean := false;
  v_delivery_promo_discounted boolean := false;
  v_delivery_promo_free boolean := false;
  v_promo_area_fee numeric := NULL;
  v_coupon_free_delivery boolean := false;
  v_is_pickup boolean := false;
  v_area_key text := '';
  v_matched_zone_id bigint := NULL;
  v_matched_area_name text := '';
  v_authoritative_zone_fee numeric := NULL;
  v_legit_free_delivery boolean := false;

  -- Pre-order & Dispatch-capacity variables
  v_is_preorder boolean := false;
  v_latest_release_date date := NULL;
  v_effective_scheduling_mode text := 'schedule_after_release';
  v_scheduled_delivery_date date := NULLIF(p->>'scheduled_delivery_date', '')::date;
  v_delivery_status text := NULLIF(p->>'delivery_status', '');
  v_preorder_status text := NULL;
  v_preorder_items_snapshot jsonb := '[]'::jsonb;
  v_scheduling_history jsonb := '[]'::jsonb;

  v_requires_dedicated_dispatch boolean := false;
  v_max_dispatch_multiplier numeric := 1;
  v_total_fixed_surcharge numeric := 0;
  v_dispatch_message text := NULL;
  v_dispatch_trigger_items jsonb := '[]'::jsonb;
  v_combined_compatible_qty int := 0;
  v_combined_rule_prod public.products%ROWTYPE;
  v_has_combined_rule boolean := false;
BEGIN
  v_idempotency_key := NULLIF(TRIM(COALESCE(p->>'idempotency_key', '')), '');
  IF v_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.orders
    WHERE idempotency_key = v_idempotency_key
      AND deleted_at IS NULL
      AND status <> 'cancelled'
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      RETURN v_existing_id;
    END IF;
  END IF;

  v_status := COALESCE(NULLIF(p->>'status', ''), 'pending');
  v_session_id := NULLIF(p->>'session_id', '');
  v_coupon_code := NULLIF(UPPER(TRIM(p->>'coupon_code')), '');
  v_customer_phone := NULLIF(p->>'customer_phone', '');
  v_customer_email := NULLIF(p->>'customer_email', '');
  v_customer_name := NULLIF(p->>'customer_name', '');
  v_delivery_fee := COALESCE((p->>'delivery_fee')::numeric, 0);
  v_base_delivery_fee := COALESCE((p->>'base_delivery_fee')::numeric, v_delivery_fee);
  v_delivery_zone := COALESCE(p->>'delivery_zone', '');
  v_today := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date;
  v_items := p->'items';

  v_is_pickup := (
    lower(trim(v_delivery_zone)) = 'store pickup'
    OR lower(trim(COALESCE(p->>'delivery_address', ''))) LIKE 'store pickup%'
  );

  IF NOT v_is_pickup THEN
    SELECT z.id, lower(trim(a.name)), z.price
    INTO v_matched_zone_id, v_matched_area_name, v_authoritative_zone_fee
    FROM public.delivery_areas a
    JOIN public.delivery_zones z ON z.id = a.zone_id
    WHERE z.is_active = true
      AND lower(z.slug) != 'store-pickup'
      AND (
        lower(trim(a.name)) = lower(trim(COALESCE(NULLIF(p->>'delivery_area', ''), v_delivery_zone)))
        OR lower(trim(a.name)) = lower(trim(v_delivery_zone))
      )
    ORDER BY z.price DESC
    LIMIT 1;

    IF v_authoritative_zone_fee IS NULL THEN
      SELECT z.id, z.price
      INTO v_matched_zone_id, v_authoritative_zone_fee
      FROM public.delivery_zones z
      WHERE z.is_active = true
        AND lower(z.slug) != 'store-pickup'
        AND lower(trim(z.name)) = lower(trim(v_delivery_zone))
      LIMIT 1;
    END IF;

    IF COALESCE(v_matched_area_name, '') = '' THEN
      v_matched_area_name := lower(trim(COALESCE(NULLIF(p->>'delivery_area', ''), v_delivery_zone, '')));
    END IF;

    v_base_delivery_fee := COALESCE(
      NULLIF(v_authoritative_zone_fee, 0),
      NULLIF(v_base_delivery_fee, 0),
      v_delivery_fee
    );
  ELSE
    v_delivery_fee := 0;
    v_base_delivery_fee := 0;
  END IF;

  -- ── 1. Product Availability, Authoritative Price, Pre-Order & Dispatch Rules ──
  IF v_items IS NOT NULL AND jsonb_typeof(v_items) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
    LOOP
      IF COALESCE(v_item->>'is_promo_reward', 'false') != 'true' THEN
        v_non_reward_item_count := v_non_reward_item_count + 1;
      END IF;

      IF (v_item->>'id') IS NOT NULL
         AND (v_item->>'id') != ''
         AND COALESCE(v_item->>'is_promo_reward', 'false') != 'true' THEN
        DECLARE
          v_prod_id bigint;
          v_prod_rec public.products%ROWTYPE;
          v_qty int := GREATEST(1, COALESCE((v_item->>'qty')::int, 1));
          v_item_exceeds boolean := false;
        BEGIN
          v_prod_id := (v_item->>'id')::bigint;
          SELECT * INTO v_prod_rec
          FROM public.products
          WHERE id = v_prod_id;

          IF NOT FOUND OR v_prod_rec.deleted_at IS NOT NULL THEN
            RAISE EXCEPTION 'Product "%" is no longer available.', COALESCE(v_item->>'name', 'Item');
          END IF;

          IF v_prod_rec.is_active = false THEN
            RAISE EXCEPTION 'Product "%" is currently out of stock / hidden and cannot be ordered.', COALESCE(v_prod_rec.name, v_item->>'name', 'Item');
          END IF;

          -- Authoritative server-side subtotal accumulation
          v_items_subtotal := v_items_subtotal + (COALESCE(v_prod_rec.price, 0) * v_qty);

          IF COALESCE(v_prod_rec.free_shipping, false) = false THEN
            v_all_free_shipping := false;
            v_all_items_free_shipping_eligible := false;
          ELSIF NOT v_is_pickup THEN
            DECLARE
              v_fs_mode text := COALESCE(v_prod_rec.free_shipping_zone_mode, 'all');
              v_fs_listed boolean := false;
              v_item_custom_fee numeric := NULL;
              v_item_outcome_fee numeric := NULL;
              v_overrides jsonb := COALESCE(v_prod_rec.free_shipping_fee_overrides, '[]'::jsonb);
            BEGIN
              IF jsonb_typeof(v_overrides) = 'array' AND jsonb_array_length(v_overrides) > 0 THEN
                IF COALESCE(v_matched_area_name, '') != '' THEN
                  SELECT (ov->>'fee')::numeric
                  INTO v_item_custom_fee
                  FROM jsonb_array_elements(v_overrides) AS ov
                  WHERE (ov->>'fee') ~ '^[0-9]+(\.[0-9]+)?$'
                    AND (ov->>'fee')::numeric >= 0
                    AND jsonb_typeof(ov->'areas') = 'array'
                    AND EXISTS (
                      SELECT 1
                      FROM jsonb_array_elements_text(ov->'areas') AS ov_area
                      WHERE lower(trim(ov_area)) = v_matched_area_name
                    )
                  LIMIT 1;
                END IF;

                IF v_item_custom_fee IS NULL AND v_matched_zone_id IS NOT NULL THEN
                  SELECT (ov->>'fee')::numeric
                  INTO v_item_custom_fee
                  FROM jsonb_array_elements(v_overrides) AS ov
                  WHERE (ov->>'fee') ~ '^[0-9]+(\.[0-9]+)?$'
                    AND (ov->>'fee')::numeric >= 0
                    AND jsonb_typeof(ov->'zone_ids') = 'array'
                    AND EXISTS (
                      SELECT 1
                      FROM jsonb_array_elements_text(ov->'zone_ids') AS ov_zid
                      WHERE ov_zid ~ '^[0-9]+$'
                        AND ov_zid::bigint = v_matched_zone_id
                    )
                  LIMIT 1;
                END IF;
              END IF;

              IF v_item_custom_fee IS NOT NULL THEN
                v_item_outcome_fee := v_item_custom_fee;
                IF v_item_custom_fee > 0 THEN
                  v_all_free_shipping := false;
                END IF;
                v_product_promo_delivery_fee := GREATEST(COALESCE(v_product_promo_delivery_fee, 0), v_item_custom_fee);
              ELSIF v_fs_mode IN ('exclude', 'include') THEN
                v_fs_listed := (
                  (
                    v_matched_zone_id IS NOT NULL
                    AND v_matched_zone_id = ANY(COALESCE(v_prod_rec.free_shipping_zone_ids, ARRAY[]::bigint[]))
                  )
                  OR (
                    COALESCE(v_matched_area_name, '') != ''
                    AND EXISTS (
                      SELECT 1
                      FROM unnest(COALESCE(v_prod_rec.free_shipping_areas, ARRAY[]::text[])) AS a_name
                      WHERE lower(trim(a_name)) = v_matched_area_name
                    )
                  )
                );

                IF (v_fs_mode = 'exclude' AND v_fs_listed)
                   OR (v_fs_mode = 'include' AND NOT v_fs_listed) THEN
                  v_all_free_shipping := false;
                  v_all_items_free_shipping_eligible := false;
                ELSE
                  v_item_outcome_fee := 0;
                  v_product_promo_delivery_fee := GREATEST(COALESCE(v_product_promo_delivery_fee, 0), 0);
                END IF;
              ELSE
                v_item_outcome_fee := 0;
                v_product_promo_delivery_fee := GREATEST(COALESCE(v_product_promo_delivery_fee, 0), 0);
              END IF;

              IF COALESCE(v_prod_rec.free_shipping_allow_mixed_cart, false) = true THEN
                v_has_mixed_sponsor := true;
                IF v_item_outcome_fee IS NOT NULL THEN
                  v_best_sponsor_fee := LEAST(COALESCE(v_best_sponsor_fee, v_item_outcome_fee), v_item_outcome_fee);
                END IF;
              END IF;
            END;
          END IF;

          -- Pre-Order Validation (reserve capacity ONLY once paid, via transition trigger if pending_payment)
          IF v_prod_rec.preorder_enabled = true THEN
            IF v_prod_rec.preorder_status IN ('closed', 'completed') THEN
              RAISE EXCEPTION 'Pre-orders for "%" are currently closed.', v_prod_rec.name;
            END IF;

            IF v_prod_rec.preorder_open_at IS NOT NULL AND v_now < v_prod_rec.preorder_open_at THEN
              RAISE EXCEPTION 'Pre-orders for "%" have not opened yet.', v_prod_rec.name;
            END IF;

            IF v_prod_rec.preorder_close_at IS NOT NULL AND v_now > v_prod_rec.preorder_close_at THEN
              RAISE EXCEPTION 'The pre-order window for "%" has closed.', v_prod_rec.name;
            END IF;

            IF v_prod_rec.preorder_max_capacity IS NOT NULL AND v_prod_rec.preorder_max_capacity > 0 THEN
              IF (COALESCE(v_prod_rec.preorder_reserved_qty, 0) + v_qty) > v_prod_rec.preorder_max_capacity THEN
                RAISE EXCEPTION 'Pre-order capacity for "%" has been reached (only % remaining).',
                  v_prod_rec.name, GREATEST(0, v_prod_rec.preorder_max_capacity - COALESCE(v_prod_rec.preorder_reserved_qty, 0));
              END IF;
            END IF;

            v_is_preorder := true;

            IF v_prod_rec.preorder_release_date IS NOT NULL THEN
              IF v_latest_release_date IS NULL OR v_prod_rec.preorder_release_date > v_latest_release_date THEN
                v_latest_release_date := v_prod_rec.preorder_release_date;
              END IF;
            END IF;

            IF v_prod_rec.preorder_scheduling_mode = 'schedule_at_checkout' THEN
              v_effective_scheduling_mode := 'schedule_at_checkout';
            END IF;

            v_preorder_items_snapshot := v_preorder_items_snapshot || jsonb_build_object(
              'product_id', v_prod_rec.id,
              'name', v_prod_rec.name,
              'qty', v_qty,
              'release_date', v_prod_rec.preorder_release_date,
              'scheduling_mode', v_prod_rec.preorder_scheduling_mode,
              'preorder_message', v_prod_rec.preorder_message,
              'open_at', v_prod_rec.preorder_open_at,
              'close_at', v_prod_rec.preorder_close_at
            );

            IF v_status NOT IN ('pending_payment', 'cancelled') THEN
              UPDATE public.products
              SET preorder_reserved_qty = COALESCE(preorder_reserved_qty, 0) + v_qty
              WHERE id = v_prod_rec.id;
            END IF;
          END IF;

          -- Dispatch-Capacity Surcharge Evaluation
          IF v_prod_rec.dispatch_surcharge_enabled = true AND NOT v_is_pickup THEN
            IF v_prod_rec.dispatch_aggregation_mode = 'combined_compatible' THEN
              v_combined_compatible_qty := v_combined_compatible_qty + v_qty;
              v_combined_rule_prod := v_prod_rec;
              v_has_combined_rule := true;
            ELSE
              IF v_prod_rec.dispatch_threshold_operator = 'gte' THEN
                v_item_exceeds := (v_qty >= COALESCE(v_prod_rec.dispatch_threshold_qty, 5));
              ELSE
                v_item_exceeds := (v_qty > COALESCE(v_prod_rec.dispatch_threshold_qty, 5));
              END IF;

              IF v_item_exceeds THEN
                v_requires_dedicated_dispatch := true;
                IF COALESCE(v_prod_rec.dispatch_fee_multiplier, 2) > v_max_dispatch_multiplier THEN
                  v_max_dispatch_multiplier := COALESCE(v_prod_rec.dispatch_fee_multiplier, 2);
                END IF;
                v_total_fixed_surcharge := v_total_fixed_surcharge + COALESCE(v_prod_rec.dispatch_fixed_surcharge, 0);
                v_dispatch_message := COALESCE(
                  NULLIF(v_prod_rec.dispatch_customer_message, ''),
                  'Your order exceeds the standard dispatch-box capacity. It will occupy the full dispatch box, so the rider cannot carry other customers'' orders alongside it. The delivery fee for this order is therefore doubled.'
                );
                v_dispatch_trigger_items := v_dispatch_trigger_items || jsonb_build_object(
                  'product_id', v_prod_rec.id,
                  'name', v_prod_rec.name,
                  'qty', v_qty,
                  'threshold_qty', v_prod_rec.dispatch_threshold_qty,
                  'threshold_operator', v_prod_rec.dispatch_threshold_operator,
                  'threshold_unit', v_prod_rec.dispatch_threshold_unit,
                  'multiplier', v_prod_rec.dispatch_fee_multiplier
                );
              END IF;
            END IF;
          END IF;

        EXCEPTION
          WHEN invalid_text_representation THEN
            v_all_free_shipping := false;
            v_all_items_free_shipping_eligible := false;
        END;
      ELSIF COALESCE(v_item->>'is_promo_reward', 'false') != 'true' THEN
        v_all_free_shipping := false;
        v_all_items_free_shipping_eligible := false;
      END IF;
    END LOOP;
  END IF;

  IF v_non_reward_item_count = 0 THEN
    v_all_free_shipping := false;
    v_product_promo_delivery_fee := NULL;
  ELSIF v_has_mixed_sponsor AND v_best_sponsor_fee IS NOT NULL THEN
    IF v_best_sponsor_fee = 0 THEN
      v_all_free_shipping := true;
      v_product_promo_delivery_fee := 0;
    ELSE
      v_all_free_shipping := false;
      v_product_promo_delivery_fee := v_best_sponsor_fee;
    END IF;
  ELSIF NOT v_all_items_free_shipping_eligible THEN
    v_all_free_shipping := false;
    v_product_promo_delivery_fee := NULL;
  END IF;

  IF v_has_combined_rule AND NOT v_is_pickup THEN
    DECLARE
      v_comb_exceeds boolean := false;
    BEGIN
      IF v_combined_rule_prod.dispatch_threshold_operator = 'gte' THEN
        v_comb_exceeds := (v_combined_compatible_qty >= COALESCE(v_combined_rule_prod.dispatch_threshold_qty, 5));
      ELSE
        v_comb_exceeds := (v_combined_compatible_qty > COALESCE(v_combined_rule_prod.dispatch_threshold_qty, 5));
      END IF;

      IF v_comb_exceeds THEN
        v_requires_dedicated_dispatch := true;
        IF COALESCE(v_combined_rule_prod.dispatch_fee_multiplier, 2) > v_max_dispatch_multiplier THEN
          v_max_dispatch_multiplier := COALESCE(v_combined_rule_prod.dispatch_fee_multiplier, 2);
        END IF;
        v_total_fixed_surcharge := v_total_fixed_surcharge + COALESCE(v_combined_rule_prod.dispatch_fixed_surcharge, 0);
        v_dispatch_message := COALESCE(
          NULLIF(v_combined_rule_prod.dispatch_customer_message, ''),
          'Your order exceeds the standard dispatch-box capacity. It will occupy the full dispatch box, so the rider cannot carry other customers'' orders alongside it. The delivery fee for this order is therefore doubled.'
        );
      END IF;
    END;
  END IF;

  -- ── 1b. Enforce Pre-Order Delivery Scheduling Date Rules Server-Side ──
  IF v_is_preorder THEN
    IF v_effective_scheduling_mode = 'schedule_at_checkout' AND v_scheduled_delivery_date IS NULL THEN
      RAISE EXCEPTION 'Please select a delivery date on or after the pre-order release date (%).', v_latest_release_date;
    END IF;

    IF v_scheduled_delivery_date IS NOT NULL AND v_latest_release_date IS NOT NULL THEN
      IF v_scheduled_delivery_date < v_latest_release_date THEN
        RAISE EXCEPTION 'Selected delivery date (%) cannot be earlier than the product release date (%).',
          v_scheduled_delivery_date, v_latest_release_date;
      END IF;
    END IF;

    IF v_scheduled_delivery_date IS NOT NULL THEN
      v_preorder_status := 'date_selected';
      v_delivery_status := COALESCE(v_delivery_status, 'Scheduled');
      v_scheduling_history := jsonb_build_array(
        jsonb_build_object(
          'timestamp', v_now,
          'actor', COALESCE(v_customer_name, 'Customer'),
          'actor_type', 'customer',
          'previous_date', NULL,
          'new_date', v_scheduled_delivery_date,
          'note', 'Selected during pre-order checkout'
        )
      );
    ELSE
      IF v_latest_release_date IS NOT NULL AND v_today >= v_latest_release_date THEN
        v_preorder_status := 'awaiting_customer_date';
      ELSE
        v_preorder_status := 'awaiting_release';
      END IF;
    END IF;
  END IF;

  IF (p->>'promo_id') IS NOT NULL AND (p->>'promo_id') != '' THEN
    BEGIN
      v_promo_id := (p->>'promo_id')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_promo_id := NULL;
    END;
  END IF;

  -- Qualifying Guinea Fowl birds count
  IF v_items IS NOT NULL AND jsonb_typeof(v_items) = 'array' THEN
    v_qualifying_birds := 0;
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
    LOOP
      v_item_name := lower(COALESCE(v_item->>'name', ''));
      v_item_qty := GREATEST(1, COALESCE((v_item->>'qty')::int, 1));

      IF (
        v_item_name LIKE '%rice%' OR v_item_name LIKE '%egg%' OR v_item_name LIKE '%chips%'
        OR v_item_name LIKE '%sauce%' OR v_item_name LIKE '%coleslaw%' OR v_item_name LIKE '%bread%'
        OR v_item_name LIKE '%drink%' OR v_item_name LIKE '%water%' OR v_item_name LIKE '%juice%'
        OR v_item_name LIKE '%palmwine%' OR v_item_name LIKE '%zobo%'
        OR v_item_name LIKE '%rabbit%' OR v_item_name LIKE '%chicken%' OR v_item_name LIKE '%kilishi%'
        OR v_item_name LIKE '%bag%' OR v_item_name LIKE '%package%' OR v_item_name LIKE '%gizzard%'
        OR v_item_name LIKE '%wing%'
      ) THEN
        CONTINUE;
      END IF;

      IF v_item_name LIKE '%2-bird%' OR v_item_name LIKE '%2 bird%' OR v_item_name LIKE '%two bird%' OR v_item_name LIKE '%duo%' OR v_item_name LIKE '%pair%' THEN
        v_qualifying_birds := v_qualifying_birds + (2 * v_item_qty);
      ELSIF v_item_name LIKE '%3-bird%' OR v_item_name LIKE '%3 bird%' OR v_item_name LIKE '%three bird%' OR v_item_name LIKE '%trio%' THEN
        v_qualifying_birds := v_qualifying_birds + (3 * v_item_qty);
      ELSIF v_item_name LIKE '%4-bird%' OR v_item_name LIKE '%4 bird%' OR v_item_name LIKE '%four bird%' OR v_item_name LIKE '%quad%' THEN
        v_qualifying_birds := v_qualifying_birds + (4 * v_item_qty);
      ELSIF v_item_name LIKE '%5-bird%' OR v_item_name LIKE '%5 bird%' OR v_item_name LIKE '%five bird%' OR v_item_name LIKE '%family pack%' OR v_item_name LIKE '%party pack%' OR v_item_name LIKE '%feast%' THEN
        v_qualifying_birds := v_qualifying_birds + (5 * v_item_qty);
      ELSIF v_item_name LIKE '%guinea%' OR v_item_name LIKE '%fowl%' OR v_item_name LIKE '%bird%' THEN
        v_qualifying_birds := v_qualifying_birds + v_item_qty;
      END IF;
    END LOOP;
  END IF;

  -- ── 2. Comprehensive Coupon Validation (using REAL coupons schema columns) ──
  IF v_coupon_code IS NOT NULL THEN
    SELECT * INTO v_coupon_rec
    FROM public.coupons
    WHERE UPPER(TRIM(code)) = v_coupon_code;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Coupon code % is invalid or does not exist.', v_coupon_code;
    END IF;

    IF v_coupon_rec.is_active != true THEN
      RAISE EXCEPTION 'Coupon code % is currently inactive.', v_coupon_code;
    END IF;

    IF v_coupon_rec.expires_at IS NOT NULL AND v_coupon_rec.expires_at < v_now THEN
      RAISE EXCEPTION 'Coupon code % has expired.', v_coupon_code;
    END IF;

    IF v_coupon_rec.max_uses IS NOT NULL AND COALESCE(v_coupon_rec.uses, 0) >= v_coupon_rec.max_uses THEN
      RAISE EXCEPTION 'Coupon code % has reached its maximum usage limit.', v_coupon_code;
    END IF;

    IF v_coupon_rec.min_order_amount IS NOT NULL AND v_items_subtotal < v_coupon_rec.min_order_amount THEN
      RAISE EXCEPTION 'Order subtotal of ₦% does not meet the minimum requirement of ₦% for coupon %.',
        v_items_subtotal, v_coupon_rec.min_order_amount, v_coupon_code;
    END IF;

    IF v_coupon_rec.type = 'free_delivery' AND v_is_pickup THEN
      RAISE EXCEPTION 'Free delivery coupon cannot be used on pickup orders.';
    END IF;

    IF v_coupon_rec.type = 'free_delivery' AND v_qualifying_birds < 3 THEN
      RAISE EXCEPTION 'Free delivery coupon requires ordering at least 3 Guinea Fowls.';
    END IF;

    IF v_coupon_rec.type = 'free_delivery' THEN
      v_coupon_free_delivery := true;
    END IF;

    IF v_coupon_rec.max_uses_per_customer IS NOT NULL AND (v_customer_phone IS NOT NULL OR v_customer_email IS NOT NULL) THEN
      DECLARE
        v_phone_clean text := regexp_replace(COALESCE(v_customer_phone, ''), '\D', '', 'g');
        v_phone_tail text := CASE WHEN length(v_phone_clean) >= 10 THEN right(v_phone_clean, 10) ELSE '' END;
        v_email_clean text := lower(trim(COALESCE(v_customer_email, '')));
        v_cust_uses int := 0;
      BEGIN
        SELECT COUNT(*) INTO v_cust_uses
        FROM public.orders o
        WHERE o.deleted_at IS NULL
          AND o.status NOT IN ('pending_payment', 'cancelled')
          AND UPPER(TRIM(COALESCE(o.coupon_code, ''))) = v_coupon_code
          AND (
            (v_phone_tail != '' AND length(regexp_replace(COALESCE(o.customer_phone, ''), '\D', '', 'g')) >= 10
              AND right(regexp_replace(o.customer_phone, '\D', '', 'g'), 10) = v_phone_tail)
            OR (v_email_clean != '' AND lower(trim(COALESCE(o.customer_email, ''))) = v_email_clean)
          );
        IF v_cust_uses >= v_coupon_rec.max_uses_per_customer THEN
          RAISE EXCEPTION 'You have already used coupon % the maximum number of times.', v_coupon_code;
        END IF;
      END;
    END IF;
  END IF;

  -- ── 3. Strict Promo Offer Validation (using real promo_offers columns) ──
  IF v_promo_id IS NOT NULL THEN
    SELECT * INTO v_promo_offer
    FROM public.promo_offers
    WHERE id = v_promo_id AND is_active = true;

    IF FOUND THEN
      IF (v_promo_offer.start_date IS NULL OR v_promo_offer.start_date <= v_today) AND
         (v_promo_offer.end_date IS NULL OR v_promo_offer.end_date >= v_today) THEN

        IF v_promo_offer.daily_quota IS NOT NULL THEN
          SELECT COUNT(*) INTO v_claimed_today
          FROM public.promo_redemptions
          WHERE promo_id = v_promo_id
            AND redemption_date = v_today
            AND status <> 'cancelled';

          IF v_claimed_today >= v_promo_offer.daily_quota THEN
            RAISE EXCEPTION 'Today''s promo claim limit has been reached.';
          END IF;
        END IF;

        IF v_promo_offer.per_customer_daily_limit IS NOT NULL AND v_customer_phone IS NOT NULL THEN
          SELECT COUNT(*) >= v_promo_offer.per_customer_daily_limit INTO v_has_claimed
          FROM public.promo_redemptions
          WHERE promo_id = v_promo_id
            AND redemption_date = v_today
            AND customer_phone = v_customer_phone
            AND status <> 'cancelled';

          IF v_has_claimed THEN
            RAISE EXCEPTION 'You have already claimed this promotion today.';
          END IF;
        END IF;

        IF v_promo_offer.reward_type = 'free_delivery' AND v_is_pickup THEN
          RAISE EXCEPTION 'Free delivery promo cannot be applied to Store Pickup.';
        END IF;

        IF v_promo_offer.reward_type = 'free_delivery' AND v_qualifying_birds < 3 THEN
          RAISE EXCEPTION 'Free delivery promo requires at least 3 Guinea Fowls.';
        END IF;

        v_promo_claimed := true;
      END IF;
    END IF;
  END IF;

  -- ── 4. Authoritative Delivery Zone, Address & Delivery Fee ──
  IF NOT v_is_pickup THEN
    IF NULLIF(TRIM(v_delivery_zone), '') IS NULL THEN
      RAISE EXCEPTION 'Please select your Lagos delivery zone before placing your order.';
    END IF;

    IF NULLIF(TRIM(COALESCE(p->>'delivery_address', '')), '') IS NULL THEN
      RAISE EXCEPTION 'Please enter your delivery street address before placing your order.';
    END IF;

    SELECT value INTO v_delivery_promo_cfg
    FROM public.app_settings
    WHERE key = 'delivery_promo'
    LIMIT 1;

    v_delivery_promo_enabled := COALESCE((v_delivery_promo_cfg->>'enabled')::boolean, false);
    v_area_key := lower(trim(COALESCE(NULLIF(p->>'delivery_area', ''), v_delivery_zone, '')));
    v_delivery_promo_discounted := (v_delivery_promo_enabled AND v_qualifying_birds >= 3);
    v_delivery_promo_free := (
      v_delivery_promo_discounted
      AND v_area_key != ''
      AND (v_delivery_promo_cfg->'area_fees'->>v_area_key) IS NOT NULL
      AND (v_delivery_promo_cfg->'area_fees'->>v_area_key)::numeric = 0
    );

    v_legit_free_delivery := (
      NOT v_requires_dedicated_dispatch
      AND (
        v_all_free_shipping
        OR v_delivery_promo_free
        OR v_coupon_free_delivery
        OR (v_promo_claimed AND v_promo_offer.reward_type = 'free_delivery')
      )
    );

    IF v_requires_dedicated_dispatch AND v_base_delivery_fee > 0 THEN
      v_delivery_fee := ROUND((v_base_delivery_fee * v_max_dispatch_multiplier) + v_total_fixed_surcharge);
    ELSIF v_legit_free_delivery THEN
      v_delivery_fee := 0;
    ELSIF v_product_promo_delivery_fee IS NOT NULL AND v_product_promo_delivery_fee > 0 THEN
      v_delivery_fee := v_product_promo_delivery_fee;
    ELSIF v_delivery_promo_discounted AND v_area_key != '' AND (v_delivery_promo_cfg->'area_fees' ? v_area_key) THEN
      v_promo_area_fee := ((v_delivery_promo_cfg->'area_fees')->>v_area_key)::numeric;
      v_delivery_fee := LEAST(GREATEST(0, v_base_delivery_fee), GREATEST(0, v_promo_area_fee));
    ELSIF v_authoritative_zone_fee IS NOT NULL AND v_authoritative_zone_fee > 0 THEN
      v_delivery_fee := v_authoritative_zone_fee;
    END IF;

    v_required_delivery_fee := CASE
      WHEN v_requires_dedicated_dispatch THEN v_delivery_fee
      WHEN NOT v_legit_free_delivery AND v_product_promo_delivery_fee IS NOT NULL AND v_product_promo_delivery_fee > 0 THEN v_product_promo_delivery_fee
      ELSE v_authoritative_zone_fee
    END;

    IF v_delivery_fee <= 0 AND NOT v_legit_free_delivery THEN
      RAISE EXCEPTION 'Please select a valid delivery zone to calculate your delivery fee (or choose Store Pickup).';
    END IF;

    IF NOT v_legit_free_delivery
       AND NOT v_delivery_promo_discounted
       AND v_required_delivery_fee IS NOT NULL
       AND v_required_delivery_fee > 0
       AND v_delivery_fee < v_required_delivery_fee THEN
      RAISE EXCEPTION 'Delivery fee mismatch for %. Expected at least ₦%, got ₦%. Please refresh and re-select your delivery zone.',
        v_delivery_zone, v_required_delivery_fee, v_delivery_fee;
    END IF;
  END IF;

  -- ── 5. Server-Authoritative Coupon Discount, VAT & Total ──
  IF v_coupon_rec.id IS NOT NULL THEN
    IF v_coupon_rec.type = 'percent' THEN
      v_coupon_discount := ROUND(((v_items_subtotal + v_delivery_fee) * COALESCE(v_coupon_rec.value, 0)) / 100.0);
      v_coupon_discount := LEAST(v_coupon_discount, v_items_subtotal + v_delivery_fee);
    ELSIF v_coupon_rec.type = 'fixed' THEN
      v_coupon_discount := LEAST(v_items_subtotal + v_delivery_fee, GREATEST(0, COALESCE(v_coupon_rec.value, 0)));
    ELSE
      v_coupon_discount := 0;
    END IF;
  ELSE
    v_coupon_discount := 0;
  END IF;

  v_vat_amount := CASE WHEN v_items_subtotal > 0 THEN 200 ELSE 0 END;
  IF v_items_subtotal > 0 THEN
    v_authoritative_total := GREATEST(0, v_items_subtotal + v_delivery_fee - v_coupon_discount) + v_vat_amount;
  ELSE
    -- Safeguard if an unexpected order has zero product-linked items
    v_authoritative_total := COALESCE((p->>'total')::numeric, 0);
  END IF;

  INSERT INTO public.orders (
    customer_name, customer_email, customer_phone,
    delivery_address, delivery_zone, store_id,
    payment_method, total, vat_amount, delivery_fee,
    coupon_code, coupon_discount, status, notes,
    paystack_ref, created_at, channel, user_id, idempotency_key,
    traffic_source, utm_source, utm_medium, utm_campaign, ad_click_id,
    scheduled_delivery_date, delivery_status,
    is_preorder, preorder_status, preorder_release_date, preorder_scheduling_mode,
    preorder_terms_snapshot, scheduling_history,
    requires_dedicated_dispatch, base_delivery_fee, dispatch_surcharge_snapshot
  ) VALUES (
    v_customer_name,
    v_customer_email,
    v_customer_phone,
    p->>'delivery_address',
    NULLIF(p->>'delivery_zone', ''),
    CASE WHEN (p->>'store_id') IS NOT NULL THEN (p->>'store_id')::bigint ELSE NULL END,
    p->>'payment_method',
    v_authoritative_total,
    v_vat_amount,
    v_delivery_fee,
    v_coupon_code,
    v_coupon_discount,
    v_status,
    NULLIF(p->>'notes', ''),
    NULLIF(p->>'paystack_ref', ''),
    now(),
    'storefront',
    auth.uid(),
    v_idempotency_key,
    NULLIF(p->>'traffic_source', ''),
    NULLIF(p->>'utm_source', ''),
    NULLIF(p->>'utm_medium', ''),
    NULLIF(p->>'utm_campaign', ''),
    NULLIF(p->>'ad_click_id', ''),
    v_scheduled_delivery_date,
    v_delivery_status,
    v_is_preorder,
    v_preorder_status,
    v_latest_release_date,
    CASE WHEN v_is_preorder THEN v_effective_scheduling_mode ELSE NULL END,
    CASE WHEN v_is_preorder THEN jsonb_build_object(
      'captured_at', v_now,
      'release_date', v_latest_release_date,
      'scheduling_mode', v_effective_scheduling_mode,
      'selected_delivery_date_at_checkout', v_scheduled_delivery_date,
      'items', v_preorder_items_snapshot
    ) ELSE NULL END,
    v_scheduling_history,
    v_requires_dedicated_dispatch,
    v_base_delivery_fee,
    CASE WHEN v_requires_dedicated_dispatch THEN jsonb_build_object(
      'captured_at', v_now,
      'base_delivery_fee', v_base_delivery_fee,
      'multiplier', v_max_dispatch_multiplier,
      'fixed_surcharge', v_total_fixed_surcharge,
      'final_delivery_fee', v_delivery_fee,
      'customer_message', v_dispatch_message,
      'triggering_items', v_dispatch_trigger_items
    ) ELSE NULL END
  )
  RETURNING id INTO v_id;

  -- Persist authoritative order_items rows using LIVE product price (never stale client price)
  IF COALESCE((p->>'insert_items_atomically')::boolean, false) = true
     AND v_items IS NOT NULL
     AND jsonb_typeof(v_items) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
    LOOP
      DECLARE
        v_item_prod_id bigint := NULL;
        v_item_prod_name text := NULL;
        v_item_prod_price numeric := NULL;
        v_item_is_preorder boolean := false;
        v_item_release_date date := NULL;
        v_is_reward boolean := (COALESCE(v_item->>'is_promo_reward', 'false') = 'true');
      BEGIN
        IF (v_item->>'id') IS NOT NULL
           AND (v_item->>'id') ~ '^[0-9]+$'
           AND NOT v_is_reward THEN
          v_item_prod_id := (v_item->>'id')::bigint;
          SELECT p.name, p.price, COALESCE(p.preorder_enabled, false), p.preorder_release_date
          INTO v_item_prod_name, v_item_prod_price, v_item_is_preorder, v_item_release_date
          FROM public.products p
          WHERE p.id = v_item_prod_id;
        END IF;

        INSERT INTO public.order_items (
          order_id,
          product_id,
          name,
          qty,
          price,
          is_preorder,
          preorder_release_date
        ) VALUES (
          v_id,
          v_item_prod_id,
          COALESCE(NULLIF(v_item_prod_name, ''), NULLIF(v_item->>'name', ''), 'Smokey Product'),
          GREATEST(1, COALESCE((v_item->>'qty')::int, 1)),
          CASE
            WHEN v_is_reward THEN 0
            ELSE COALESCE(v_item_prod_price, (v_item->>'price')::numeric, 0)
          END,
          COALESCE(v_item_is_preorder, (v_item->>'is_preorder')::boolean, false),
          COALESCE(v_item_release_date, NULLIF(v_item->>'preorder_release_date', '')::date)
        );
      END;
    END LOOP;
  END IF;

  -- Record promo redemption if promo was claimed
  IF v_promo_claimed AND v_promo_offer.id IS NOT NULL THEN
    INSERT INTO public.promo_redemptions (
      promo_id, order_id, customer_phone, customer_email,
      customer_name, user_id, redemption_date, status,
      reward_details
    ) VALUES (
      v_promo_offer.id,
      v_id,
      v_customer_phone,
      v_customer_email,
      v_customer_name,
      auth.uid(),
      v_today,
      CASE WHEN v_status = 'pending_payment' THEN 'reserved' ELSE 'completed' END,
      jsonb_build_object(
        'reward_type', v_promo_offer.reward_type,
        'reward_product_id', v_promo_offer.reward_product_id,
        'reward_product_name', v_promo_offer.reward_product_name,
        'reward_qty', v_promo_offer.reward_qty,
        'reward_discount_value', v_promo_offer.reward_discount_value
      )
    );
  END IF;

  -- Link session_id cleanly
  IF v_session_id IS NOT NULL THEN
    UPDATE public.cart_sessions
    SET order_id     = v_id,
        stage        = CASE WHEN v_status = 'pending_payment' THEN 'payment_pending' ELSE 'converted' END,
        converted_at = CASE WHEN v_status = 'pending_payment' THEN converted_at ELSE COALESCE(converted_at, now()) END,
        last_active_at = now()
    WHERE session_id = v_session_id;
  END IF;

  RETURN v_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.create_storefront_order(jsonb) TO anon, authenticated, service_role;

-- ── 6. Idempotent Paystack Webhook Confirmation RPC ──────────────────────────
CREATE OR REPLACE FUNCTION public.confirm_payment_webhook(
  p_order_id    text,
  p_reference   text,
  p_amount_kobo bigint,
  p_channel     text,
  p_event_key   text,
  p_raw_event   jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order         public.orders%ROWTYPE;
  v_event_id      uuid;
  v_expected_kobo bigint;
BEGIN
  INSERT INTO public.payment_webhook_events (provider, event_key, reference, event_type, order_id, payload)
  VALUES ('paystack', p_event_key, p_reference, COALESCE(p_raw_event->>'event', 'charge.success'), p_order_id, COALESCE(p_raw_event, '{}'::jsonb))
  ON CONFLICT (event_key) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    RETURN jsonb_build_object('success', true, 'already_processed', true, 'order_id', p_order_id);
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'order_not_found', 'order_id', p_order_id);
  END IF;

  v_expected_kobo := ROUND(COALESCE(v_order.total, 0) * 100);
  IF p_amount_kobo <> v_expected_kobo THEN
    RETURN jsonb_build_object('success', false, 'error', 'amount_mismatch', 'expected_kobo', v_expected_kobo, 'received_kobo', p_amount_kobo);
  END IF;

  IF v_order.status IN ('pending_payment', 'cancelled') AND v_order.paid_at IS NULL THEN
    UPDATE public.orders
    SET status          = 'processing',
        paid_at         = now(),
        payment_channel = COALESCE(p_channel, payment_channel),
        paystack_ref    = COALESCE(NULLIF(p_reference, ''), paystack_ref),
        cancel_reason   = NULL,
        updated_at      = now()
    WHERE id = v_order.id
    RETURNING * INTO v_order;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_processed', false,
    'order_id', v_order.id,
    'status', v_order.status,
    'paid', (v_order.paid_at IS NOT NULL)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.confirm_payment_webhook(text, text, bigint, text, text, jsonb) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.confirm_payment_webhook(text, text, bigint, text, text, jsonb) TO service_role;

-- ── 7. Lock Down Mid-Dispatch Self-Rescheduling & Enrich Tracking ────────────
CREATE OR REPLACE FUNCTION public.schedule_preorder_delivery(
  p_order_id text,
  p_delivery_date date,
  p_contact text DEFAULT NULL::text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_contact_clean text := lower(trim(COALESCE(p_contact, '')));
  v_contact_phone text := right(regexp_replace(COALESCE(p_contact, ''), '\D', '', 'g'), 10);
  v_order_phone text;
  v_is_staff boolean := false;
  v_is_authorized boolean := false;
  v_today_lagos date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date;
  v_min_date date;
  v_actor_name text;
  v_actor_type text;
  v_history_entry jsonb;
  v_new_delivery_status text;
BEGIN
  IF p_delivery_date IS NULL THEN
    RAISE EXCEPTION 'Please select a valid delivery date.';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE UPPER(TRIM(id)) = UPPER(TRIM(p_order_id))
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  IF v_order.status IN ('cancelled', 'delivered') THEN
    RAISE EXCEPTION 'Order % is already % and cannot be rescheduled.', v_order.id, v_order.status;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    v_is_staff := public.is_staff();
  END IF;

  v_order_phone := right(regexp_replace(COALESCE(v_order.customer_phone, ''), '\D', '', 'g'), 10);

  IF v_is_staff THEN
    v_is_authorized := true;
    v_actor_type := 'admin';
    v_actor_name := COALESCE(NULLIF(p_contact, ''), 'Admin');
  ELSIF auth.uid() IS NOT NULL AND v_order.user_id = auth.uid() THEN
    v_is_authorized := true;
    v_actor_type := 'customer';
    v_actor_name := COALESCE(v_order.customer_name, 'Customer');
  ELSIF v_contact_clean != '' THEN
    IF (v_contact_phone != '' AND length(v_contact_phone) >= 7 AND v_order_phone = v_contact_phone)
       OR (v_order.customer_email IS NOT NULL AND lower(trim(v_order.customer_email)) = v_contact_clean) THEN
      v_is_authorized := true;
      v_actor_type := 'customer';
      v_actor_name := COALESCE(v_order.customer_name, 'Customer');
    END IF;
  END IF;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'Unauthorized: please verify your order phone number or email address.';
  END IF;

  -- Block customer self-rescheduling once order is packaged or handed to a rider
  IF NOT v_is_staff THEN
    IF COALESCE(v_order.packaging_status, '') = 'packaged'
       OR v_order.rider_id IS NOT NULL
       OR COALESCE(v_order.rider_type, '') = 'external_third_party'
       OR lower(COALESCE(v_order.delivery_status, '')) IN (
         'in transit', 'in_transit', 'out for delivery', 'out_for_delivery',
         'picked up', 'picked_up', 'delivered', 'collected'
       ) THEN
      RAISE EXCEPTION 'This order is already being packaged or dispatched and can no longer be rescheduled online. Please contact support.';
    END IF;
  END IF;

  IF NOT v_is_staff
     AND v_order.is_preorder = true
     AND COALESCE(v_order.preorder_scheduling_mode, 'schedule_after_release') = 'schedule_after_release'
     AND v_order.preorder_release_date IS NOT NULL
     AND v_today_lagos < v_order.preorder_release_date THEN
    RAISE EXCEPTION 'Delivery date selection for this pre-order opens on %.', v_order.preorder_release_date;
  END IF;

  IF v_is_staff THEN
    v_min_date := COALESCE(v_order.preorder_release_date, v_today_lagos);
  ELSE
    v_min_date := GREATEST(COALESCE(v_order.preorder_release_date, v_today_lagos), v_today_lagos);
  END IF;

  IF p_delivery_date < v_min_date THEN
    RAISE EXCEPTION 'Selected delivery date (%) cannot be earlier than %.', p_delivery_date, v_min_date;
  END IF;

  v_new_delivery_status := CASE
    WHEN v_order.scheduled_delivery_date IS NULL THEN 'Scheduled'
    ELSE 'Rescheduled'
  END;

  v_history_entry := jsonb_build_object(
    'timestamp', now(),
    'actor', v_actor_name,
    'actor_type', v_actor_type,
    'previous_date', v_order.scheduled_delivery_date,
    'new_date', p_delivery_date,
    'note', COALESCE(NULLIF(p_note, ''), CASE WHEN v_order.scheduled_delivery_date IS NULL THEN 'Delivery date selected' ELSE 'Delivery date rescheduled' END)
  );

  UPDATE public.orders
  SET scheduled_delivery_date = p_delivery_date,
      delivery_status = v_new_delivery_status,
      delivery_rescheduled_at = now(),
      delivery_rescheduled_by = v_actor_name,
      preorder_status = CASE
        WHEN is_preorder = true AND COALESCE(preorder_status, '') IN ('', 'awaiting_release', 'awaiting_customer_date', 'overdue', 'date_selected')
          THEN 'date_selected'
        ELSE preorder_status
      END,
      preorder_date_conflict_flagged = false,
      scheduling_history = COALESCE(scheduling_history, '[]'::jsonb) || jsonb_build_array(v_history_entry)
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'scheduled_delivery_date', v_order.scheduled_delivery_date,
    'delivery_status', v_order.delivery_status,
    'preorder_status', v_order.preorder_status,
    'delivery_rescheduled_by', v_order.delivery_rescheduled_by,
    'delivery_rescheduled_at', v_order.delivery_rescheduled_at,
    'scheduling_history', v_order.scheduling_history
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_order_tracking(p_order_id text, p_phone_or_email text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order              public.orders%ROWTYPE;
  v_items              jsonb;
  v_history            jsonb := '[]'::jsonb;
  v_contact_clean      text := lower(trim(COALESCE(p_phone_or_email, '')));
  v_contact_phone      text := right(regexp_replace(COALESCE(p_phone_or_email, ''), '\D', '', 'g'), 10);
  v_order_phone        text;
  v_authorized         boolean := false;
  v_today_lagos        date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date;
  v_payment_status     text;
  v_fulfillment_status text;
  v_locked_dispatch    boolean := false;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE UPPER(TRIM(id)) = UPPER(TRIM(p_order_id))
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  v_order_phone := right(regexp_replace(COALESCE(v_order.customer_phone, ''), '\D', '', 'g'), 10);

  IF auth.uid() IS NOT NULL AND (v_order.user_id = auth.uid() OR public.is_staff()) THEN
    v_authorized := true;
  ELSIF v_contact_clean != '' THEN
    IF (v_contact_phone != '' AND length(v_contact_phone) >= 7 AND v_order_phone = v_contact_phone)
       OR (v_order.customer_email IS NOT NULL AND lower(trim(v_order.customer_email)) = v_contact_clean) THEN
      v_authorized := true;
    END IF;
  END IF;

  IF NOT v_authorized THEN
    RAISE EXCEPTION 'Please enter the phone number or email address used for this order.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', oi.id,
    'product_id', oi.product_id,
    'name', oi.name,
    'qty', oi.qty,
    'price', oi.price,
    'image', p.image,
    'line_total', (COALESCE(oi.qty, 1) * COALESCE(oi.price, 0)),
    'is_preorder', COALESCE(oi.is_preorder, false),
    'preorder_release_date', oi.preorder_release_date
  ) ORDER BY oi.id), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  LEFT JOIN public.products p ON p.id = oi.product_id
  WHERE oi.order_id = v_order.id;

  BEGIN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'to_status', h.to_status,
      'note', h.note,
      'created_at', h.created_at
    ) ORDER BY h.created_at ASC), '[]'::jsonb)
    INTO v_history
    FROM public.order_status_history h
    WHERE h.order_id = v_order.id;
  EXCEPTION WHEN OTHERS THEN
    v_history := '[]'::jsonb;
  END;

  v_payment_status := CASE
    WHEN v_order.paid_at IS NOT NULL OR lower(COALESCE(v_order.status, '')) IN ('processing', 'shipped', 'delivered', 'paid') THEN 'paid'
    WHEN lower(COALESCE(v_order.status, '')) = 'cancelled' THEN 'failed'
    ELSE 'pending'
  END;

  v_fulfillment_status := CASE
    WHEN lower(COALESCE(v_order.status, '')) = 'cancelled' THEN 'cancelled'
    WHEN lower(COALESCE(v_order.status, '')) = 'delivered'
      OR lower(COALESCE(v_order.delivery_status, '')) = 'delivered'
      OR v_order.delivered_at IS NOT NULL THEN 'delivered'
    WHEN lower(COALESCE(v_order.delivery_status, '')) IN ('in_transit', 'in transit')
      OR lower(COALESCE(v_order.status, '')) = 'shipped' THEN 'out_for_delivery'
    WHEN lower(COALESCE(v_order.packaging_status, '')) = 'packaged' THEN 'packaged'
    ELSE v_order.status
  END;

  v_locked_dispatch := (
    v_order.status IN ('cancelled', 'delivered')
    OR COALESCE(v_order.packaging_status, '') = 'packaged'
    OR v_order.rider_id IS NOT NULL
    OR COALESCE(v_order.rider_type, '') = 'external_third_party'
    OR lower(COALESCE(v_order.delivery_status, '')) IN (
      'in transit', 'in_transit', 'out for delivery', 'out_for_delivery',
      'picked up', 'picked_up', 'delivered', 'collected'
    )
  );

  RETURN jsonb_build_object(
    'id', v_order.id,
    'customer_name', v_order.customer_name,
    'customer_phone', v_order.customer_phone,
    'customer_email', v_order.customer_email,
    'delivery_address', v_order.delivery_address,
    'delivery_zone', v_order.delivery_zone,
    'total', v_order.total,
    'vat_amount', COALESCE(v_order.vat_amount, 0),
    'delivery_fee', v_order.delivery_fee,
    'coupon_discount', v_order.coupon_discount,
    'status', v_order.status,
    'payment_status', v_payment_status,
    'fulfillment_status', v_fulfillment_status,
    'delivery_status', v_order.delivery_status,
    'packaging_status', v_order.packaging_status,
    'rider_id', v_order.rider_id,
    'rider_name', v_order.rider_name,
    'rider_type', v_order.rider_type,
    'external_rider_status', v_order.external_rider_status,
    'payment_method', v_order.payment_method,
    'paid', (v_order.paid_at IS NOT NULL OR v_payment_status = 'paid'),
    'paid_at', v_order.paid_at,
    'packaged_at', v_order.packaged_at,
    'pickup_at', v_order.pickup_at,
    'delivered_at', v_order.delivered_at,
    'created_at', v_order.created_at,
    'updated_at', v_order.updated_at,
    'delivery_pin', v_order.delivery_pin,
    'delivery_pin_verified_at', v_order.delivery_pin_verified_at,
    'is_preorder', COALESCE(v_order.is_preorder, false),
    'preorder_status', v_order.preorder_status,
    'preorder_release_date', v_order.preorder_release_date,
    'preorder_scheduling_mode', v_order.preorder_scheduling_mode,
    'scheduled_delivery_date', v_order.scheduled_delivery_date,
    'can_schedule_now', CASE
      WHEN v_locked_dispatch THEN false
      WHEN v_order.preorder_scheduling_mode = 'schedule_at_checkout' THEN true
      WHEN v_order.preorder_release_date IS NULL THEN true
      WHEN v_today_lagos >= v_order.preorder_release_date THEN true
      ELSE false
    END,
    'order_items', v_items,
    'status_history', v_history
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_preorder_for_scheduling(p_order_id text, p_contact text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_items jsonb;
  v_contact_clean text := lower(trim(COALESCE(p_contact, '')));
  v_contact_phone text := right(regexp_replace(COALESCE(p_contact, ''), '\D', '', 'g'), 10);
  v_order_phone text;
  v_is_authorized boolean := false;
  v_today_lagos date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date;
  v_locked_dispatch boolean := false;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE UPPER(TRIM(id)) = UPPER(TRIM(p_order_id))
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  v_order_phone := right(regexp_replace(COALESCE(v_order.customer_phone, ''), '\D', '', 'g'), 10);

  IF auth.uid() IS NOT NULL AND (v_order.user_id = auth.uid() OR public.is_staff()) THEN
    v_is_authorized := true;
  ELSIF v_contact_clean != '' THEN
    IF (v_contact_phone != '' AND length(v_contact_phone) >= 7 AND v_order_phone = v_contact_phone)
       OR (v_order.customer_email IS NOT NULL AND lower(trim(v_order.customer_email)) = v_contact_clean) THEN
      v_is_authorized := true;
    END IF;
  END IF;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'Please provide the phone number or email address used for this order to view or schedule delivery.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', oi.id,
    'name', oi.name,
    'qty', oi.qty,
    'price', oi.price,
    'is_preorder', oi.is_preorder,
    'preorder_release_date', oi.preorder_release_date
  )), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  v_locked_dispatch := (
    v_order.status IN ('cancelled', 'delivered')
    OR COALESCE(v_order.packaging_status, '') = 'packaged'
    OR v_order.rider_id IS NOT NULL
    OR COALESCE(v_order.rider_type, '') = 'external_third_party'
    OR lower(COALESCE(v_order.delivery_status, '')) IN (
      'in transit', 'in_transit', 'out for delivery', 'out_for_delivery',
      'picked up', 'picked_up', 'delivered', 'collected'
    )
  );

  RETURN jsonb_build_object(
    'id', v_order.id,
    'customer_name', v_order.customer_name,
    'customer_phone', v_order.customer_phone,
    'customer_email', v_order.customer_email,
    'delivery_address', v_order.delivery_address,
    'delivery_zone', v_order.delivery_zone,
    'total', v_order.total,
    'delivery_fee', v_order.delivery_fee,
    'status', v_order.status,
    'packaging_status', v_order.packaging_status,
    'rider_id', v_order.rider_id,
    'rider_type', v_order.rider_type,
    'created_at', v_order.created_at,
    'is_preorder', v_order.is_preorder,
    'preorder_status', v_order.preorder_status,
    'preorder_release_date', v_order.preorder_release_date,
    'preorder_scheduling_mode', v_order.preorder_scheduling_mode,
    'scheduled_delivery_date', v_order.scheduled_delivery_date,
    'delivery_status', v_order.delivery_status,
    'scheduling_history', COALESCE(v_order.scheduling_history, '[]'::jsonb),
    'requires_dedicated_dispatch', v_order.requires_dedicated_dispatch,
    'dispatch_surcharge_snapshot', v_order.dispatch_surcharge_snapshot,
    'can_schedule_now', CASE
      WHEN v_locked_dispatch THEN false
      WHEN v_order.preorder_scheduling_mode = 'schedule_at_checkout' THEN true
      WHEN v_order.preorder_release_date IS NULL THEN true
      WHEN v_today_lagos >= v_order.preorder_release_date THEN true
      ELSE false
    END,
    'min_selectable_date', GREATEST(COALESCE(v_order.preorder_release_date, v_today_lagos), v_today_lagos),
    'order_items', v_items
  );
END;
$function$;

-- ── 8. Fix invoke_reconcile_payments Timeout (25s) ───────────────────────────
CREATE OR REPLACE FUNCTION public.invoke_reconcile_payments()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'net', 'vault'
AS $function$
DECLARE
  hook_secret text;
BEGIN
  BEGIN
    SELECT decrypted_secret INTO hook_secret
    FROM vault.decrypted_secrets
    WHERE name = 'RECONCILE_HOOK_SECRET'
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    hook_secret := NULL;
  END;

  PERFORM net.http_post(
    url     := 'https://itpnfalqjjicesqcjzix.functions.supabase.co/reconcile-payments',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'x-hook-secret', coalesce(hook_secret, '')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
END;
$function$;

-- ── 9. Safe Data Backfills (Option A & Option A) ─────────────────────────────
-- 9a. Expire legacy (>48h old) pending_payment rows WITHOUT touching products.stock
--     (handle_order_cancellation() ignores pending_payment -> cancelled).
UPDATE public.orders
SET status        = 'cancelled',
    cancel_reason = 'Payment expired (legacy pending_payment cleanup)',
    updated_at    = now()
WHERE status = 'pending_payment'
  AND deleted_at IS NULL
  AND paid_at IS NULL
  AND created_at < now() - interval '48 hours';

-- 9b. Recompute preorder_reserved_qty from actual active paid pre-orders
UPDATE public.products p
SET preorder_reserved_qty = COALESCE((
  SELECT SUM(COALESCE(oi.qty, 1))
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.product_id = p.id
    AND o.deleted_at IS NULL
    AND o.status NOT IN ('pending_payment', 'cancelled')
), 0)
WHERE COALESCE(p.preorder_reserved_qty, 0) > 0
   OR COALESCE(p.preorder_enabled, false) = true;

-- 9c. Backfill vat_amount = 200 on historical storefront Paystack orders where residual = 200
WITH item_sums AS (
  SELECT order_id, COALESCE(SUM(price * qty), 0) AS items_sum
  FROM public.order_items
  GROUP BY order_id
)
UPDATE public.orders o
SET vat_amount = 200
FROM item_sums i
WHERE i.order_id = o.id
  AND o.channel = 'storefront'
  AND o.payment_method = 'paystack'
  AND o.deleted_at IS NULL
  AND COALESCE(o.vat_amount, 0) = 0
  AND ROUND(o.total - i.items_sum - COALESCE(o.delivery_fee, 0) + COALESCE(o.coupon_discount, 0)) = 200;

-- 9d. Backfill false-abandoned cart_sessions (last 30 days) where customer actually paid
WITH matched_sessions AS (
  SELECT DISTINCT ON (cs.id)
    cs.id AS session_pk,
    o.id AS matched_order_id,
    o.created_at AS matched_order_created_at
  FROM public.cart_sessions cs
  JOIN public.orders o
    ON o.deleted_at IS NULL
   AND o.status NOT IN ('pending_payment', 'cancelled')
   AND o.created_at BETWEEN cs.created_at - interval '10 minutes' AND cs.last_active_at + interval '6 hours'
   AND (
     (
       cs.customer_phone IS NOT NULL
       AND length(regexp_replace(cs.customer_phone, '\D', '', 'g')) >= 10
       AND length(regexp_replace(COALESCE(o.customer_phone, ''), '\D', '', 'g')) >= 10
       AND right(regexp_replace(cs.customer_phone, '\D', '', 'g'), 10) = right(regexp_replace(o.customer_phone, '\D', '', 'g'), 10)
     )
     OR (
       cs.customer_email IS NOT NULL
       AND trim(cs.customer_email) <> ''
       AND lower(trim(cs.customer_email)) = lower(trim(COALESCE(o.customer_email, '')))
     )
   )
  WHERE cs.created_at >= now() - interval '30 days'
    AND cs.stage <> 'converted'
  ORDER BY cs.id, o.created_at ASC
)
UPDATE public.cart_sessions cs
SET stage        = 'converted',
    order_id     = COALESCE(cs.order_id, m.matched_order_id),
    converted_at = COALESCE(cs.converted_at, m.matched_order_created_at),
    last_active_at = GREATEST(COALESCE(cs.last_active_at, m.matched_order_created_at), m.matched_order_created_at)
FROM matched_sessions m
WHERE cs.id = m.session_pk;
