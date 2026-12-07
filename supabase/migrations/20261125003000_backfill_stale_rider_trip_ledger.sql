-- Safely backfill stale open entries in app_settings.rider_trip_ledger whose matching
-- public.orders rows are already delivered/completed/cancelled, then recalculate
-- active_assignments and status ('active' vs 'on_trip') in app_settings.fleet_riders.

DO $$
DECLARE
  v_ledger jsonb;
  v_updated_ledger jsonb;
  v_riders jsonb;
  v_updated_riders jsonb;
BEGIN
  SELECT value INTO v_ledger
  FROM public.app_settings
  WHERE key = 'rider_trip_ledger';

  IF v_ledger IS NOT NULL AND jsonb_typeof(v_ledger) = 'object' THEN
    SELECT COALESCE(
      jsonb_object_agg(
        t.k,
        CASE
          WHEN LOWER(COALESCE(t.v->>'status', '')) NOT IN ('delivered', 'completed', 'cancelled')
               AND LOWER(COALESCE(o.status, '')) IN ('delivered', 'completed', 'picked_up', 'cancelled', 'refunded')
          THEN
            t.v
            || jsonb_build_object(
              'status', CASE
                WHEN LOWER(o.status) IN ('cancelled', 'refunded') THEN 'cancelled'
                ELSE 'delivered'
              END,
              'delivered_at', COALESCE(
                NULLIF(t.v->>'delivered_at', ''),
                to_char(COALESCE(o.created_at, now()) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
              )
            )
          ELSE t.v
        END
      ),
      '{}'::jsonb
    )
    INTO v_updated_ledger
    FROM jsonb_each(v_ledger) AS t(k, v)
    LEFT JOIN public.orders o ON o.id = t.k;

    UPDATE public.app_settings
    SET value = v_updated_ledger
    WHERE key = 'rider_trip_ledger';
  ELSE
    v_updated_ledger := '{}'::jsonb;
  END IF;

  -- Recalculate fleet_riders active_assignments & status from cleaned rider_trip_ledger
  SELECT value INTO v_riders
  FROM public.app_settings
  WHERE key = 'fleet_riders';

  IF v_riders IS NOT NULL AND jsonb_typeof(v_riders) = 'array' THEN
    WITH active_counts AS (
      SELECT
        LOWER(TRIM(COALESCE(v->>'rider_name', ''))) AS norm_name,
        NULLIF(TRIM(COALESCE(v->>'rider_user_id', '')), '') AS rider_uid,
        COUNT(*) AS cnt
      FROM jsonb_each(v_updated_ledger) AS t(k, v)
      WHERE LOWER(COALESCE(v->>'status', '')) IN ('assigned', 'in_transit', 'out_for_delivery', 'picked_up')
      GROUP BY 1, 2
    )
    SELECT COALESCE(
      jsonb_agg(
        elem
        || jsonb_build_object(
          'active_assignments', COALESCE(
            (
              SELECT SUM(ac.cnt)::int
              FROM active_counts ac
              WHERE (ac.rider_uid IS NOT NULL AND ac.rider_uid = NULLIF(TRIM(COALESCE(elem->>'rider_user_id', '')), ''))
                 OR (ac.norm_name <> '' AND ac.norm_name = LOWER(TRIM(COALESCE(elem->>'rider_name', ''))))
            ),
            0
          ),
          'status', CASE
            WHEN LOWER(COALESCE(elem->>'status', '')) = 'offline' THEN 'offline'
            WHEN COALESCE(
              (
                SELECT SUM(ac.cnt)::int
                FROM active_counts ac
                WHERE (ac.rider_uid IS NOT NULL AND ac.rider_uid = NULLIF(TRIM(COALESCE(elem->>'rider_user_id', '')), ''))
                   OR (ac.norm_name <> '' AND ac.norm_name = LOWER(TRIM(COALESCE(elem->>'rider_name', ''))))
              ),
              0
            ) > 0 THEN 'on_trip'
            ELSE 'active'
          END
        )
      ),
      '[]'::jsonb
    )
    INTO v_updated_riders
    FROM jsonb_array_elements(v_riders) AS elem;

    UPDATE public.app_settings
    SET value = v_updated_riders
    WHERE key = 'fleet_riders';
  END IF;
END $$;
