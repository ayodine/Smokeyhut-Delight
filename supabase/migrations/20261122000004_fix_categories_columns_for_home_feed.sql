-- Add missing columns and read-model tables required by public.get_storefront_home_feed()
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS sort_order integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;

UPDATE public.categories SET sort_order = 1, is_active = true WHERE id = 'guineafowl';
UPDATE public.categories SET sort_order = 2, is_active = true WHERE id = 'foods';
UPDATE public.categories SET sort_order = 3, is_active = true WHERE id = 'combo';
UPDATE public.categories SET sort_order = 4, is_active = true WHERE id = 'chicken';
UPDATE public.categories SET sort_order = 5, is_active = true WHERE id = 'drinks';
UPDATE public.categories SET sort_order = 6, is_active = true WHERE id = 'sides';

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS collection_tags text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS is_mock boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sku text;

CREATE TABLE IF NOT EXISTS public.catalog_groups (
  id              text PRIMARY KEY,
  slug            text NOT NULL UNIQUE,
  name            text NOT NULL,
  category_id     text REFERENCES public.categories(id) ON DELETE SET NULL,
  description     text,
  short_desc      text,
  image           text,
  badge           text,
  collection_tags text[] NOT NULL DEFAULT '{}'::text[],
  sort_order      int4 NOT NULL DEFAULT 0,
  is_active       boolean NOT NULL DEFAULT true,
  is_mock         boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.catalog_groups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read catalog_groups" ON public.catalog_groups;
CREATE POLICY "Public read catalog_groups" ON public.catalog_groups FOR SELECT USING (true);

CREATE TABLE IF NOT EXISTS public.catalog_group_items (
  group_id      text NOT NULL REFERENCES public.catalog_groups(id) ON DELETE CASCADE,
  product_id    bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_label text NOT NULL,
  sort_order    int4 NOT NULL DEFAULT 0,
  is_default    boolean NOT NULL DEFAULT false,
  PRIMARY KEY (group_id, product_id)
);

ALTER TABLE public.catalog_group_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read catalog_group_items" ON public.catalog_group_items;
CREATE POLICY "Public read catalog_group_items" ON public.catalog_group_items FOR SELECT USING (true);
