-- Redesign V2 Phases 4 & 5: Server-Authoritative Checkout Quote, Idempotent Order Creation,
-- Webhook Deduplication & Scoped Order Tracking RPCs

-- ── 1. SERVER-AUTHORITATIVE QUOTE RPC ──────────────────────────
CREATE OR REPLACE FUNCTION public.quote_checkout(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_items                      jsonb := COALESCE(p->'items', '[]'::jsonb);
  v_delivery_zone              text := trim(COALESCE(p->>'delivery_zone', ''));
  v_delivery_area              text := lower(trim(COALESCE(p->>'delivery_area', '')));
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

  v_base_delivery_fee          numeric := 0;
  v_delivery_fee               numeric := 0;
  v_discount_amount            numeric := 0;
  v_vat_amount                 numeric := 0;
  v_total                      numeric := 0;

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
  v_today_lagos                date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date;
  v_now_time_lagos             time := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::time;
  v_zone_rec                   public.delivery_zones%ROWTYPE;
  v_coupon_rec                 public.coupons%ROWTYPE;
  v_delivery_promo             jsonb;
  v_promo_area_fee             numeric;
  v_variant_label              text;
  v_group_id                   text;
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

  -- Inspect each cart line against authoritative catalog rows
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

    BEGIN
      v_prod_id := COALESCE(NULLIF(v_item->>'product_id', ''), NULLIF(v_item->>'id', ''))::bigint;
    EXCEPTION WHEN OTHERS THEN
      v_errors := v_errors || jsonb_build_array('Invalid product identifier: ' || COALESCE(v_item->>'name', 'Item'));
      CONTINUE;
    END;

    v_qty := GREATEST(1, COALESCE((v_item->>'qty')::int, 1));

    SELECT * INTO v_prod_rec
    FROM public.products
    WHERE id = v_prod_id;

    IF NOT FOUND OR v_prod_rec.deleted_at IS NOT NULL THEN
      v_errors := v_errors || jsonb_build_array('Product "' || COALESCE(v_item->>'name', 'Item') || '" is no longer available.');
      CONTINUE;
    END IF;

    IF v_prod_rec.is_active = false THEN
      v_errors := v_errors || jsonb_build_array('Product "' || v_prod_rec.name || '" is currently out of stock.');
      CONTINUE;
    END IF;

    -- Fetch parent group & variant label if mapped
    SELECT cgi.group_id, cgi.variant_label
    INTO v_group_id, v_variant_label
    FROM public.catalog_group_items cgi
    WHERE cgi.product_id = v_prod_rec.id
    LIMIT 1;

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

    -- Same-day cutoff notice (Africa/Lagos)
    IF v_prod_rec.same_day_cutoff IS NOT NULL AND v_now_time_lagos >= v_prod_rec.same_day_cutoff THEN
      v_warnings := v_warnings || jsonb_build_array(
        v_prod_rec.name || ' passed its same-day cutoff (' || to_char(v_prod_rec.same_day_cutoff, 'HH12:MI AM') || '); ships next operating day.'
      );
    END IF;

    -- Dispatch surcharge inspection
    IF v_prod_rec.dispatch_surcharge_enabled = true AND v_delivery_zone != 'Store Pickup' THEN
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
            'product_id', v_prod_rec.id,
            'name', v_prod_rec.name,
            'qty', v_qty
          );
        END IF;
      END IF;
    END IF;

    -- Guinea fowl bird count (excluding rice/foods/drinks/sides/rabbit/chicken)
    DECLARE
      v_lname text := lower(v_prod_rec.name);
      v_lcat  text := lower(COALESCE(v_prod_rec.category_id, ''));
      v_birds int := 0;
    BEGIN
      IF NOT (
        v_lname LIKE '%rice%' OR v_lname LIKE '%egg%' OR v_lname LIKE '%bowl%'
        OR v_lname LIKE '%drink%' OR v_lname LIKE '%palmwine%' OR v_lname LIKE '%palm wine%' OR v_lname LIKE '%zobo%'
        OR v_lname LIKE '%bag%' OR v_lname LIKE '%kilishi%' OR v_lname LIKE '%rabbit%'
        OR (v_lname LIKE '%chicken%' AND v_lname NOT LIKE '%guinea%' AND v_lname NOT LIKE '%fowl%')
        OR v_lcat IN ('drinks', 'sides', 'chicken', 'foods')
      ) THEN
        IF v_lname LIKE '%buy 10%' OR v_lname LIKE '%11 bird%' THEN v_birds := 11;
        ELSIF v_lname LIKE '%party pack%' OR v_lname LIKE '%10 bird%' THEN v_birds := 10;
        ELSIF v_lname LIKE '%stock up%' OR v_lname LIKE '%5 bird%' THEN v_birds := 5;
        ELSIF v_lname LIKE '%hangout%' OR v_lname LIKE '%trio%' OR v_lname LIKE '%3 bird%' THEN v_birds := 3;
        ELSIF v_lname LIKE '%double%' OR v_lname LIKE '%2 bird%' OR v_lname LIKE '%duo%' THEN v_birds := 2;
        ELSIF v_lname LIKE '%guinea%' OR v_lname LIKE '%fowl%' OR v_lname LIKE '%king size%' THEN v_birds := 1;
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
      'variant_label', COALESCE(v_variant_label, NULLIF(v_item->>'variant_label', '')),
      'group_id', COALESCE(v_group_id, NULLIF(v_item->>'group_id', '')),
      'qty', v_qty,
      'unit_price', v_prod_rec.price,
      'line_total', v_line_total,
      'is_preorder', v_prod_rec.preorder_enabled,
      'preorder_release_date', v_prod_rec.preorder_release_date,
      'is_mock', v_prod_rec.is_mock
    );
  END LOOP;

  -- Combined dispatch threshold check
  IF v_has_combined_rule AND v_delivery_zone != 'Store Pickup' THEN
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

  -- Authoritative delivery zone fee resolution
  IF lower(v_delivery_zone) = 'store pickup' OR v_delivery_zone = '' THEN
    v_base_delivery_fee := 0;
  ELSE
    SELECT * INTO v_zone_rec
    FROM public.delivery_zones
    WHERE is_active = true
      AND (lower(name) = lower(v_delivery_zone) OR lower(slug) = lower(v_delivery_zone))
    LIMIT 1;

    IF FOUND THEN
      v_base_delivery_fee := v_zone_rec.price;
    ELSE
      v_base_delivery_fee := GREATEST(0, COALESCE((p->>'base_delivery_fee')::numeric, (p->>'delivery_fee')::numeric, 0));
    END IF;
  END IF;

  -- Delivery promo overlay check (>= 3 birds)
  v_delivery_fee := v_base_delivery_fee;
  IF v_base_delivery_fee > 0 AND v_delivery_zone != 'Store Pickup' AND NOT v_requires_dedicated_dispatch THEN
    SELECT value INTO v_delivery_promo FROM public.app_settings WHERE key = 'delivery_promo' LIMIT 1;
    IF v_delivery_promo IS NOT NULL AND COALESCE((v_delivery_promo->>'enabled')::boolean, false) = true AND v_qualifying_birds >= 3 THEN
      IF v_delivery_area != '' AND (v_delivery_promo->'area_fees') ? v_delivery_area THEN
        v_promo_area_fee := ((v_delivery_promo->'area_fees')->>v_delivery_area)::numeric;
        v_delivery_fee := LEAST(v_base_delivery_fee, GREATEST(0, v_promo_area_fee));
      END IF;
    END IF;
  END IF;

  -- Dedicated dispatch multiplier
  IF v_requires_dedicated_dispatch AND v_delivery_zone != 'Store Pickup' AND v_base_delivery_fee > 0 THEN
    v_delivery_fee := ROUND((v_base_delivery_fee * v_max_dispatch_multiplier) + v_total_fixed_surcharge);
  END IF;

  -- Coupon validation & discount computation
  IF v_coupon_code IS NOT NULL THEN
    SELECT * INTO v_coupon_rec
    FROM public.coupons
    WHERE UPPER(TRIM(code)) = v_coupon_code;

    IF NOT FOUND OR v_coupon_rec.is_active != true THEN
      v_errors := v_errors || jsonb_build_array('Coupon code ' || v_coupon_code || ' is invalid or inactive.');
    ELSIF v_coupon_rec.expires_at IS NOT NULL AND v_coupon_rec.expires_at < v_now THEN
      v_errors := v_errors || jsonb_build_array('Coupon code ' || v_coupon_code || ' has expired.');
    ELSIF v_coupon_rec.max_uses IS NOT NULL AND v_coupon_rec.uses >= v_coupon_rec.max_uses THEN
      v_errors := v_errors || jsonb_build_array('Coupon code ' || v_coupon_code || ' has reached its usage limit.');
    ELSIF v_coupon_rec.min_order_amount IS NOT NULL AND v_subtotal < v_coupon_rec.min_order_amount THEN
      v_errors := v_errors || jsonb_build_array('Order subtotal does not meet the minimum ₦' || v_coupon_rec.min_order_amount || ' for coupon ' || v_coupon_code || '.');
    ELSIF v_coupon_rec.type = 'free_delivery' AND v_delivery_zone = 'Store Pickup' THEN
      v_errors := v_errors || jsonb_build_array('Free delivery coupon cannot be used on Store Pickup.');
    ELSIF v_coupon_rec.type = 'free_delivery' AND v_qualifying_birds < 3 THEN
      v_errors := v_errors || jsonb_build_array('Free delivery coupon requires ordering at least 3 Guinea Fowls.');
    ELSE
      IF v_coupon_rec.type = 'percent' THEN
        v_discount_amount := ROUND((v_subtotal * v_coupon_rec.value) / 100.0);
      ELSIF v_coupon_rec.type = 'fixed' THEN
        v_discount_amount := LEAST(v_subtotal, GREATEST(0, v_coupon_rec.value));
      ELSIF v_coupon_rec.type = 'free_delivery' THEN
        v_discount_amount := v_delivery_fee;
      END IF;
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
$$;

