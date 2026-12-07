-- Add per-product badge_config JSONB customization (colors, shapes, canvas x/y coordinates)
-- and expose badge_config in get_storefront_home_feed() + ensure cache version trigger on products.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS badge_config jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.get_storefront_home_feed()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      'badge_config', COALESCE(p.badge_config, '{}'::jsonb),
      'free_shipping', COALESCE(p.free_shipping, false),
      'free_shipping_zone_mode', COALESCE(p.free_shipping_zone_mode, 'all'),
      'free_shipping_areas', COALESCE(p.free_shipping_areas, ARRAY[]::text[]),
      'free_shipping_zone_ids', COALESCE(p.free_shipping_zone_ids, ARRAY[]::bigint[]),
      'free_shipping_fee_overrides', COALESCE(p.free_shipping_fee_overrides, '[]'::jsonb),
      'free_shipping_allow_mixed_cart', COALESCE(p.free_shipping_allow_mixed_cart, false),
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
      NULL::jsonb AS badge_config,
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
          'badge_config', COALESCE(p.badge_config, '{}'::jsonb),
          'stock', p.stock,
          'is_active', p.is_active,
          'free_shipping', COALESCE(p.free_shipping, false),
          'free_shipping_zone_mode', COALESCE(p.free_shipping_zone_mode, 'all'),
          'free_shipping_areas', COALESCE(p.free_shipping_areas, ARRAY[]::text[]),
          'free_shipping_zone_ids', COALESCE(p.free_shipping_zone_ids, ARRAY[]::bigint[]),
          'free_shipping_fee_overrides', COALESCE(p.free_shipping_fee_overrides, '[]'::jsonb),
          'free_shipping_allow_mixed_cart', COALESCE(p.free_shipping_allow_mixed_cart, false),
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
      COALESCE(p.badge_config, '{}'::jsonb) AS badge_config,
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
          'badge_config', COALESCE(p.badge_config, '{}'::jsonb),
          'stock', p.stock,
          'is_active', p.is_active,
          'free_shipping', COALESCE(p.free_shipping, false),
          'free_shipping_zone_mode', COALESCE(p.free_shipping_zone_mode, 'all'),
          'free_shipping_areas', COALESCE(p.free_shipping_areas, ARRAY[]::text[]),
          'free_shipping_zone_ids', COALESCE(p.free_shipping_zone_ids, ARRAY[]::bigint[]),
          'free_shipping_fee_overrides', COALESCE(p.free_shipping_fee_overrides, '[]'::jsonb),
          'free_shipping_allow_mixed_cart', COALESCE(p.free_shipping_allow_mixed_cart, false),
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
$function$;

CREATE OR REPLACE FUNCTION public.bump_storefront_cache_version()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.app_settings (key, value)
  VALUES ('storefront_cache_version', '1'::jsonb)
  ON CONFLICT (key) DO UPDATE
  SET value = to_jsonb(
    ((COALESCE(NULLIF(regexp_replace(COALESCE(public.app_settings.value #>> '{}', public.app_settings.value::text), '[^0-9]', '', 'g'), ''), '0'))::bigint + 1)::text
  );
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_bump_cache_products ON public.products;
CREATE TRIGGER trg_bump_cache_products
  AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.bump_storefront_cache_version();

UPDATE public.app_settings
SET value = to_jsonb(
  ((COALESCE(NULLIF(regexp_replace(COALESCE(value #>> '{}', value::text), '[^0-9]', '', 'g'), ''), '0'))::bigint + 1)::text
)
WHERE key = 'storefront_cache_version';
