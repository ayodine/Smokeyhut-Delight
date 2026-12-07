-- Migration: 20261120000001_delivery_pin_banners_and_foods_cutoff.sql
-- Adds:
-- 1. Auto-generated 4-digit customer delivery PIN on orders + verify_and_complete_delivery RPC + get_order_tracking PIN exposure
-- 2. public.homepage_banners table + get_storefront_home_feed() banners field
-- 3. 3:00 PM (15:00 Africa/Lagos) default daily cutoff for 'foods' category products

-- ── 1. CUSTOMER DELIVERY CONFIRMATION PIN ───────────────────────────────────
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_pin text,
  ADD COLUMN IF NOT EXISTS delivery_pin_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivery_pin_verified_by text,
  ADD COLUMN IF NOT EXISTS delivery_pin_override_reason text;

CREATE OR REPLACE FUNCTION public.assign_order_delivery_pin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (NEW.delivery_pin IS NULL OR trim(NEW.delivery_pin) = '')
     AND COALESCE(lower(NEW.delivery_zone), '') NOT LIKE '%pickup%' THEN
    NEW.delivery_pin := lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_order_delivery_pin ON public.orders;
CREATE TRIGGER trg_assign_order_delivery_pin
  BEFORE INSERT ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_order_delivery_pin();

-- Backfill open undelivered delivery orders that do not have a PIN yet
UPDATE public.orders
SET delivery_pin = lpad((floor(random() * 9000) + 1000)::int::text, 4, '0')
WHERE delivery_pin IS NULL
  AND deleted_at IS NULL
  AND COALESCE(lower(status), '') NOT IN ('delivered', 'cancelled')
  AND COALESCE(lower(delivery_zone), '') NOT LIKE '%pickup%';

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
  v_order        public.orders%ROWTYPE;
  v_canonical    text := trim(COALESCE(p_order_ref, ''));
  v_clean_pin    text := regexp_replace(COALESCE(p_pin, ''), '\D', '', 'g');
  v_override     text := NULLIF(trim(COALESCE(p_override_reason, '')), '');
  v_ledger_entry jsonb;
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

  IF lower(COALESCE(v_order.delivery_status, '')) = 'delivered'
     AND lower(COALESCE(v_order.status, '')) = 'delivered' THEN
    RETURN jsonb_build_object('success', true, 'order', row_to_json(v_order), 'already_delivered', true);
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
    fulfillment_status = 'delivered',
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
    'delivery_fee', COALESCE(v_order.delivery_fee, 0),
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

  RETURN jsonb_build_object('success', true, 'order', row_to_json(v_order));
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_and_complete_delivery(text, text, text, text) TO anon, authenticated, service_role;

-- Expose delivery_pin in get_order_tracking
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
    'delivery_pin', v_order.delivery_pin,
    'delivery_pin_verified_at', v_order.delivery_pin_verified_at,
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

-- ── 2. HOMEPAGE BANNERS PLACEHOLDER TABLE & STOREFRONT FEED ──────────────────
CREATE TABLE IF NOT EXISTS public.homepage_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT '',
  image_url text NOT NULL,
  link_to text NOT NULL DEFAULT '/menu',
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.homepage_banners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active homepage banners" ON public.homepage_banners;
CREATE POLICY "Public read active homepage banners"
  ON public.homepage_banners FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Staff manage homepage banners" ON public.homepage_banners;