GRANT EXECUTE ON FUNCTION public.quote_checkout(jsonb) TO anon, authenticated, service_role;


-- ── 2. IDEMPOTENT SERVER-PRICED ORDER CREATION RPC ─────────────
CREATE OR REPLACE FUNCTION public.create_storefront_order(p jsonb)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id                       text;
  v_idempotency_key          text := NULLIF(trim(COALESCE(p->>'idempotency_key', '')), '');
  v_session_id               text := NULLIF(p->>'session_id', '');
  v_status                   text := COALESCE(NULLIF(p->>'status', ''), 'pending');
  v_payment_method           text := COALESCE(NULLIF(p->>'payment_method', ''), 'paystack');
  v_payment_status           text;
  v_fulfillment_status       text;
  v_coupon_code              text := NULLIF(UPPER(TRIM(COALESCE(p->>'coupon_code', ''))), '');
  v_customer_phone           text := NULLIF(p->>'customer_phone', '');
  v_customer_email           text := NULLIF(p->>'customer_email', '');
  v_customer_name            text := NULLIF(p->>'customer_name', '');
  v_delivery_zone            text := COALESCE(p->>'delivery_zone', '');
  v_scheduled_delivery_date  date := NULLIF(p->>'scheduled_delivery_date', '')::date;
  v_delivery_status          text := NULLIF(p->>'delivery_status', '');
  v_quote                    jsonb;
  v_li                       jsonb;
  v_total                    numeric;
  v_delivery_fee             numeric;
  v_base_delivery_fee        numeric;
  v_discount_amount          numeric;
  v_is_preorder              boolean;
  v_release_date             date;
  v_scheduling_mode          text;
  v_preorder_status          text := NULL;
  v_scheduling_history       jsonb := '[]'::jsonb;
  v_today_lagos              date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date;
  v_now                      timestamptz := now();
  v_insert_items             boolean := COALESCE((p->>'insert_items_atomically')::boolean, false);
