-- 1. Ensure product columns, RLS policies for staging/ops anon dashboard,
-- realtime publications, catalog_groups sync trigger, complete get_storefront_home_feed(),
-- and customer:order:<id> realtime lifecycle broadcasts.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS unit text DEFAULT 'portion',
  ADD COLUMN IF NOT EXISTS reorder_level integer DEFAULT 20;

-- Allow smokey-ops-dashboard (staging.smokeyhutdelight.com) to manage products & catalog groups
DROP POLICY IF EXISTS "Ops manage products" ON public.products;
CREATE POLICY "Ops manage products"
  ON public.products FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Ops manage categories" ON public.categories;
CREATE POLICY "Ops manage categories"
  ON public.categories FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Ops manage catalog_groups" ON public.catalog_groups;
CREATE POLICY "Ops manage catalog_groups"
  ON public.catalog_groups FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Ops manage catalog_group_items" ON public.catalog_group_items;
CREATE POLICY "Ops manage catalog_group_items"
  ON public.catalog_group_items FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.products REPLICA IDENTITY FULL;
ALTER TABLE public.orders REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['products', 'orders', 'homepage_banners', 'promo_offers', 'catalog_groups', 'app_settings']
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;
END $$;

-- 2. Sync parent catalog_groups metadata when variant products change
CREATE OR REPLACE FUNCTION public.sync_catalog_group_from_product()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group_id text;
BEGIN
  FOR v_group_id IN
    SELECT DISTINCT cgi.group_id
    FROM public.catalog_group_items cgi
    WHERE cgi.product_id = NEW.id
  LOOP
    UPDATE public.catalog_groups g
    SET
      is_active = EXISTS (
        SELECT 1
        FROM public.catalog_group_items cgi
        JOIN public.products p ON p.id = cgi.product_id
        WHERE cgi.group_id = g.id
          AND p.deleted_at IS NULL
          AND COALESCE(p.is_active, true) = true
      ),
      image = COALESCE(
        (
          SELECT p.image
          FROM public.catalog_group_items cgi
          JOIN public.products p ON p.id = cgi.product_id
          WHERE cgi.group_id = g.id
            AND p.deleted_at IS NULL
            AND p.image IS NOT NULL
            AND btrim(p.image) <> ''
          ORDER BY COALESCE(p.is_active, true) DESC, cgi.sort_order ASC, p.id ASC
          LIMIT 1
        ),
        g.image
      ),
      badge = (
        SELECT NULLIF(btrim(p.badge), '')
        FROM public.catalog_group_items cgi
        JOIN public.products p ON p.id = cgi.product_id
        WHERE cgi.group_id = g.id
          AND p.deleted_at IS NULL
          AND COALESCE(p.is_active, true) = true
          AND p.badge IS NOT NULL
          AND btrim(p.badge) <> ''
        ORDER BY cgi.sort_order ASC, p.id ASC
        LIMIT 1
      ),
      short_desc = COALESCE(
        (
          SELECT NULLIF(btrim(p.short_desc), '')
          FROM public.catalog_group_items cgi
          JOIN public.products p ON p.id = cgi.product_id
          WHERE cgi.group_id = g.id
            AND p.deleted_at IS NULL
            AND COALESCE(p.is_active, true) = true
            AND p.short_desc IS NOT NULL
            AND btrim(p.short_desc) <> ''
          ORDER BY cgi.sort_order ASC, p.id ASC
          LIMIT 1
        ),
        g.short_desc
      ),
      category_id = COALESCE(NEW.category_id, g.category_id)
    WHERE g.id = v_group_id;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_catalog_group_from_product ON public.products;
CREATE TRIGGER trg_sync_catalog_group_from_product
  AFTER INSERT OR UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_catalog_group_from_product();

