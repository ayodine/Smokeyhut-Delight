-- Stage 2 Production Hardening:
-- 1. Remove overly permissive anonymous UPDATE policy on public.orders.
--    Note: ops_anon_select_orders is intentionally preserved while smokey-ops-dashboard
--    authenticates with anon key until staff auth migrates to Supabase Auth JWTs.
-- 2. Add storefront_cache_version counter in public.app_settings with statement-level
--    triggers on public storefront tables so bulk edits bump the version once per statement.

DROP POLICY IF EXISTS "anon_update_orders" ON public.orders;

INSERT INTO public.app_settings (key, value)
VALUES ('storefront_cache_version', '1'::jsonb)
ON CONFLICT (key) DO NOTHING;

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

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['products', 'categories', 'homepage_banners', 'promo_offers', 'product_groups']
  LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_bump_cache_%I ON public.%I', tbl, tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_bump_cache_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.bump_storefront_cache_version()',
        tbl, tbl
      );
    END IF;
  END LOOP;
END;
$$;
