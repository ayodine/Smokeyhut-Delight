-- Clear all legacy hardcoded products.badge values and migrate any existing
-- Badge Studio v1 config (e.g., BUKA RICE COMBO id 72) to unified Badge Studio v2 schema.

-- 1. Preserve BUKA RICE COMBO (id 72) custom gold Free Delivery badge in v2 format
UPDATE public.products
SET badge_config = jsonb_build_object(
  'version', 2,
  'custom', jsonb_build_object(
    'enabled', true,
    'mode', 'shape',
    'text', 'Free Delivery',
    'bgColor', COALESCE(badge_config->'free_delivery'->>'bgColor', '#feb012'),
    'textColor', COALESCE(badge_config->'free_delivery'->>'textColor', '#1c1917'),
    'shape', COALESCE(badge_config->'free_delivery'->>'shape', 'pill'),
    'x', COALESCE((badge_config->'free_delivery'->>'x')::numeric, 94),
    'y', COALESCE((badge_config->'free_delivery'->>'y')::numeric, 6)
  ),
  'discount', jsonb_build_object(
    'enabled', false,
    'mode', 'shape',
    'bgColor', '#feb012',
    'textColor', '#1c1917',
    'shape', 'ribbon',
    'x', 94,
    'y', 0
  )
)
WHERE id = 72
  AND badge_config ? 'free_delivery'
  AND NOT (badge_config ? 'version');

-- 2. Clear all legacy products.badge strings across catalog so only Badge Studio drives storefront badges
UPDATE public.products
SET badge = NULL
WHERE badge IS NOT NULL;

-- 3. Clear any legacy catalog_groups.badge strings
UPDATE public.catalog_groups
SET badge = NULL
WHERE badge IS NOT NULL;

-- 4. Bump storefront_cache_version so mobile PWAs refresh immediately
UPDATE public.app_settings
SET value = to_jsonb(
  ((COALESCE(NULLIF(regexp_replace(COALESCE(value #>> '{}', value::text), '[^0-9]', '', 'g'), ''), '0'))::bigint + 1)::text
)
WHERE key = 'storefront_cache_version';