BEGIN
  -- 1. Idempotency check
  IF v_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_id
    FROM public.orders
    WHERE idempotency_key = v_idempotency_key
      AND deleted_at IS NULL
    LIMIT 1;

    IF FOUND THEN
      RETURN v_id;
    END IF;
  END IF;

  -- 2. Authoritative quote calculation
  v_quote := public.quote_checkout(p);
  IF COALESCE((v_quote->>'valid')::boolean, false) = false THEN
    RAISE EXCEPTION '%', COALESCE((v_quote->'errors')->>0, 'Order validation failed.');
  END IF;

  v_total             := (v_quote->>'total')::numeric;
  v_delivery_fee      := (v_quote->>'delivery_fee')::numeric;
  v_base_delivery_fee := (v_quote->>'base_delivery_fee')::numeric;
  v_discount_amount   := COALESCE((v_quote->>'discount_amount')::numeric, 0);
  v_is_preorder       := COALESCE((v_quote->>'has_preorder')::boolean, false);
  v_release_date      := NULLIF(v_quote->>'preorder_release_date', '')::date;
  v_scheduling_mode   := NULLIF(v_quote->>'preorder_scheduling_mode', '');

  -- Pre-order scheduling date validation & capacity lock
  IF v_is_preorder THEN
    IF v_scheduling_mode = 'schedule_at_checkout' AND v_scheduled_delivery_date IS NULL THEN
      RAISE EXCEPTION 'Please select a delivery date on or after the pre-order release date (%).', v_release_date;
    END IF;
    IF v_scheduled_delivery_date IS NOT NULL AND v_release_date IS NOT NULL AND v_scheduled_delivery_date < v_release_date THEN
      RAISE EXCEPTION 'Selected delivery date (%) cannot be earlier than the product release date (%).',
        v_scheduled_delivery_date, v_release_date;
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
          'note', 'Selected during checkout'
        )
      );
    ELSIF v_release_date IS NOT NULL AND v_today_lagos >= v_release_date THEN
      v_preorder_status := 'awaiting_customer_date';
    ELSE
      v_preorder_status := 'awaiting_release';
    END IF;
  END IF;

  v_payment_status := CASE
    WHEN v_status IN ('processing', 'shipped', 'delivered') THEN 'paid'
    ELSE 'pending'
  END;

  v_fulfillment_status := CASE
    WHEN v_status = 'pending_payment' THEN 'awaiting_payment'
    WHEN v_status = 'processing' THEN 'payment_confirmed'
    ELSE 'pending'
  END;

  -- Increment coupon use count if immediately active
  IF v_coupon_code IS NOT NULL AND v_status != 'pending_payment' THEN
    UPDATE public.coupons
    SET uses = uses + 1
    WHERE UPPER(TRIM(code)) = v_coupon_code;
  END IF;

  -- Atomically reserve preorder capacity on products
  FOR v_li IN SELECT * FROM jsonb_array_elements(v_quote->'line_items')
  LOOP
    IF COALESCE((v_li->>'is_preorder')::boolean, false) = true AND (v_li->>'product_id') IS NOT NULL THEN
      UPDATE public.products
      SET preorder_reserved_qty = COALESCE(preorder_reserved_qty, 0) + GREATEST(1, COALESCE((v_li->>'qty')::int, 1))
      WHERE id = (v_li->>'product_id')::bigint;
    END IF;
  END LOOP;

  -- Insert order
  INSERT INTO public.orders (
    customer_name, customer_email, customer_phone,
    delivery_address, delivery_zone, store_id,
    payment_method, total, delivery_fee, base_delivery_fee,
    coupon_code, coupon_discount, status, payment_status, fulfillment_status,
    notes, paystack_ref, created_at, channel, user_id,
    traffic_source, utm_source, utm_medium, utm_campaign, ad_click_id,
    scheduled_delivery_date, delivery_status,
    is_preorder, preorder_status, preorder_release_date, preorder_scheduling_mode,
    scheduling_history, requires_dedicated_dispatch, dispatch_surcharge_snapshot,
    idempotency_key, version
  ) VALUES (
    v_customer_name,
    v_customer_email,
    v_customer_phone,
    COALESCE(p->>'delivery_address', 'Store Pickup'),
    NULLIF(v_delivery_zone, ''),
    CASE WHEN NULLIF(p->>'store_id', '') IS NOT NULL THEN (p->>'store_id')::bigint ELSE NULL END,
    v_payment_method,
    v_total,
    v_delivery_fee,
    v_base_delivery_fee,
    v_coupon_code,
    v_discount_amount,
    v_status,
    v_payment_status,
    v_fulfillment_status,
    NULLIF(p->>'notes', ''),
    NULLIF(p->>'paystack_ref', ''),
    v_now,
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
    v_release_date,
    v_scheduling_mode,
    v_scheduling_history,
    COALESCE((v_quote->>'requires_dedicated_dispatch')::boolean, false),
    v_quote->'dispatch_surcharge_snapshot',
    v_idempotency_key,
    1
  )
  RETURNING id INTO v_id;

  -- Record atomic order_items snapshots when requested (all Redesign V2 callers)
  IF v_insert_items THEN
    FOR v_li IN SELECT * FROM jsonb_array_elements(v_quote->'line_items')
    LOOP
      INSERT INTO public.order_items (
        order_id, product_id, sku, name, variant_label, group_id,
        qty, price, is_preorder, preorder_release_date
      ) VALUES (
        v_id,
        CASE WHEN (v_li->>'product_id') IS NOT NULL THEN (v_li->>'product_id')::bigint ELSE NULL END,
        v_li->>'sku',
        v_li->>'name',
        v_li->>'variant_label',
        v_li->>'group_id',
        GREATEST(1, COALESCE((v_li->>'qty')::int, 1)),
        COALESCE((v_li->>'unit_price')::numeric, 0),
        COALESCE((v_li->>'is_preorder')::boolean, false),
        NULLIF(v_li->>'preorder_release_date', '')::date
      );
    END LOOP;
  END IF;

  -- Record initial status history
  INSERT INTO public.order_status_history (order_id, from_status, to_status, actor_id, actor_role, note)
  VALUES (v_id, NULL, v_status, auth.uid(), 'customer', 'Order initialized');

  -- Advance abandoned-cart tracker session if present
  IF v_session_id IS NOT NULL THEN
    UPDATE public.cart_sessions
    SET order_id = v_id,
        stage = CASE WHEN v_status = 'pending_payment' THEN 'payment_pending' ELSE 'converted' END,
        converted_at = CASE WHEN v_status = 'pending_payment' THEN NULL ELSE v_now END,
        last_active_at = v_now
    WHERE session_id = v_session_id;
  END IF;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_storefront_order(jsonb) TO anon, authenticated, service_role;


