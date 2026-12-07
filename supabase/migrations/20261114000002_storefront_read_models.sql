-- Redesign V2 Phase 3: Storefront Read-Model RPCs
-- Eliminates select('*') + app_settings.inventory_sales cost leaks on public storefront boot.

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

  -- Slice focused homepage sections cleanly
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


CREATE OR REPLACE FUNCTION public.get_catalog_page(
  p_category_id text DEFAULT NULL,
  p_search      text DEFAULT NULL,
  p_cursor      text DEFAULT NULL,
  p_limit       int  DEFAULT 24
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat     text := NULLIF(lower(trim(COALESCE(p_category_id, ''))), '');
  v_q       text := NULLIF(lower(trim(COALESCE(p_search, ''))), '');
  v_lim     int  := LEAST(GREATEST(COALESCE(p_limit, 24), 1), 60);
  v_cur_ord int  := NULL;
  v_cur_id  text := NULL;
  v_items   jsonb;
  v_next    text := NULL;
  v_has_more boolean := false;
BEGIN
  IF p_cursor IS NOT NULL AND position(':' in p_cursor) > 0 THEN
    v_cur_ord := split_part(p_cursor, ':', 1)::int;
    v_cur_id  := split_part(p_cursor, ':', 2);
  END IF;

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
      string_agg(p.name || ' ' || cgi.variant_label, ' ') AS variant_search_text,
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
      p.name AS variant_search_text,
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
          'is_mock', p.is_mock
        )
      ) AS variants
    FROM public.products p
    WHERE p.deleted_at IS NULL
      AND p.is_active = true
      AND NOT EXISTS (SELECT 1 FROM public.catalog_group_items cgi WHERE cgi.product_id = p.id)
  ),
  filtered AS (
    SELECT *
    FROM (SELECT * FROM grouped UNION ALL SELECT * FROM standalone) all_cards
    WHERE (
      v_cat IS NULL
      OR v_cat = 'all'
      OR (v_cat = 'grill-specials' AND all_cards.collection_tags @> ARRAY['grill-specials'])
      OR (v_cat != 'grill-specials' AND lower(COALESCE(all_cards.category_id, '')) = v_cat)
    )
    AND (
      v_q IS NULL
      OR lower(all_cards.name) LIKE '%' || v_q || '%'
      OR lower(COALESCE(all_cards.short_desc, '')) LIKE '%' || v_q || '%'
      OR lower(COALESCE(all_cards.category_id, '')) LIKE '%' || v_q || '%'
      OR lower(COALESCE(all_cards.variant_search_text, '')) LIKE '%' || v_q || '%'
    )
    AND (
      v_cur_ord IS NULL
      OR (all_cards.sort_order, all_cards.card_id) > (v_cur_ord, v_cur_id)
    )
    ORDER BY all_cards.sort_order ASC, all_cards.card_id ASC
    LIMIT v_lim + 1
  ),
  page_rows AS (
    SELECT * FROM filtered LIMIT v_lim
  )
  SELECT
    COALESCE((SELECT jsonb_agg(to_jsonb(pr) - 'variant_search_text') FROM page_rows pr), '[]'::jsonb),
    ((SELECT count(*) FROM filtered) > v_lim),
    (SELECT pr.sort_order || ':' || pr.card_id FROM page_rows pr ORDER BY pr.sort_order DESC, pr.card_id DESC LIMIT 1)
  INTO v_items, v_has_more, v_next;

  RETURN jsonb_build_object(
    'items', v_items,
    'has_more', COALESCE(v_has_more, false),
    'next_cursor', CASE WHEN v_has_more THEN v_next ELSE NULL END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_catalog_page(text, text, text, int) TO anon, authenticated, service_role;


CREATE OR REPLACE FUNCTION public.get_product_detail(p_identifier text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group public.catalog_groups%ROWTYPE;
  v_prod  public.products%ROWTYPE;
  v_variants jsonb;
BEGIN
  SELECT * INTO v_group
  FROM public.catalog_groups
  WHERE id = p_identifier OR slug = p_identifier
  LIMIT 1;

  IF FOUND THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'sku', COALESCE(p.sku, 'SKU-' || p.id),
        'name', p.name,
        'variant_label', cgi.variant_label,
        'price', p.price,
        'compare_price', p.compare_price,
        'stock', p.stock,
        'is_active', p.is_active,
        'same_day_cutoff', p.same_day_cutoff,
        'preorder_enabled', p.preorder_enabled,
        'preorder_release_date', p.preorder_release_date,
        'preorder_scheduling_mode', p.preorder_scheduling_mode,
        'preorder_status', p.preorder_status,
        'availability_mode', CASE
          WHEN p.preorder_enabled THEN 'preorder'
          WHEN p.stock > 0 THEN 'tracked'
          ELSE 'unlimited'
        END
      ) ORDER BY cgi.sort_order, p.price ASC
    ), '[]'::jsonb)
    INTO v_variants
    FROM public.catalog_group_items cgi
    JOIN public.products p ON p.id = cgi.product_id
    WHERE cgi.group_id = v_group.id
      AND p.deleted_at IS NULL
      AND p.is_active = true;

    RETURN jsonb_build_object(
      'is_group', true,
      'id', v_group.id,
      'name', v_group.name,
      'category_id', v_group.category_id,
      'description', v_group.description,
      'short_desc', v_group.short_desc,
      'image', v_group.image,
      'badge', v_group.badge,
      'collection_tags', v_group.collection_tags,
      'is_mock', v_group.is_mock,
      'variants', v_variants
    );
  END IF;

  -- Fallback to single numeric product ID
  IF p_identifier ~ '^\d+$' THEN
    SELECT * INTO v_prod
    FROM public.products
    WHERE id = p_identifier::bigint
      AND deleted_at IS NULL;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'is_group', false,
        'id', v_prod.id,
        'name', v_prod.name,
        'category_id', v_prod.category_id,
        'description', v_prod.description,
        'short_desc', v_prod.short_desc,
        'image', v_prod.image,
        'badge', v_prod.badge,
        'collection_tags', v_prod.collection_tags,
        'is_mock', v_prod.is_mock,
        'variants', jsonb_build_array(
          jsonb_build_object(
            'id', v_prod.id,
            'sku', COALESCE(v_prod.sku, 'SKU-' || v_prod.id),
            'name', v_prod.name,
            'variant_label', NULL,
            'price', v_prod.price,
            'compare_price', v_prod.compare_price,
            'stock', v_prod.stock,
            'is_active', v_prod.is_active,
            'same_day_cutoff', v_prod.same_day_cutoff,
            'preorder_enabled', v_prod.preorder_enabled,
            'preorder_release_date', v_prod.preorder_release_date,
            'preorder_scheduling_mode', v_prod.preorder_scheduling_mode,
            'preorder_status', v_prod.preorder_status,
            'availability_mode', CASE
              WHEN v_prod.preorder_enabled THEN 'preorder'
              WHEN v_prod.stock > 0 THEN 'tracked'
              ELSE 'unlimited'
            END
          )
        )
      );
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_product_detail(text) TO anon, authenticated, service_role;

