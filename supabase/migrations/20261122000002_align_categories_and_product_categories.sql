-- Align public.categories and public.products.category_id with CANONICAL_CATEGORIES
-- so Smokey Ops Dashboard and the storefront use identical category IDs and labels.

INSERT INTO public.categories (id, label)
VALUES
  ('guineafowl', 'Guinea Fowl'),
  ('foods', 'Foods'),
  ('combo', 'Combos & Packs'),
  ('chicken', 'Chicken'),
  ('drinks', 'Drinks'),
  ('sides', 'Sides & Extras')
ON CONFLICT (id) DO UPDATE
SET label = EXCLUDED.label;

UPDATE public.products
SET category_id = 'foods'
WHERE id IN (1, 72)
  AND category_id IS DISTINCT FROM 'foods';

UPDATE public.products
SET category_id = 'combo'
WHERE id IN (4, 17, 32, 34, 35)
  AND category_id IS DISTINCT FROM 'combo';