-- ── 3. IDEMPOTENT PAYSTACK WEBHOOK CONFIRMATION RPC ─────────────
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
SET search_path = public
AS $$
DECLARE
  v_order       public.orders%ROWTYPE;
  v_event_id    uuid;
  v_expected_kobo bigint;
BEGIN
  -- Deduplicate webhook delivery
  INSERT INTO public.payment_webhook_events (provider, event_key, reference, event_type, payload)
  VALUES ('paystack', p_event_key, p_reference, COALESCE(p_raw_event->>'event', 'charge.success'), COALESCE(p_raw_event, '{}'::jsonb))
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
  IF p_amount_kobo < v_expected_kobo THEN
    INSERT INTO public.payment_attempts (order_id, reference, amount_kobo, status, channel, raw_response)
    VALUES (v_order.id, p_reference, p_amount_kobo, 'amount_mismatch', p_channel, p_raw_event)
    ON CONFLICT (reference) DO UPDATE SET status = 'amount_mismatch', raw_response = EXCLUDED.raw_response, updated_at = now();

    RETURN jsonb_build_object('success', false, 'error', 'amount_mismatch', 'expected_kobo', v_expected_kobo, 'received_kobo', p_amount_kobo);
  END IF;

  INSERT INTO public.payment_attempts (order_id, reference, amount_kobo, status, channel, raw_response)
  VALUES (v_order.id, p_reference, p_amount_kobo, 'success', p_channel, p_raw_event)
  ON CONFLICT (reference) DO UPDATE SET status = 'success', channel = EXCLUDED.channel, raw_response = EXCLUDED.raw_response, updated_at = now();

  IF v_order.status = 'pending_payment' OR v_order.payment_status != 'paid' THEN
    UPDATE public.orders
    SET
      status = CASE WHEN status IN ('pending_payment', 'pending') THEN 'processing' ELSE status END,
      payment_status = 'paid',
      fulfillment_status = CASE WHEN fulfillment_status IN ('awaiting_payment', 'pending') THEN 'payment_confirmed' ELSE fulfillment_status END,
      paid_at = COALESCE(paid_at, now()),
      paystack_ref = COALESCE(paystack_ref, p_reference),
      payment_channel = COALESCE(p_channel, payment_channel),
      version = COALESCE(version, 1) + 1,
      updated_at = now()
    WHERE id = v_order.id
    RETURNING * INTO v_order;

    INSERT INTO public.order_status_history (order_id, from_status, to_status, actor_role, note)
    VALUES (v_order.id, 'pending_payment', v_order.status, 'webhook', 'Paystack charge confirmed: ' || p_reference);

    IF v_order.coupon_code IS NOT NULL THEN
      UPDATE public.coupons SET uses = uses + 1 WHERE UPPER(TRIM(code)) = UPPER(TRIM(v_order.coupon_code));
    END IF;

    UPDATE public.promo_redemptions SET status = 'completed' WHERE order_id = v_order.id AND status = 'reserved';
    UPDATE public.cart_sessions SET stage = 'converted', converted_at = COALESCE(converted_at, now()) WHERE order_id = v_order.id;

    INSERT INTO public.domain_event_outbox (event_type, entity_type, entity_id, entity_version, scope, payload)
    VALUES (
      'payment_confirmed',
      'order',
      v_order.id,
      v_order.version,
      'customer:order:' || v_order.id,
      jsonb_build_object('order_id', v_order.id, 'status', v_order.status, 'payment_status', v_order.payment_status)
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'already_processed', false, 'order_id', v_order.id, 'status', v_order.status, 'paid', true);
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_payment_webhook(text, text, bigint, text, text, jsonb) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.confirm_payment_webhook(text, text, bigint, text, text, jsonb) TO service_role;


