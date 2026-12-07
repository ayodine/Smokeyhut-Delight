-- Fix rider delivery fee accounting across atomic order lifecycle RPCs,
-- storefront order creation fallback, Product 73 excluded areas sync,
-- and idempotent historical backfill of app_settings.rider_trip_ledger.

-- 1. Canonical Effective Rider Delivery Fee Resolver
-- Store Pickup -> 0
-- Door delivery -> GREATEST(customer_delivery_fee, base_delivery_fee, zone_price_lookup)
--   - Free delivery promo (0 vs 4000) -> 4000
--   - Reduced-fee promo override (500 vs 4500) -> 4500
--   - 2x Dedicated Dispatch surcharge (8000 vs 4000) -> 8000
--   - Standard paid order (4000 vs 4000) -> 4000
CREATE OR REPLACE FUNCTION public.resolve_effective_rider_delivery_fee(
  p_delivery_fee numeric,
  p_base_delivery_fee numeric,
  p_delivery_zone text,
  p_delivery_address text DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_zone_clean text := lower(btrim(COALESCE(p_delivery_zone, '')));
  v_addr_clean text := lower(btrim(COALESCE(p_delivery_address, '')));
  v_zone_price numeric := 0;
BEGIN
  IF v_zone_clean ~ 'pickup' OR v_addr_clean ~ 'store\s*pickup|counter\s*pickup' THEN
    RETURN 0;
  END IF;

  IF v_zone_clean <> '' THEN
    SELECT dz.price
      INTO v_zone_price
      FROM public.delivery_zones dz
     WHERE lower(btrim(dz.name)) = v_zone_clean
     LIMIT 1;

    IF COALESCE(v_zone_price, 0) <= 0 THEN
      SELECT dz.price
        INTO v_zone_price
        FROM public.delivery_areas da
        JOIN public.delivery_zones dz ON dz.id = da.zone_id
       WHERE lower(btrim(da.name)) = v_zone_clean
       LIMIT 1;
    END IF;
  END IF;

  RETURN GREATEST(
    COALESCE(p_delivery_fee, 0),
    COALESCE(p_base_delivery_fee, 0),
    COALESCE(v_zone_price, 0)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_effective_rider_delivery_fee(numeric, numeric, text, text) TO anon, authenticated, service_role;

-- 2a. Update assign_order_rider to persist effective rider delivery fee & metadata
CREATE OR REPLACE FUNCTION public.assign_order_rider(
  p_order_ref text,
  p_rider_type text,
  p_rider_name text,
  p_rider_id bigint DEFAULT NULL,
  p_booked_fee numeric DEFAULT NULL,
  p_fee_evidence_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text;
  v_rider_type text;
  v_rider_name text;
  v_clean_evidence text;
  v_next_verify_status text;
  v_safe_rider_id integer;
  v_effective_fee numeric;
  v_ledger_entry jsonb;
BEGIN
  v_canonical := trim(COALESCE(p_order_ref, ''));
  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  v_rider_type := lower(trim(COALESCE(p_rider_type, 'internal')));
  IF v_rider_type NOT IN ('internal', 'third_party') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_rider_type', 'message', 'Rider type must be internal or third_party');
  END IF;

  v_rider_name := trim(COALESCE(p_rider_name, ''));
  IF v_rider_name = '' OR lower(v_rider_name) = 'unassigned' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_rider', 'message', 'A valid rider or courier name is required');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  IF p_fee_evidence_path IS NOT NULL
     AND trim(p_fee_evidence_path) ~* '^(data:image/|https?://|/)' THEN
    v_clean_evidence := trim(p_fee_evidence_path);
  ELSE
    v_clean_evidence := v_order.fee_evidence_path;
  END IF;

  IF v_rider_type = 'third_party' THEN
    IF lower(COALESCE(v_order.fee_verify_status, '')) IN ('approved', 'flagged') THEN
      v_next_verify_status := lower(v_order.fee_verify_status);
    ELSE
      v_next_verify_status := 'pending';
    END IF;
    v_safe_rider_id := NULL;
  ELSE
    v_next_verify_status := 'none';
    v_safe_rider_id := CASE
      WHEN p_rider_id IS NOT NULL AND p_rider_id BETWEEN 1 AND 2147483647 THEN p_rider_id::integer
      ELSE NULL
    END;
  END IF;

  UPDATE public.orders
  SET
    packaging_status = 'packaged',
    packaged_at = COALESCE(packaged_at, now()),
    delivery_status = CASE
      WHEN lower(COALESCE(delivery_status, '')) IN ('in transit', 'delivered') THEN delivery_status
      ELSE 'Assigned'
    END,
    rider_name = v_rider_name,
    rider_id = v_safe_rider_id,
    rider_type = v_rider_type,
    third_party_provider = CASE WHEN v_rider_type = 'third_party' THEN v_rider_name ELSE NULL END,
    booked_fee = CASE WHEN v_rider_type = 'third_party' THEN COALESCE(p_booked_fee, booked_fee) ELSE NULL END,
    fee_evidence_path = CASE WHEN v_rider_type = 'third_party' THEN v_clean_evidence ELSE fee_evidence_path END,
    fee_verify_status = v_next_verify_status,
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  v_effective_fee := public.resolve_effective_rider_delivery_fee(
    v_order.delivery_fee,
    v_order.base_delivery_fee,
    v_order.delivery_zone,
    v_order.delivery_address
  );

  IF v_rider_type = 'internal' THEN
    v_ledger_entry := jsonb_build_object(
      'order_ref', v_canonical,
      'rider_name', v_order.rider_name,
      'rider_user_id', COALESCE(p_rider_id, v_order.rider_id),
      'customer_name', v_order.customer_name,
      'address', v_order.delivery_address,
      'delivery_fee', v_effective_fee,
      'base_delivery_fee', GREATEST(COALESCE(v_order.base_delivery_fee, 0), v_effective_fee),
      'customer_delivery_fee', COALESCE(v_order.delivery_fee, 0),
      'delivery_zone', v_order.delivery_zone,
      'status', CASE
        WHEN lower(COALESCE(v_order.delivery_status, '')) = 'delivered' THEN 'delivered'
        WHEN lower(COALESCE(v_order.delivery_status, '')) IN ('in transit', 'in_transit') THEN 'in_transit'
        ELSE 'assigned'
      END,
      'dispatch_date', to_char(now(), 'YYYY-MM-DD')
    );

    UPDATE public.app_settings
    SET
      value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(v_canonical, COALESCE(value->v_canonical, '{}'::jsonb) || v_ledger_entry),
      updated_at = now()
    WHERE key = 'rider_trip_ledger';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'order', row_to_json(v_order),
    'effective_rider_delivery_fee', v_effective_fee
  );
END;
$$;

-- 2b. Update confirm_rider_collection to persist effective rider delivery fee & metadata
CREATE OR REPLACE FUNCTION public.confirm_rider_collection(p_order_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_canonical text;
  v_effective_fee numeric;
  v_ledger_entry jsonb;
BEGIN
  v_canonical := trim(p_order_ref);
  IF v_canonical IS NULL OR v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  -- Concurrency lock
  SELECT * INTO v_order FROM orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  IF v_order.rider_name IS NULL OR v_order.rider_name = '' OR v_order.rider_name = 'Unassigned' THEN
    RETURN jsonb_build_object('success', false, 'error', 'unassigned', 'message', 'Cannot dispatch: No driver assigned');
  END IF;

  v_effective_fee := public.resolve_effective_rider_delivery_fee(
    v_order.delivery_fee,
    v_order.base_delivery_fee,
    v_order.delivery_zone,
    v_order.delivery_address
  );

  -- Idempotency: if already in transit or delivered, return success with current record
  IF lower(COALESCE(v_order.delivery_status, '')) IN ('in transit', 'delivered') THEN
    RETURN jsonb_build_object(
      'success', true,
      'order', row_to_json(v_order),
      'already_collected', true,
      'effective_rider_delivery_fee', v_effective_fee
    );
  END IF;

  -- Atomic update
  UPDATE orders
  SET
    delivery_status = 'In Transit',
    packaging_status = 'packaged',
    pickup_at = COALESCE(pickup_at, now()),
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  -- Update rider_trip_ledger atomically in app_settings
  v_ledger_entry := jsonb_build_object(
    'order_ref', v_canonical,
    'rider_name', v_order.rider_name,
    'rider_user_id', v_order.rider_id,
    'customer_name', v_order.customer_name,
    'address', v_order.delivery_address,
    'delivery_fee', v_effective_fee,
    'base_delivery_fee', GREATEST(COALESCE(v_order.base_delivery_fee, 0), v_effective_fee),
    'customer_delivery_fee', COALESCE(v_order.delivery_fee, 0),
    'delivery_zone', v_order.delivery_zone,
    'status', 'in_transit',
    'pickup_at', v_order.pickup_at,
    'dispatch_date', COALESCE(to_char(v_order.pickup_at, 'YYYY-MM-DD'), to_char(now(), 'YYYY-MM-DD'))
  );

  UPDATE app_settings
  SET
    value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(v_canonical, COALESCE(value->v_canonical, '{}'::jsonb) || v_ledger_entry),
    updated_at = now()
  WHERE key = 'rider_trip_ledger';

  RETURN jsonb_build_object(
    'success', true,
    'order', row_to_json(v_order),
    'effective_rider_delivery_fee', v_effective_fee
  );
END;
$$;

-- 2c. Update mark_order_delivered to persist effective rider delivery fee & metadata
CREATE OR REPLACE FUNCTION public.mark_order_delivered(p_order_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_canonical text;
  v_effective_fee numeric;
  v_ledger_entry jsonb;
BEGIN
  v_canonical := trim(p_order_ref);
  IF v_canonical IS NULL OR v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  -- Concurrency lock
  SELECT * INTO v_order FROM orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  v_effective_fee := public.resolve_effective_rider_delivery_fee(
    v_order.delivery_fee,
    v_order.base_delivery_fee,
    v_order.delivery_zone,
    v_order.delivery_address
  );

  -- Idempotency check: if already delivered, return without duplicate side effects
  IF lower(COALESCE(v_order.delivery_status, '')) = 'delivered' AND lower(COALESCE(v_order.status, '')) = 'delivered' THEN
    RETURN jsonb_build_object(
      'success', true,
      'order', row_to_json(v_order),
      'already_delivered', true,
      'effective_rider_delivery_fee', v_effective_fee
    );
  END IF;

  -- Atomic update
  UPDATE orders
  SET
    delivery_status = 'Delivered',
    status = 'delivered',
    packaging_status = 'packaged',
    delivered_at = COALESCE(delivered_at, now()),
    pickup_at = COALESCE(pickup_at, now()),
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  -- Update rider_trip_ledger atomically
  v_ledger_entry := jsonb_build_object(
    'order_ref', v_canonical,
    'rider_name', COALESCE(v_order.rider_name, 'Rider'),
    'rider_user_id', v_order.rider_id,
    'customer_name', v_order.customer_name,
    'address', v_order.delivery_address,
    'delivery_fee', v_effective_fee,
    'base_delivery_fee', GREATEST(COALESCE(v_order.base_delivery_fee, 0), v_effective_fee),
    'customer_delivery_fee', COALESCE(v_order.delivery_fee, 0),
    'delivery_zone', v_order.delivery_zone,
    'status', 'delivered',
    'delivered_at', v_order.delivered_at,
    'pickup_at', v_order.pickup_at,
    'dispatch_date', COALESCE(to_char(v_order.delivered_at, 'YYYY-MM-DD'), to_char(now(), 'YYYY-MM-DD'))
  );

  UPDATE app_settings
  SET
    value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(v_canonical, COALESCE(value->v_canonical, '{}'::jsonb) || v_ledger_entry),
    updated_at = now()
  WHERE key = 'rider_trip_ledger';

  RETURN jsonb_build_object(
    'success', true,
    'order', row_to_json(v_order),
    'effective_rider_delivery_fee', v_effective_fee
  );
END;
$$;

-- 2d. Update verify_and_complete_delivery to persist effective rider delivery fee & metadata
CREATE OR REPLACE FUNCTION public.verify_and_complete_delivery(
  p_order_ref       text,
  p_pin             text DEFAULT NULL,
  p_verified_by     text DEFAULT NULL,
  p_override_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order         public.orders%ROWTYPE;
  v_canonical     text := trim(COALESCE(p_order_ref, ''));
  v_clean_pin     text := regexp_replace(COALESCE(p_pin, ''), '\D', '', 'g');
  v_override      text := NULLIF(trim(COALESCE(p_override_reason, '')), '');
  v_effective_fee numeric;
  v_ledger_entry  jsonb;
BEGIN
  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE UPPER(TRIM(id)) = UPPER(v_canonical)
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  v_canonical := v_order.id;

  v_effective_fee := public.resolve_effective_rider_delivery_fee(
    v_order.delivery_fee,
    v_order.base_delivery_fee,
    v_order.delivery_zone,
    v_order.delivery_address
  );

  IF lower(COALESCE(v_order.delivery_status, '')) = 'delivered'
     AND lower(COALESCE(v_order.status, '')) = 'delivered' THEN
    RETURN jsonb_build_object(
      'success', true,
      'order', row_to_json(v_order),
      'already_delivered', true,
      'effective_rider_delivery_fee', v_effective_fee
    );
  END IF;

  IF v_order.delivery_pin IS NOT NULL AND trim(v_order.delivery_pin) != '' AND v_override IS NULL THEN
    IF v_clean_pin = '' OR length(v_clean_pin) != 4 OR v_clean_pin != trim(v_order.delivery_pin) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'invalid_pin',
        'message', 'Invalid customer delivery PIN. Ask the customer for their 4-digit PIN before completing delivery.'
      );
    END IF;
  END IF;

  UPDATE public.orders
  SET
    delivery_status = 'Delivered',
    status = 'delivered',
    packaging_status = 'packaged',
    delivered_at = COALESCE(delivered_at, now()),
    pickup_at = COALESCE(pickup_at, now()),
    delivery_pin_verified_at = now(),
    delivery_pin_verified_by = COALESCE(NULLIF(trim(p_verified_by), ''), v_order.rider_name, 'Rider'),
    delivery_pin_override_reason = v_override,
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  v_ledger_entry := jsonb_build_object(
    'order_ref', v_canonical,
    'rider_name', COALESCE(v_order.rider_name, 'Rider'),
    'rider_user_id', v_order.rider_id,
    'customer_name', v_order.customer_name,
    'address', v_order.delivery_address,
    'delivery_fee', v_effective_fee,
    'base_delivery_fee', GREATEST(COALESCE(v_order.base_delivery_fee, 0), v_effective_fee),
    'customer_delivery_fee', COALESCE(v_order.delivery_fee, 0),
    'delivery_zone', v_order.delivery_zone,
    'status', 'delivered',
    'delivered_at', v_order.delivered_at,
    'pickup_at', v_order.pickup_at,
    'dispatch_date', COALESCE(to_char(v_order.delivered_at, 'YYYY-MM-DD'), to_char(now(), 'YYYY-MM-DD'))
  );

  UPDATE public.app_settings
  SET
    value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(v_canonical, COALESCE(value->v_canonical, '{}'::jsonb) || v_ledger_entry),
    updated_at = now()
  WHERE key = 'rider_trip_ledger';

  RETURN jsonb_build_object(
    'success', true,
    'order', row_to_json(v_order),
    'effective_rider_delivery_fee', v_effective_fee
  );
END;
$$;

-- 3. Harden create_storefront_order so base_delivery_fee always falls back to authoritative zone price
CREATE OR REPLACE FUNCTION public.create_storefront_order(p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE 
  v_id text;
  v_session_id text;
  v_status text;
  v_coupon_code text;
  v_coupon_rec record;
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
  v_combined_rule_prod record;
  v_has_combined_rule boolean := false;
BEGIN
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

  -- Resolve pickup vs Lagos delivery zone/area early so per-product free_shipping rules can be checked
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

    -- Ensure base_delivery_fee is never 0/NULL on door-delivery promo orders even if a stale client omits it
    v_base_delivery_fee := COALESCE(
      NULLIF(v_base_delivery_fee, 0),
      NULLIF(v_authoritative_zone_fee, 0),
      v_delivery_fee
    );
  END IF;

  -- ── 1. Product Availability, Pre-Order Window, Capacity & Dispatch Rule Inspection ──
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
              -- Priority 1: Custom reduced delivery fee overrides (area match takes priority over pricing zone match)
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
                -- Priority 2 & 3: Exclude / Include free-delivery rules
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

          -- Pre-Order Validation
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

            -- Atomically reserve pre-order capacity
            UPDATE public.products
            SET preorder_reserved_qty = COALESCE(preorder_reserved_qty, 0) + v_qty
            WHERE id = v_prod_rec.id;
          END IF;

          -- Dispatch-Capacity Surcharge Evaluation
          IF v_prod_rec.dispatch_surcharge_enabled = true AND v_delivery_zone != 'Store Pickup' THEN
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

  -- Check combined_compatible dispatch threshold if configured
  IF v_has_combined_rule AND v_delivery_zone != 'Store Pickup' THEN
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

  -- ── 1c. Enforce Dispatch-Capacity Delivery Fee Surcharge Server-Side ──
  IF v_requires_dedicated_dispatch AND v_delivery_zone != 'Store Pickup' THEN
    IF v_base_delivery_fee > 0 THEN
      v_delivery_fee := ROUND((v_base_delivery_fee * v_max_dispatch_multiplier) + v_total_fixed_surcharge);
    END IF;
  END IF;

  IF (p->>'promo_id') IS NOT NULL AND (p->>'promo_id') != '' THEN
    BEGIN
      v_promo_id := (p->>'promo_id')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_promo_id := NULL;
    END;
  END IF;

  -- Calculate total qualifying Guinea Fowl birds in the cart
  IF v_items IS NOT NULL AND jsonb_typeof(v_items) = 'array' THEN
    v_qualifying_birds := 0;
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
    LOOP
      v_item_name := lower(COALESCE(v_item->>'name', ''));
      v_item_qty := COALESCE((v_item->>'qty')::int, 1);

      IF (
        v_item_name LIKE '%rice%'
        OR v_item_name LIKE '%egg%'
        OR v_item_name LIKE '%chips%'
        OR v_item_name LIKE '%sauce%'
        OR v_item_name LIKE '%coleslaw%'
        OR v_item_name LIKE '%bread%'
        OR v_item_name LIKE '%drink%'
        OR v_item_name LIKE '%water%'
        OR v_item_name LIKE '%juice%'
        OR v_item_name LIKE '%rabbit%'
        OR v_item_name LIKE '%chicken%'
        OR v_item_name LIKE '%kilishi%'
        OR v_item_name LIKE '%bag%'
        OR v_item_name LIKE '%package%'
        OR v_item_name LIKE '%gizzard%'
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

  -- ── 2. Comprehensive Coupon Validation ──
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

    IF v_coupon_rec.expires_at IS NOT NULL AND v_coupon_rec.expires_at < now() THEN
      RAISE EXCEPTION 'Coupon code % has expired.', v_coupon_code;
    END IF;

    IF v_coupon_rec.usage_limit IS NOT NULL AND v_coupon_rec.times_used >= v_coupon_rec.usage_limit THEN
      RAISE EXCEPTION 'Coupon code % has reached its maximum usage limit.', v_coupon_code;
    END IF;

    IF v_coupon_rec.min_order_amount IS NOT NULL AND (p->>'total')::numeric < v_coupon_rec.min_order_amount THEN
      RAISE EXCEPTION 'Order total of ₦% does not meet the minimum requirement of ₦% for coupon %.',
        (p->>'total')::numeric, v_coupon_rec.min_order_amount, v_coupon_code;
    END IF;

    IF v_coupon_rec.type = 'free_delivery' AND v_delivery_zone = 'Store Pickup' THEN
      RAISE EXCEPTION 'Free delivery coupon cannot be used on pickup orders.';
    END IF;

    IF v_coupon_rec.type = 'free_delivery' AND v_qualifying_birds < 3 THEN
      RAISE EXCEPTION 'Free delivery coupon requires ordering at least 3 Guinea Fowls.';
    END IF;

    IF v_coupon_rec.type = 'free_delivery' THEN
      v_coupon_free_delivery := true;
    END IF;

    IF v_coupon_rec.is_restricted = true THEN
      DECLARE
        v_phone_clean text := regexp_replace(COALESCE(v_customer_phone, ''), '\D', '', 'g');
        v_phone_tail text := CASE WHEN length(v_phone_clean) >= 10 THEN right(v_phone_clean, 10) ELSE v_phone_clean END;
        v_email_clean text := lower(trim(COALESCE(v_customer_email, '')));
        v_cust_exists boolean := false;
      BEGIN
        SELECT EXISTS (
          SELECT 1 FROM jsonb_array_elements(COALESCE(v_coupon_rec.allowed_customers, '[]'::jsonb)) AS c
          WHERE (
            v_phone_tail != '' AND length(v_phone_tail) >= 10 AND 
            right(regexp_replace(COALESCE(c->>'phone', ''), '\D', '', 'g'), 10) = v_phone_tail
          ) OR (
            v_email_clean != '' AND 
            lower(trim(COALESCE(c->>'email', ''))) = v_email_clean
          )
        ) INTO v_cust_exists;

        IF NOT v_cust_exists THEN
          RAISE EXCEPTION 'This exclusive coupon (%) is reserved for specific customers.', v_coupon_code;
        END IF;
      END;
    END IF;

    IF v_status != 'pending_payment' THEN
      UPDATE public.coupons
      SET times_used = times_used + 1
      WHERE id = v_coupon_rec.id;
    END IF;
  END IF;

  -- ── 3. Strict Promo Offer Validation ──
  IF v_promo_id IS NOT NULL THEN
    SELECT * INTO v_promo_offer
    FROM public.promo_offers
    WHERE id = v_promo_id AND is_active = true;

    IF FOUND THEN
      IF (v_promo_offer.start_date IS NULL OR v_promo_offer.start_date <= v_today) AND
         (v_promo_offer.end_date IS NULL OR v_promo_offer.end_date >= v_today) THEN

        IF v_promo_offer.daily_total_limit IS NOT NULL THEN
          SELECT COUNT(*) INTO v_claimed_today
          FROM public.promo_redemptions
          WHERE promo_id = v_promo_id AND redemption_date = v_today;

          IF v_claimed_today >= v_promo_offer.daily_total_limit THEN
            RAISE EXCEPTION 'Today''s promo claim limit has been reached.';
          END IF;
        END IF;

        IF v_promo_offer.daily_user_limit IS NOT NULL AND v_customer_phone IS NOT NULL THEN
          SELECT EXISTS (
            SELECT 1 FROM public.promo_redemptions
            WHERE promo_id = v_promo_id
              AND redemption_date = v_today
              AND customer_phone = v_customer_phone
          ) INTO v_has_claimed;

          IF v_has_claimed THEN
            RAISE EXCEPTION 'You have already claimed this promotion today.';
          END IF;
        END IF;

        IF v_promo_offer.reward_type = 'free_delivery' AND v_delivery_zone = 'Store Pickup' THEN
          RAISE EXCEPTION 'Free delivery promo cannot be applied to Store Pickup.';
        END IF;

        IF v_promo_offer.reward_type = 'free_delivery' AND v_qualifying_birds < 3 THEN
          RAISE EXCEPTION 'Free delivery promo requires at least 3 Guinea Fowls.';
        END IF;

        v_promo_claimed := true;
      END IF;
    END IF;
  END IF;

  -- ── 4. Strict Delivery Zone, Address & Free Delivery Guard ──
  IF NOT v_is_pickup THEN
    IF NULLIF(TRIM(v_delivery_zone), '') IS NULL THEN
      RAISE EXCEPTION 'Please select your Lagos delivery zone before placing your order.';
    END IF;

    IF NULLIF(TRIM(COALESCE(p->>'delivery_address', '')), '') IS NULL THEN
      RAISE EXCEPTION 'Please enter your delivery street address before placing your order.';
    END IF;

    -- Check live delivery_promo setting in app_settings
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

    IF NOT v_requires_dedicated_dispatch
       AND v_product_promo_delivery_fee IS NOT NULL
       AND v_product_promo_delivery_fee > 0 THEN
      v_required_delivery_fee := v_product_promo_delivery_fee;
    ELSE
      v_required_delivery_fee := v_authoritative_zone_fee;
    END IF;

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

  INSERT INTO public.orders (
    customer_name, customer_email, customer_phone,
    delivery_address, delivery_zone, store_id,
    payment_method, total, delivery_fee,
    coupon_code, coupon_discount, status, notes,
    paystack_ref, created_at, channel, user_id,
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
    (p->>'total')::numeric,
    v_delivery_fee,
    v_coupon_code,
    COALESCE((p->>'coupon_discount')::numeric, 0),
    v_status,
    NULLIF(p->>'notes', ''),
    NULLIF(p->>'paystack_ref', ''),
    now(),
    'storefront',
    auth.uid(),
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

  -- Persist authoritative order_items rows for every item in the order
  IF COALESCE((p->>'insert_items_atomically')::boolean, false) = true
     AND v_items IS NOT NULL
     AND jsonb_typeof(v_items) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
    LOOP
      DECLARE
        v_item_prod_id bigint := NULL;
        v_item_prod_name text := NULL;
        v_item_prod_price numeric := 0;
        v_item_is_preorder boolean := false;
        v_item_release_date date := NULL;
      BEGIN
        IF (v_item->>'id') IS NOT NULL
           AND (v_item->>'id') ~ '^[0-9]+$'
           AND COALESCE(v_item->>'is_promo_reward', 'false') != 'true' THEN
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
          COALESCE((v_item->>'price')::numeric, v_item_prod_price, 0),
          COALESCE((v_item->>'is_preorder')::boolean, v_item_is_preorder, false),
          COALESCE(NULLIF(v_item->>'preorder_release_date', '')::date, v_item_release_date)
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

  -- If session_id provided, link and advance stage
  IF v_session_id IS NOT NULL THEN
    UPDATE public.cart_sessions
    SET order_id     = v_id,
        stage        = CASE WHEN v_status = 'pending_payment' THEN 'payment_pending' ELSE 'converted' END,
        converted_at = CASE WHEN v_status = 'pending_payment' THEN NULL ELSE now() END,
        last_active_at = now()
    WHERE session_id = v_session_id;
  END IF;

  RETURN v_id;
END;
$function$;

-- 4. Sync Product 73 (BUKA RICE & 1 GUINEAFOWL COMBO) excluded areas with Product 72 (BUKA RICE)
UPDATE public.products AS p73
SET free_shipping = true,
    free_shipping_areas = p72.free_shipping_areas
FROM public.products AS p72
WHERE p73.id = 73
  AND p72.id = 72;

UPDATE public.app_settings
SET value = to_jsonb((COALESCE(NULLIF(value #>> '{}', ''), '1')::int + 1)::text),
    updated_at = now()
WHERE key = 'storefront_cache_version';

-- 5. Idempotent backfill of historical app_settings.rider_trip_ledger entries
DO $$
DECLARE
  v_ledger jsonb;
  v_updated_ledger jsonb;
BEGIN
  SELECT value INTO v_ledger
  FROM public.app_settings
  WHERE key = 'rider_trip_ledger'
  FOR UPDATE;

  IF v_ledger IS NOT NULL AND jsonb_typeof(v_ledger) = 'object' THEN
    WITH resolved AS (
      SELECT
        t.k,
        t.v,
        o.id AS matched_order_id,
        o.delivery_fee AS order_delivery_fee,
        o.base_delivery_fee AS order_base_delivery_fee,
        o.delivery_zone AS order_delivery_zone,
        public.resolve_effective_rider_delivery_fee(
          o.delivery_fee,
          o.base_delivery_fee,
          o.delivery_zone,
          o.delivery_address
        ) AS expected_fee
      FROM jsonb_each(v_ledger) AS t(k, v)
      LEFT JOIN public.orders o
        ON UPPER(btrim(o.id)) = UPPER(btrim(COALESCE(NULLIF(btrim(t.v->>'order_ref'), ''), t.k)))
       AND o.deleted_at IS NULL
    )
    SELECT COALESCE(
      jsonb_object_agg(
        r.k,
        CASE
          WHEN r.matched_order_id IS NOT NULL AND COALESCE(r.expected_fee, 0) > 0 THEN
            r.v || jsonb_build_object(
              'delivery_fee', r.expected_fee,
              'base_delivery_fee', GREATEST(COALESCE(r.order_base_delivery_fee, 0), r.expected_fee),
              'customer_delivery_fee', COALESCE(r.order_delivery_fee, 0),
              'delivery_zone', r.order_delivery_zone
            )
          ELSE r.v
        END
      ),
      '{}'::jsonb
    )
    INTO v_updated_ledger
    FROM resolved r;

    UPDATE public.app_settings
    SET value = v_updated_ledger,
        updated_at = now()
    WHERE key = 'rider_trip_ledger';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
