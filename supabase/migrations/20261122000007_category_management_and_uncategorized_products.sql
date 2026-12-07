-- Category Management (Add, Edit, Delete with Uncategorized Product Preservation)
-- and dynamic storefront category discovery + realtime sync

-- 1. Ensure products.category_id & catalog_groups.category_id allow NULL and use ON DELETE SET NULL
ALTER TABLE public.products ALTER COLUMN category_id DROP NOT NULL;

DO $$
DECLARE
  r record;
BEGIN
  -- Clear any orphaned category references safely before enforcing ON DELETE SET NULL
  UPDATE public.products p
     SET category_id = NULL
   WHERE p.category_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = p.category_id);

  UPDATE public.catalog_groups g
     SET category_id = NULL
   WHERE g.category_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = g.category_id);

  -- Drop existing category_id foreign keys on products and recreate with ON DELETE SET NULL
  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'products'
      AND con.contype = 'f'
      AND att.attname = 'category_id'
  LOOP
    EXECUTE format('ALTER TABLE public.products DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  ALTER TABLE public.products
    ADD CONSTRAINT products_category_id_fkey
    FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;

  -- Drop existing category_id foreign keys on catalog_groups and recreate with ON DELETE SET NULL
  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'catalog_groups'
      AND con.contype = 'f'
      AND att.attname = 'category_id'
  LOOP
    EXECUTE format('ALTER TABLE public.catalog_groups DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  ALTER TABLE public.catalog_groups
    ADD CONSTRAINT catalog_groups_category_id_fkey
    FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;
END $$;

-- Normalize blank category_id strings to NULL (Uncategorized) so FK checks never fail on ''
CREATE OR REPLACE FUNCTION public.normalize_product_category_id()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.category_id IS NOT NULL AND btrim(NEW.category_id) = '' THEN
    NEW.category_id := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_product_category_id ON public.products;
CREATE TRIGGER trg_normalize_product_category_id
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_product_category_id();

-- 2. Trigger & RPC to ensure deleting a category leaves all products intact as Uncategorized (category_id = NULL)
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

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_unassign_products_on_category_delete ON public.categories;
CREATE TRIGGER trg_unassign_products_on_category_delete
  BEFORE DELETE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.unassign_products_on_category_delete();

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

  DELETE FROM public.categories
   WHERE id = v_cat_id;

  RETURN jsonb_build_object(
    'deleted_category_id', v_cat_id,
    'unassigned_products_count', v_unassigned_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_product_category(text) TO anon, authenticated, service_role;

-- 3. Ensure categories realtime + ops policies
DROP POLICY IF EXISTS "Ops manage categories" ON public.categories;
CREATE POLICY "Ops manage categories"
  ON public.categories FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.categories REPLICA IDENTITY FULL;

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.categories;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
END $$;

-- Clean up unreferenced legacy test categories if zero products point to them
DELETE FROM public.categories c
WHERE c.id IN ('rice-combos', 'christmas-deal-')
  AND NOT EXISTS (
    SELECT 1 FROM public.products p WHERE p.category_id = c.id
  );

-- 4. Update sync_catalog_group_from_product() so explicit NULL category_id clears group category_id too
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
      category_id = CASE
        WHEN TG_OP = 'UPDATE' AND NEW.category_id IS DISTINCT FROM OLD.category_id
          THEN NULLIF(btrim(NEW.category_id), '')
        ELSE COALESCE(NULLIF(btrim(NEW.category_id), ''), g.category_id)
      END
    WHERE g.id = v_group_id;
  END LOOP;

  RETURN NEW;
END;
$$;

-- 5. Update get_storefront_home_feed() so all active categories from public.categories appear live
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

  -- 1. All active categories managed in Smokey Ops Dashboard
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'label', c.label,
      'sort_order', c.sort_order,
      'description', c.description
    ) ORDER BY c.sort_order ASC, c.label ASC
  ), '[]'::jsonb)
  INTO v_categories
  FROM public.categories c
  WHERE COALESCE(c.is_active, true) = true;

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

  -- 4. Grouped parent cards + standalone active items (including uncategorized products with category_id IS NULL)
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

NOTIFY pgrst, 'reload schema';