CREATE POLICY "Staff manage homepage banners"
  ON public.homepage_banners FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.get_storefront_home_feed()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_categories         jsonb;
  v_promo_offers       jsonb;
  v_banners            jsonb;
  v_preorder_spotlight jsonb;
  v_catalog_cards      jsonb;
  v_popular_items      jsonb;
  v_foods_spotlight    jsonb;
  v_combos_spotlight   jsonb;
  v_grill_specials     jsonb;
  v_today_lagos        date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  -- 1. Canonical categories
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'label', c.label,
      'sort_order', c.sort_order,
      'description', c.description
    ) ORDER BY c.sort_order, c.label
  ), '[]'::jsonb)
  INTO v_categories
  FROM public.categories c
  WHERE COALESCE(c.is_active, true) = true
    AND c.id IN ('guineafowl', 'foods', 'combo', 'chicken', 'drinks', 'sides');

  -- 2. Active promo offers
  SELECT COALESCE(jsonb_agg(row_to_json(po) ORDER BY po.priority DESC), '[]'::jsonb)
  INTO v_promo_offers
  FROM public.promo_offers po
  WHERE po.is_active = true
    AND (po.start_date IS NULL OR po.start_date <= v_today_lagos)
    AND (po.end_date IS NULL OR po.end_date >= v_today_lagos);

  -- 2b. Active homepage banners
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', b.id,
      'title', b.title,
      'image_url', b.image_url,
      'link_to', COALESCE(NULLIF(b.link_to, ''), '/menu'),
      'sort_order', b.sort_order
    ) ORDER BY b.sort_order ASC, b.created_at DESC
  ), '[]'::jsonb)
  INTO v_banners
  FROM public.homepage_banners b
  WHERE b.is_active = true;

  -- 3. Active Pre-order spotlights
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'short_desc', p.short_desc,
      'description', p.description,
      'price', p.price,
      'compare_price', p.compare_price,
      'category_id', p.category_id,
      'image', p.image,
      'badge', p.badge,
      'collection_tags', p.collection_tags,
      'preorder_enabled', p.preorder_enabled,
      'preorder_status', p.preorder_status,
      'preorder_release_date', p.preorder_release_date,
      'preorder_scheduling_mode', p.preorder_scheduling_mode,
      'preorder_max_capacity', p.preorder_max_capacity,
      'preorder_reserved_qty', p.preorder_reserved_qty,
      'preorder_message', p.preorder_message,
      'homepage_promo_enabled', p.homepage_promo_enabled,
      'homepage_promo_headline', p.homepage_promo_headline,
      'homepage_promo_description', p.homepage_promo_description,
      'homepage_promo_cta_label', p.homepage_promo_cta_label
    ) ORDER BY p.homepage_promo_priority DESC, p.id ASC
  ), '[]'::jsonb)
  INTO v_preorder_spotlight
  FROM public.products p
  WHERE p.deleted_at IS NULL
    AND p.is_active = true
    AND p.preorder_enabled = true
    AND p.preorder_status NOT IN ('closed', 'completed');

  -- 4. Grouped parent cards + standalone active items (no cost_price leaked)
  WITH grouped AS (
    SELECT
      g.id AS card_id,
      g.id AS group_id,
      true AS is_group,
      g.name,
      g.category_id,
      g.description,
      g.short_desc,
      g.image,
      g.badge,
      g.collection_tags,
      g.is_mock,
      g.sort_order,
      MIN(p.price) AS min_price,
      MAX(p.price) AS max_price,
      JSONB_AGG(
        jsonb_build_object(
          'id', p.id,
          'sku', COALESCE(p.sku, 'SKU-' || p.id),
          'name', p.name,
          'variant_label', cgi.variant_label,
          'price', p.price,
          'compare_price', p.compare_price,
          'image', p.image,
          'stock', p.stock,
          'is_active', p.is_active,
          'same_day_cutoff', p.same_day_cutoff,
          'preorder_enabled', p.preorder_enabled,
          'preorder_release_date', p.preorder_release_date,
          'preorder_scheduling_mode', p.preorder_scheduling_mode,
          'preorder_status', p.preorder_status,
          'dispatch_surcharge_enabled', p.dispatch_surcharge_enabled,
          'dispatch_threshold_qty', p.dispatch_threshold_qty,
          'dispatch_fee_multiplier', p.dispatch_fee_multiplier,
          'is_mock', p.is_mock
        ) ORDER BY cgi.sort_order, p.price ASC
      ) AS variants
    FROM public.catalog_groups g
    JOIN public.catalog_group_items cgi ON cgi.group_id = g.id
    JOIN public.products p ON p.id = cgi.product_id
    WHERE g.is_active = true
      AND p.deleted_at IS NULL
      AND p.is_active = true
    GROUP BY g.id
  ),
  standalone AS (
    SELECT
      'prod-' || p.id AS card_id,
      NULL::text AS group_id,
      false AS is_group,
      p.name,
      p.category_id,
      p.description,
      p.short_desc,
      p.image,
      p.badge,
      p.collection_tags,
      p.is_mock,
      (100 + p.id)::int4 AS sort_order,
      p.price AS min_price,
      p.price AS max_price,
      jsonb_build_array(
        jsonb_build_object(
          'id', p.id,
          'sku', COALESCE(p.sku, 'SKU-' || p.id),
          'name', p.name,
          'variant_label', NULL,
          'price', p.price,
          'compare_price', p.compare_price,
          'image', p.image,
          'stock', p.stock,
          'is_active', p.is_active,
          'same_day_cutoff', p.same_day_cutoff,
          'preorder_enabled', p.preorder_enabled,
          'preorder_release_date', p.preorder_release_date,
          'preorder_scheduling_mode', p.preorder_scheduling_mode,
          'preorder_status', p.preorder_status,
          'dispatch_surcharge_enabled', p.dispatch_surcharge_enabled,
          'dispatch_threshold_qty', p.dispatch_threshold_qty,
          'dispatch_fee_multiplier', p.dispatch_fee_multiplier,
          'is_mock', p.is_mock
        )
      ) AS variants
    FROM public.products p
    WHERE p.deleted_at IS NULL
      AND p.is_active = true
      AND NOT EXISTS (SELECT 1 FROM public.catalog_group_items cgi WHERE cgi.product_id = p.id)
  ),
  all_cards AS (
    SELECT * FROM grouped
    UNION ALL
    SELECT * FROM standalone
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(ac) ORDER BY ac.sort_order, ac.card_id), '[]'::jsonb)
  INTO v_catalog_cards
  FROM all_cards ac;

  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_popular_items
  FROM (SELECT value AS x FROM jsonb_array_elements(v_catalog_cards) LIMIT 6) t;

  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_foods_spotlight
  FROM (SELECT value AS x FROM jsonb_array_elements(v_catalog_cards) WHERE value->>'category_id' = 'foods') t;

  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_combos_spotlight
  FROM (SELECT value AS x FROM jsonb_array_elements(v_catalog_cards) WHERE value->>'category_id' = 'combo') t;

  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_grill_specials
  FROM (
    SELECT value AS x
    FROM jsonb_array_elements(v_catalog_cards)
    WHERE (value->'collection_tags') ? 'grill-specials'
  ) t;

  RETURN jsonb_build_object(
    'categories', v_categories,
    'promo_offers', v_promo_offers,
    'banners', v_banners,
    'preorder_spotlights', v_preorder_spotlight,
    'popular_items', v_popular_items,
    'foods_spotlight', v_foods_spotlight,
    'combos_spotlight', v_combos_spotlight,
    'grill_specials', v_grill_specials,
    'catalog_groups', v_catalog_cards
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_storefront_home_feed() TO anon, authenticated, service_role;

-- ── 3. 3:00 PM DAILY FOODS CUTOFF DEFAULT ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.default_foods_same_day_cutoff()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF lower(COALESCE(NEW.category_id, '')) = 'foods' AND NEW.same_day_cutoff IS NULL THEN
    NEW.same_day_cutoff := time '15:00:00';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_default_foods_same_day_cutoff ON public.products;
CREATE TRIGGER trg_default_foods_same_day_cutoff
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.default_foods_same_day_cutoff();

UPDATE public.products
SET same_day_cutoff = time '15:00:00'
WHERE lower(COALESCE(category_id, '')) = 'foods'
  AND same_day_cutoff IS NULL;

-- Include delivery_pin in get_payment_status for PaymentSuccess.jsx
CREATE OR REPLACE FUNCTION public.get_payment_status(p_ref text)
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT json_build_object(
    'order_id', o.id,
    'status',   o.status,
    'paid',     (o.paid_at IS NOT NULL),
    'total',    o.total,
    'customer_name', o.customer_name,
    'customer_phone', o.customer_phone,
    'customer_email', o.customer_email,
    'delivery_zone', o.delivery_zone,
    'delivery_pin', o.delivery_pin
  )
  FROM public.orders o
  WHERE o.paystack_ref = p_ref AND o.deleted_at IS NULL
  LIMIT 1;
$function$;

GRANT EXECUTE ON FUNCTION public.get_payment_status(text) TO anon, authenticated, service_role;