-- 3. Complete storefront feed RPC returning all live product parameters + cache_version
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
  v_cache_version      text := '1';
  v_today_lagos        date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  SELECT COALESCE(value #>> '{}', value::text, '1')
  INTO v_cache_version
  FROM public.app_settings
  WHERE key = 'storefront_cache_version'
  LIMIT 1;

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
      'free_shipping', COALESCE(p.free_shipping, false),
      'collection_tags', p.collection_tags,
      'preorder_enabled', p.preorder_enabled,
      'preorder_open_at', p.preorder_open_at,
      'preorder_close_at', p.preorder_close_at,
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
          'category_id', p.category_id,
          'unit', p.unit,
          'description', p.description,
          'short_desc', p.short_desc,
          'price', p.price,
          'compare_price', p.compare_price,
          'image', p.image,
          'badge', p.badge,
          'stock', p.stock,
          'is_active', p.is_active,
          'free_shipping', COALESCE(p.free_shipping, false),
          'same_day_cutoff', p.same_day_cutoff,
          'preorder_enabled', p.preorder_enabled,
          'preorder_open_at', p.preorder_open_at,
          'preorder_close_at', p.preorder_close_at,
          'preorder_release_date', p.preorder_release_date,
          'preorder_scheduling_mode', p.preorder_scheduling_mode,
          'preorder_status', p.preorder_status,
          'preorder_max_capacity', p.preorder_max_capacity,
          'preorder_reserved_qty', p.preorder_reserved_qty,
          'preorder_message', p.preorder_message,
          'homepage_promo_enabled', p.homepage_promo_enabled,
          'homepage_promo_headline', p.homepage_promo_headline,
          'homepage_promo_description', p.homepage_promo_description,
          'homepage_promo_cta_label', p.homepage_promo_cta_label,
          'dispatch_surcharge_enabled', p.dispatch_surcharge_enabled,
          'dispatch_threshold_qty', p.dispatch_threshold_qty,
          'dispatch_threshold_unit', p.dispatch_threshold_unit,
          'dispatch_threshold_operator', p.dispatch_threshold_operator,
          'dispatch_fee_multiplier', p.dispatch_fee_multiplier,
          'dispatch_fixed_surcharge', p.dispatch_fixed_surcharge,
          'dispatch_customer_message', p.dispatch_customer_message,
          'collection_tags', p.collection_tags,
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
          'category_id', p.category_id,
          'unit', p.unit,
          'description', p.description,
          'short_desc', p.short_desc,
          'price', p.price,
          'compare_price', p.compare_price,
          'image', p.image,
          'badge', p.badge,
          'stock', p.stock,
          'is_active', p.is_active,
          'free_shipping', COALESCE(p.free_shipping, false),
          'same_day_cutoff', p.same_day_cutoff,
          'preorder_enabled', p.preorder_enabled,
          'preorder_open_at', p.preorder_open_at,
          'preorder_close_at', p.preorder_close_at,
          'preorder_release_date', p.preorder_release_date,
          'preorder_scheduling_mode', p.preorder_scheduling_mode,
          'preorder_status', p.preorder_status,
          'preorder_max_capacity', p.preorder_max_capacity,
          'preorder_reserved_qty', p.preorder_reserved_qty,
          'preorder_message', p.preorder_message,
          'homepage_promo_enabled', p.homepage_promo_enabled,
          'homepage_promo_headline', p.homepage_promo_headline,
          'homepage_promo_description', p.homepage_promo_description,
          'homepage_promo_cta_label', p.homepage_promo_cta_label,
          'dispatch_surcharge_enabled', p.dispatch_surcharge_enabled,
          'dispatch_threshold_qty', p.dispatch_threshold_qty,
          'dispatch_threshold_unit', p.dispatch_threshold_unit,
          'dispatch_threshold_operator', p.dispatch_threshold_operator,
          'dispatch_fee_multiplier', p.dispatch_fee_multiplier,
          'dispatch_fixed_surcharge', p.dispatch_fixed_surcharge,
          'dispatch_customer_message', p.dispatch_customer_message,
          'collection_tags', p.collection_tags,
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
    'cache_version', COALESCE(v_cache_version, '1'),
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

-- 4. Update broadcast_order_lifecycle() so customer order pages receive real-time rider & status updates
CREATE OR REPLACE FUNCTION public.broadcast_order_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_payload jsonb;
  v_event text;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF (TG_OP = 'INSERT' AND NEW.status != 'pending_payment') OR
     (TG_OP = 'UPDATE' AND (OLD.status = 'pending_payment' OR OLD.status IS NULL) AND NEW.status != 'pending_payment') THEN
    v_event := 'new_order_alert';
  ELSE
    v_event := 'order_lifecycle_updated';
  END IF;

  v_payload := jsonb_build_object(
    'id', NEW.id,
    'order_ref', NEW.id,
    'customer_name', NEW.customer_name,
    'customer_phone', NEW.customer_phone,
    'customer_email', NEW.customer_email,
    'total', NEW.total,
    'status', NEW.status,
    'payment_method', NEW.payment_method,
    'paid_at', NEW.paid_at,
    'delivery_address', NEW.delivery_address,
    'delivery_zone', NEW.delivery_zone,
    'notes', NEW.notes,
    'delivery_fee', NEW.delivery_fee,
    'created_at', NEW.created_at,
    'event_type', TG_OP,
    'packaging_status', NEW.packaging_status,
    'packaged_at', NEW.packaged_at,
    'delivery_status', NEW.delivery_status,
    'rider_name', NEW.rider_name,
    'pickup_at', NEW.pickup_at,
    'delivered_at', NEW.delivered_at,
    'is_preorder', NEW.is_preorder,
    'scheduled_delivery_date', NEW.scheduled_delivery_date
  );

  PERFORM realtime.send(
    v_payload,
    v_event,
    'ops_context_system_broadcast',
    false
  );

  PERFORM realtime.send(
    v_payload,
    v_event,
    'customer:order:' || NEW.id,
    false
  );

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
