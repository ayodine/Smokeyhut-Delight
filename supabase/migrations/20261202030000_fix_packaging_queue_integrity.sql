-- Fix Packaging Queue & Dispatch Board integrity:
-- 1. Clean up historical delivered Walk-in POS / legacy orders stuck at packaging_status = 'ready_for_fulfillment'/'in_packaging'
-- 2. Add permanent BEFORE INSERT OR UPDATE guard trigger so delivered orders always carry packaged state
-- 3. Reconcile stale app_settings.order_pipeline_state override for SHD-12027 (keep SHD-13876 as Store Pickup)

UPDATE public.orders
SET
  packaging_status = 'packaged',
  packaged_at = COALESCE(packaged_at, delivered_at, created_at, NOW()),
  delivered_at = COALESCE(delivered_at, created_at, NOW()),
  delivery_status = COALESCE(NULLIF(BTRIM(delivery_status), ''), 'Delivered')
WHERE status = 'delivered'
  AND packaging_status IN ('ready_for_fulfillment', 'in_packaging');

CREATE OR REPLACE FUNCTION public.sync_delivered_order_packaging_status()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'delivered' THEN
    NEW.packaging_status := 'packaged';
    NEW.packaged_at := COALESCE(NEW.packaged_at, NEW.delivered_at, NOW());
    NEW.delivered_at := COALESCE(NEW.delivered_at, NOW());
    NEW.delivery_status := COALESCE(NULLIF(BTRIM(NEW.delivery_status), ''), 'Delivered');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_delivered_order_packaging_status ON public.orders;

CREATE TRIGGER trg_sync_delivered_order_packaging_status
  BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_delivered_order_packaging_status();

-- Fix partial index for unpackaged active queue lookups
CREATE INDEX IF NOT EXISTS idx_orders_active_unpackaged_created
  ON public.orders (created_at DESC, id DESC)
  WHERE deleted_at IS NULL
    AND status NOT IN ('cancelled', 'refunded', 'pending_payment', 'delivered')
    AND packaged_at IS NULL
    AND packaging_status IN ('ready_for_fulfillment', 'in_packaging');

-- Reconcile stale pipeline override for SHD-12027 (authoritative DB status is In Packaging Queue)
UPDATE public.app_settings
SET value = jsonb_set(
  value,
  '{SHD-12027,scheduled_released}',
  'true'::jsonb,
  true
)
WHERE key = 'order_pipeline_state'
  AND jsonb_typeof(value) = 'object'
  AND value ? 'SHD-12027';
