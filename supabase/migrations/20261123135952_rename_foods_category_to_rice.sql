-- Rename customer & admin facing category label from 'Foods' to 'Rice'.
-- Retain internal id = 'foods' to preserve FK integrity (products, categories.parent_id,
-- catalog_groups), live banner link (/menu?category=foods), and get_storefront_home_feed()
-- foods_spotlight without breaking existing references.
UPDATE public.categories
SET label = 'Rice'
WHERE id = 'foods';

-- Bump storefront_cache_version (jsonb string) so cached mobile PWA feeds invalidate immediately.
UPDATE public.app_settings
SET value = to_jsonb((COALESCE(NULLIF(value #>> '{}', ''), '1')::int + 1)::text)
WHERE key = 'storefront_cache_version';
