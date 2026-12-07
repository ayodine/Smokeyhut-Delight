-- Allow Smokey Ops Dashboard (anon/authenticated) to upload, update, and read
-- banner and product images in the public 'product-images' bucket.

DROP POLICY IF EXISTS "Ops and staff upload product-images" ON storage.objects;
CREATE POLICY "Ops and staff upload product-images"
ON storage.objects
FOR INSERT
TO anon, authenticated
WITH CHECK (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Ops and staff update product-images" ON storage.objects;
CREATE POLICY "Ops and staff update product-images"
ON storage.objects
FOR UPDATE
TO anon, authenticated
USING (bucket_id = 'product-images')
WITH CHECK (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Public read product-images" ON storage.objects;
CREATE POLICY "Public read product-images"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (bucket_id = 'product-images');
