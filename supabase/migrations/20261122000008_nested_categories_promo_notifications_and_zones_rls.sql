-- 1. Nested categories support (parent_id), Notification Overlay customization on promo_offers,
-- Ops RLS policies for promos, coupons, banners, delivery zones & areas, and updated get_storefront_home_feed()

-- ── 1. NESTED CATEGORIES (e.g. Foods > Buka Rice) ────────────────────────────
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS parent_id text REFERENCES public.categories(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.normalize_category_parent_id()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL AND (btrim(NEW.parent_id) = '' OR NEW.parent_id = NEW.id) THEN
    NEW.parent_id := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_category_parent_id ON public.categories;
CREATE TRIGGER trg_normalize_category_parent_id
  BEFORE INSERT OR UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_category_parent_id();

-- Ensure deleting a category promotes any child subcategories to top-level AND leaves products Uncategorized
CREATE OR REPLACE FUNCTION public.unassign_products_on_category_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.products
     SET category_id = NULL
   WHERE category_id = OLD.id;

  UPDATE public.catalog_groups
     SET category_id = NULL
   WHERE category_id = OLD.id;

  UPDATE public.categories
     SET parent_id = NULL
   WHERE parent_id = OLD.id;

  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_product_category(p_category_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat_id text := NULLIF(btrim(p_category_id), '');
  v_unassigned_count integer := 0;
BEGIN
  IF v_cat_id IS NULL THEN
    RAISE EXCEPTION 'Category ID is required';
  END IF;

  SELECT count(*)::integer
    INTO v_unassigned_count
    FROM public.products
   WHERE category_id = v_cat_id
     AND deleted_at IS NULL;

  UPDATE public.products
     SET category_id = NULL
   WHERE category_id = v_cat_id;

  UPDATE public.catalog_groups
     SET category_id = NULL
   WHERE category_id = v_cat_id;

  UPDATE public.categories
     SET parent_id = NULL
   WHERE parent_id = v_cat_id;

  DELETE FROM public.categories
   WHERE id = v_cat_id;

  RETURN jsonb_build_object(
    'deleted_category_id', v_cat_id,
    'unassigned_products_count', v_unassigned_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_product_category(text) TO anon, authenticated, service_role;

-- ── 2. PROMO & NOTIFICATION OVERLAY CUSTOMIZATION COLUMNS ────────────────────
ALTER TABLE public.promo_offers
  ADD COLUMN IF NOT EXISTS show_in_notification_modal boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notification_title text,
  ADD COLUMN IF NOT EXISTS notification_body text,
  ADD COLUMN IF NOT EXISTS notification_link text DEFAULT '/menu';

-- ── 3. OPS DASHBOARD RLS POLICIES & REALTIME ─────────────────────────────────
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'promo_offers',
    'coupons',
    'coupon_eligible_customers',
    'homepage_banners',
    'delivery_zones',
    'delivery_areas'
  ]
  LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS "Ops manage %s" ON public.%I', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY "Ops manage %s" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)',
        tbl, tbl
      );
      BEGIN
        EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', tbl);
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    END IF;
  END LOOP;

  FOREACH tbl IN ARRAY ARRAY['promo_offers', 'coupons', 'homepage_banners', 'delivery_zones', 'delivery_areas']
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END LOOP;
END $$;

-- ── 4. UPDATE STOREFRONT HOME FEED RPC WITH NESTED PARENT_ID & EXACT PRODUCT CATEGORY ──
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

  -- 1. All active categories (including nested subcategories via parent_id)
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'label', c.label,
      'parent_id', c.parent_id,
      'sort_order', c.sort_order,
      'description', c.description
    ) ORDER BY c.sort_order ASC, c.label ASC
  ), '[]'::jsonb)
  INTO v_categories
  FROM public.categories c
  WHERE COALESCE(c.is_active, true) = true;

  -- 2. Active promo offers (including notification overlay customization fields)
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

  -- 4. Grouped parent cards + standalone active items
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
  FROM (
    SELECT value AS x
    FROM jsonb_array_elements(v_catalog_cards)
    WHERE value->>'category_id' IN (SELECT c.id FROM public.categories c WHERE c.id = 'foods' OR c.parent_id = 'foods')
  ) t;

  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_combos_spotlight
  FROM (
    SELECT value AS x
    FROM jsonb_array_elements(v_catalog_cards)
    WHERE value->>'category_id' IN (SELECT c.id FROM public.categories c WHERE c.id = 'combo' OR c.parent_id = 'combo')
  ) t;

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

NOTIFY pgrst, 'reload schema';