-- ── 4. SCOPED CUSTOMER / GUEST ORDER TRACKING RPC ──────────────
CREATE OR REPLACE FUNCTION public.get_order_tracking(
  p_order_id       text,
  p_phone_or_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order         public.orders%ROWTYPE;
  v_items         jsonb;
  v_history       jsonb;
  v_contact_clean text := lower(trim(COALESCE(p_phone_or_email, '')));
  v_contact_phone text := right(regexp_replace(COALESCE(p_phone_or_email, ''), '\D', '', 'g'), 10);
  v_order_phone   text;
  v_authorized    boolean := false;
  v_today_lagos   date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date;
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
    'sku', oi.sku,
    'name', oi.name,
    'variant_label', oi.variant_label,
    'qty', oi.qty,
    'price', oi.price,
    'line_total', COALESCE(oi.line_total, oi.qty * oi.price),
    'is_preorder', oi.is_preorder,
    'preorder_release_date', oi.preorder_release_date
  ) ORDER BY oi.id), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'to_status', h.to_status,
    'note', h.note,
    'created_at', h.created_at
  ) ORDER BY h.created_at ASC), '[]'::jsonb)
  INTO v_history
  FROM public.order_status_history h
  WHERE h.order_id = v_order.id;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'customer_name', v_order.customer_name,
    'delivery_address', v_order.delivery_address,
    'delivery_zone', v_order.delivery_zone,
    'total', v_order.total,
    'delivery_fee', v_order.delivery_fee,
    'coupon_discount', v_order.coupon_discount,
    'status', v_order.status,
    'payment_status', v_order.payment_status,
    'fulfillment_status', v_order.fulfillment_status,
    'delivery_status', v_order.delivery_status,
    'packaging_status', v_order.packaging_status,
    'payment_method', v_order.payment_method,
    'paid', (v_order.paid_at IS NOT NULL OR v_order.payment_status = 'paid'),
    'paid_at', v_order.paid_at,
    'created_at', v_order.created_at,
    'is_preorder', v_order.is_preorder,
    'preorder_status', v_order.preorder_status,
    'preorder_release_date', v_order.preorder_release_date,
    'preorder_scheduling_mode', v_order.preorder_scheduling_mode,
    'scheduled_delivery_date', v_order.scheduled_delivery_date,
    'can_schedule_now', CASE
      WHEN v_order.status IN ('cancelled', 'delivered') THEN false
      WHEN v_order.preorder_scheduling_mode = 'schedule_at_checkout' THEN true
      WHEN v_order.preorder_release_date IS NULL THEN true
      WHEN v_today_lagos >= v_order.preorder_release_date THEN true
      ELSE false
    END,
    'order_items', v_items,
    'status_history', v_history
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_order_tracking(text, text) TO anon, authenticated, service_role;

