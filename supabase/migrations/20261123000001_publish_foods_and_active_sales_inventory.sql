-- Publish Foods & Foods > Buka Rice products so they appear on the Mobile PWA Home & Category pages
-- and bump storefront_cache_version to invalidate edge/client caches.

UPDATE public.products
SET is_active = true
WHERE id IN (1, 72)
  AND deleted_at IS NULL;

INSERT INTO public.app_settings (key, value)
VALUES ('storefront_cache_version', to_jsonb(extract(epoch from now())::bigint::text))
ON CONFLICT (key) DO UPDATE
SET value = to_jsonb(extract(epoch from now())::bigint::text);
