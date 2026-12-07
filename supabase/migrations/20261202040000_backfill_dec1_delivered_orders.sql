-- Backfill 7 audited orders as delivered on 2026-12-01 (both scheduled_delivery_date and delivery/pickup timestamps)
BEGIN;

-- Permit updating protected rider_trip_ledger inside this transaction (matches mark_order_delivered RPC)
SELECT set_config('app.allow_protected_settings_write', 'true', true);

-- 1. Update public.orders atomically for all 7 target orders
WITH targets(id, is_pickup, rider_id, rider_name, packaged_at, pickup_at, delivered_at) AS (
  VALUES
    ('SHD-13876', true,  NULL::integer, NULL::text,     NULL::timestamptz,                '2026-12-01 20:50:00+00'::timestamptz, '2026-12-01 20:50:00+00'::timestamptz),
    ('SHD-12916', false, 459,           'RIDER ABU',    '2026-12-01 12:30:00+00'::timestamptz, '2026-12-01 14:00:00+00'::timestamptz, '2026-12-01 20:30:00+00'::timestamptz),
    ('SHD-14272', false, 459,           'RIDER ABU',    '2026-12-01 12:30:00+00'::timestamptz, '2026-12-01 14:00:00+00'::timestamptz, '2026-12-01 20:30:00+00'::timestamptz),
    ('SHD-12027', false, 451,           'RIDER PRINCE', '2026-12-01 12:30:00+00'::timestamptz, '2026-12-01 14:00:00+00'::timestamptz, '2026-12-01 20:20:00+00'::timestamptz),
    ('SHD-14319', false, 457,           'RIDER IDRIS',  '2026-12-01 12:30:00+00'::timestamptz, '2026-12-01 14:00:00+00'::timestamptz, '2026-12-01 20:40:00+00'::timestamptz),
    ('SHD-12394', false, 457,           'RIDER IDRIS',  '2026-12-01 12:30:00+00'::timestamptz, '2026-12-01 14:00:00+00'::timestamptz, '2026-12-01 20:40:00+00'::timestamptz),
    ('SHD-11537', false, 457,           'RIDER IDRIS',  '2026-12-01 12:30:00+00'::timestamptz, '2026-12-01 14:00:00+00'::timestamptz, '2026-12-01 20:40:00+00'::timestamptz)
)
UPDATE public.orders o
SET
  status = 'delivered',
  delivery_status = 'Delivered',
  packaging_status = 'packaged',
  scheduled_delivery_date = '2026-12-01'::date,
  rider_id = t.rider_id,
  rider_name = t.rider_name,
  rider_type = 'internal',
  packaged_at = COALESCE(t.packaged_at, o.packaged_at),
  pickup_at = t.pickup_at,
  delivered_at = t.delivered_at,
  notes = CASE
    WHEN t.is_pickup AND COALESCE(o.notes, '') NOT LIKE '%[Store Pickup Collected by:%'
      THEN trim(COALESCE(o.notes, '') || ' [Store Pickup Collected by: ' || COALESCE(trim(o.customer_name), 'Customer') || ', Handover: LOGISTICS, Phone: ' || COALESCE(trim(o.customer_phone), '') || ']')
    ELSE o.notes
  END,
  updated_at = now()
FROM targets t
WHERE o.id = t.id;

-- 2. Sync app_settings.rider_trip_ledger for the 6 internal rider orders (and ensure SHD-13876 is absent)
WITH rider_entries AS (
  SELECT jsonb_object_agg(
    o.id,
    jsonb_build_object(
      'order_ref', o.id,
      'rider_name', o.rider_name,
      'rider_user_id', o.rider_id,
      'rider_type', 'internal',
      'customer_name', o.customer_name,
      'address', o.delivery_address,
      'delivery_fee', public.resolve_effective_rider_delivery_fee(o.delivery_fee, o.base_delivery_fee, o.delivery_zone, o.delivery_address),
      'base_delivery_fee', GREATEST(COALESCE(o.base_delivery_fee, 0), public.resolve_effective_rider_delivery_fee(o.delivery_fee, o.base_delivery_fee, o.delivery_zone, o.delivery_address)),
      'customer_delivery_fee', COALESCE(o.delivery_fee, 0),
      'delivery_zone', o.delivery_zone,
      'status', 'delivered',
      'pickup_at', o.pickup_at,
      'delivered_at', o.delivered_at,
      'dispatch_date', '2026-12-01'
    )
  ) AS patch
  FROM public.orders o
  WHERE o.id IN ('SHD-12916','SHD-14272','SHD-12027','SHD-14319','SHD-12394','SHD-11537')
)
UPDATE public.app_settings
SET
  value = (COALESCE(value, '{}'::jsonb) - 'SHD-13876') || COALESCE((SELECT patch FROM rider_entries), '{}'::jsonb),
  updated_at = now()
WHERE key = 'rider_trip_ledger';

-- 3. Sync app_settings.order_pipeline_state for all 7 orders
WITH pipeline_entries AS (
  SELECT jsonb_object_agg(
    o.id,
    CASE
      WHEN o.id = 'SHD-13876' THEN jsonb_build_object(
        'order_status', 'packaged',
        'delivery_status', 'delivered',
        'packaged_at', to_char(o.packaged_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
        'packaged_by_name', COALESCE(o.packaged_by, 'PACKAGING TEAM'),
        'collected_at', to_char(o.delivered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
        'collected_by', 'Oluwayemisi',
        'collector_phone', COALESCE(trim(o.customer_phone), ''),
        'handover_staff', 'LOGISTICS',
        'delivered_at', to_char(o.delivered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
      )
      ELSE jsonb_build_object(
        'order_status', 'packaged',
        'delivery_status', 'delivered',
        'packaged_at', to_char(o.packaged_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
        'packaged_by_name', COALESCE(o.packaged_by, 'PACKAGING TEAM'),
        'assigned_rider', o.rider_name,
        'assigned_rider_id', o.rider_id,
        'rider_type', 'internal',
        'pickup_at', to_char(o.pickup_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
        'delivered_at', to_char(o.delivered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
        'booked_fee', NULL,
        'fee_evidence_path', NULL,
        'fee_verify_status', 'none',
        'third_party_provider', NULL
      )
    END
  ) AS patch
  FROM public.orders o
  WHERE o.id IN ('SHD-13876','SHD-12916','SHD-14272','SHD-12027','SHD-14319','SHD-12394','SHD-11537')
)
UPDATE public.app_settings
SET
  value = COALESCE(value, '{}'::jsonb) || COALESCE((SELECT patch FROM pipeline_entries), '{}'::jsonb),
  updated_at = now()
WHERE key = 'order_pipeline_state';

-- 4. Update SHD-13876 in app_settings.store_pickups from ready_for_pickup -> collected
UPDATE public.app_settings
SET
  value = (
    SELECT jsonb_agg(
      CASE
        WHEN elem ->> 'order_ref' = 'SHD-13876' THEN
          elem || jsonb_build_object(
            'order_status', 'collected',
            'collected_at', '2026-12-01T20:50:00+00:00',
            'collected_by', COALESCE(NULLIF(elem ->> 'collected_by', ''), 'Oluwayemisi'),
            'handover_staff', COALESCE(NULLIF(elem ->> 'handover_staff', ''), 'LOGISTICS')
          )
        ELSE elem
      END
    )
    FROM jsonb_array_elements(value) AS elem
  ),
  updated_at = now()
WHERE key = 'store_pickups'
  AND jsonb_typeof(value) = 'array';

COMMIT;
