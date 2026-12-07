-- Migration: 20261123130858_ops_rider_assignment_and_3pl_rpcs.sql
-- Purpose:
--   1. Add narrow SECURITY DEFINER RPCs for Smokey Ops Dashboard rider assignment,
--      3PL fee audit verification, and whitelisted ops packaging/scheduling status updates
--      (so anon_update_orders stays dropped without breaking ops persistence).
--   2. Backfill historical third-party & internal rider assignments + 3PL audit statuses
--      from app_settings.order_pipeline_state into public.orders with trg_customer_order_push
--      temporarily disabled so historical customers are not spammed with stale pushes.

-- 1. Assign Rider / Third-Party Courier
DROP FUNCTION IF EXISTS public.assign_order_rider(text, text, text, integer, numeric, text);
DROP FUNCTION IF EXISTS public.assign_order_rider(text, text, text, bigint, numeric, text);

CREATE OR REPLACE FUNCTION public.assign_order_rider(
  p_order_ref text,
  p_rider_type text,
  p_rider_name text,
  p_rider_id bigint DEFAULT NULL,
  p_booked_fee numeric DEFAULT NULL,
  p_fee_evidence_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text;
  v_rider_type text;
  v_rider_name text;
  v_clean_evidence text;
  v_next_verify_status text;
  v_safe_rider_id integer;
  v_ledger_entry jsonb;
BEGIN
  v_canonical := trim(COALESCE(p_order_ref, ''));
  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  v_rider_type := lower(trim(COALESCE(p_rider_type, 'internal')));
  IF v_rider_type NOT IN ('internal', 'third_party') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_rider_type', 'message', 'Rider type must be internal or third_party');
  END IF;

  v_rider_name := trim(COALESCE(p_rider_name, ''));
  IF v_rider_name = '' OR lower(v_rider_name) = 'unassigned' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_rider', 'message', 'A valid rider or courier name is required');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  IF p_fee_evidence_path IS NOT NULL
     AND trim(p_fee_evidence_path) ~* '^(data:image/|https?://|/)' THEN
    v_clean_evidence := trim(p_fee_evidence_path);
  ELSE
    v_clean_evidence := v_order.fee_evidence_path;
  END IF;

  IF v_rider_type = 'third_party' THEN
    IF lower(COALESCE(v_order.fee_verify_status, '')) IN ('approved', 'flagged') THEN
      v_next_verify_status := lower(v_order.fee_verify_status);
    ELSE
      v_next_verify_status := 'pending';
    END IF;
    v_safe_rider_id := NULL;
  ELSE
    v_next_verify_status := 'none';
    v_safe_rider_id := CASE
      WHEN p_rider_id IS NOT NULL AND p_rider_id BETWEEN 1 AND 2147483647 THEN p_rider_id::integer
      ELSE NULL
    END;
  END IF;

  UPDATE public.orders
  SET
    packaging_status = 'packaged',
    packaged_at = COALESCE(packaged_at, now()),
    delivery_status = CASE
      WHEN lower(COALESCE(delivery_status, '')) IN ('in transit', 'delivered') THEN delivery_status
      ELSE 'Assigned'
    END,
    rider_name = v_rider_name,
    rider_id = v_safe_rider_id,
    rider_type = v_rider_type,
    third_party_provider = CASE WHEN v_rider_type = 'third_party' THEN v_rider_name ELSE NULL END,
    booked_fee = CASE WHEN v_rider_type = 'third_party' THEN COALESCE(p_booked_fee, booked_fee) ELSE NULL END,
    fee_evidence_path = CASE WHEN v_rider_type = 'third_party' THEN v_clean_evidence ELSE fee_evidence_path END,
    fee_verify_status = v_next_verify_status,
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  IF v_rider_type = 'internal' THEN
    v_ledger_entry := jsonb_build_object(
      'order_ref', v_canonical,
      'rider_name', v_order.rider_name,
      'rider_user_id', COALESCE(p_rider_id, v_order.rider_id),
      'customer_name', v_order.customer_name,
      'address', v_order.delivery_address,
      'delivery_fee', COALESCE(v_order.delivery_fee, 0),
      'status', CASE
        WHEN lower(COALESCE(v_order.delivery_status, '')) = 'delivered' THEN 'delivered'
        WHEN lower(COALESCE(v_order.delivery_status, '')) IN ('in transit', 'in_transit') THEN 'in_transit'
        ELSE 'assigned'
      END,
      'dispatch_date', to_char(now(), 'YYYY-MM-DD')
    );

    UPDATE public.app_settings
    SET
      value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(v_canonical, COALESCE(value->v_canonical, '{}'::jsonb) || v_ledger_entry),
      updated_at = now()
    WHERE key = 'rider_trip_ledger';
  END IF;

  RETURN jsonb_build_object('success', true, 'order', row_to_json(v_order));
END;
$$;

-- 2. Unassign Rider / Courier
CREATE OR REPLACE FUNCTION public.unassign_order_rider(p_order_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text;
BEGIN
  v_canonical := trim(COALESCE(p_order_ref, ''));
  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  UPDATE public.orders
  SET
    packaging_status = 'packaged',
    delivery_status = 'Ready for Dispatch',
    rider_name = NULL,
    rider_id = NULL,
    rider_type = 'internal',
    third_party_provider = NULL,
    booked_fee = NULL,
    fee_verify_status = 'none',
    pickup_at = NULL,
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  UPDATE public.app_settings
  SET
    value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(
      v_canonical,
      COALESCE(value->v_canonical, '{}'::jsonb) || jsonb_build_object('status', 'pending', 'rider_name', 'Unassigned', 'rider_user_id', null)
    ),
    updated_at = now()
  WHERE key = 'rider_trip_ledger';

  RETURN jsonb_build_object('success', true, 'order', row_to_json(v_order));
END;
$$;

-- 3. Verify Third-Party Courier Fee Audit
CREATE OR REPLACE FUNCTION public.verify_third_party_fee(
  p_order_ref text,
  p_status text,
  p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text;
  v_status text;
  v_clean_note text;
BEGIN
  v_canonical := trim(COALESCE(p_order_ref, ''));
  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  v_status := lower(trim(COALESCE(p_status, '')));
  IF v_status NOT IN ('approved', 'flagged', 'pending') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_status', 'message', 'Fee verification status must be approved, flagged, or pending');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  v_clean_note := NULLIF(trim(COALESCE(p_note, '')), '');

  UPDATE public.orders
  SET
    fee_verify_status = v_status,
    notes = CASE
      WHEN v_clean_note IS NOT NULL THEN
        trim(COALESCE(notes, '') || CASE WHEN COALESCE(trim(notes), '') = '' THEN '' ELSE ' ' END || '[Verification note: ' || v_clean_note || ']')
      ELSE notes
    END,
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  RETURN jsonb_build_object('success', true, 'order', row_to_json(v_order));
END;
$$;

-- 4. Update Whitelisted Ops Statuses (Packaging / Scheduling / Queue Release)
CREATE OR REPLACE FUNCTION public.update_order_ops_status(
  p_order_ref text,
  p_packaging_status text DEFAULT NULL,
  p_delivery_status text DEFAULT NULL,
  p_scheduled_delivery_date date DEFAULT NULL,
  p_delivery_rescheduled_by text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text;
  v_pkg_status text;
  v_deliv_status text;
BEGIN
  v_canonical := trim(COALESCE(p_order_ref, ''));
  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  v_pkg_status := NULLIF(trim(COALESCE(p_packaging_status, '')), '');
  IF v_pkg_status IS NOT NULL AND v_pkg_status NOT IN ('ready_for_fulfillment', 'in_packaging', 'packaged') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_packaging_status', 'message', 'Unsupported packaging status');
  END IF;

  v_deliv_status := NULLIF(trim(COALESCE(p_delivery_status, '')), '');
  IF v_deliv_status IS NOT NULL AND v_deliv_status NOT IN ('In Packaging Queue', 'Ready for Dispatch', 'Rescheduled', 'Scheduled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_delivery_status', 'message', 'Unsupported delivery status');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  UPDATE public.orders
  SET
    packaging_status = COALESCE(v_pkg_status, packaging_status),
    delivery_status = COALESCE(v_deliv_status, delivery_status),
    scheduled_delivery_date = COALESCE(p_scheduled_delivery_date, scheduled_delivery_date),
    delivery_rescheduled_at = CASE
      WHEN v_deliv_status = 'Rescheduled' THEN now()
      ELSE delivery_rescheduled_at
    END,
    delivery_rescheduled_by = COALESCE(NULLIF(trim(COALESCE(p_delivery_rescheduled_by, '')), ''), delivery_rescheduled_by),
    notes = COALESCE(p_notes, notes),
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  RETURN jsonb_build_object('success', true, 'order', row_to_json(v_order));
END;
$$;

GRANT EXECUTE ON FUNCTION public.assign_order_rider(text, text, text, bigint, numeric, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unassign_order_rider(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_third_party_fee(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_order_ops_status(text, text, text, date, text, text) TO anon, authenticated;

-- 5. One-Time Idempotent Backfill from app_settings.order_pipeline_state into public.orders
DO $$
DECLARE
  v_trigger_exists boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'orders'
      AND t.tgname = 'trg_customer_order_push'
      AND NOT t.tgisinternal
  ) INTO v_trigger_exists;

  IF v_trigger_exists THEN
    EXECUTE 'ALTER TABLE public.orders DISABLE TRIGGER trg_customer_order_push';
  END IF;

  BEGIN
    -- Scrub any accidental sentinel string stored in fee_evidence_path
    UPDATE public.orders
    SET fee_evidence_path = NULL
    WHERE fee_evidence_path = 'uploaded_verified';

    WITH pipeline AS (
      SELECT
        kv.key AS order_id,
        kv.value AS v
      FROM jsonb_each(
        COALESCE(
          (SELECT value FROM public.app_settings WHERE key = 'order_pipeline_state' LIMIT 1),
          '{}'::jsonb
        )
      ) AS kv(key, value)
    ),
    normalized AS (
      SELECT
        p.order_id,
        CASE
          WHEN lower(COALESCE(p.v->>'rider_type', '')) = 'third_party'
            OR NULLIF(trim(COALESCE(p.v->>'third_party_provider', '')), '') IS NOT NULL
            OR (COALESCE(p.v->>'booked_fee', '') ~ '^\d+(\.\d+)?$' AND (p.v->>'booked_fee')::numeric > 0)
            THEN 'third_party'
          ELSE NULL
        END AS pipe_rider_type,
        CASE
          WHEN NULLIF(trim(COALESCE(p.v->>'assigned_rider', '')), '') IS NOT NULL
            AND lower(trim(p.v->>'assigned_rider')) <> 'unassigned'
            THEN trim(p.v->>'assigned_rider')
          WHEN NULLIF(trim(COALESCE(p.v->>'third_party_provider', '')), '') IS NOT NULL
            THEN trim(p.v->>'third_party_provider')
          ELSE NULL
        END AS pipe_rider_name,
        CASE
          WHEN NULLIF(trim(COALESCE(p.v->>'third_party_provider', '')), '') IS NOT NULL
            THEN trim(p.v->>'third_party_provider')
          WHEN lower(COALESCE(p.v->>'rider_type', '')) = 'third_party'
            AND NULLIF(trim(COALESCE(p.v->>'assigned_rider', '')), '') IS NOT NULL
            AND lower(trim(p.v->>'assigned_rider')) <> 'unassigned'
            THEN trim(p.v->>'assigned_rider')
          ELSE NULL
        END AS pipe_provider,
        CASE
          WHEN (p.v->>'assigned_rider_id') ~ '^\d{1,12}$' THEN
            CASE
              WHEN (p.v->>'assigned_rider_id')::bigint BETWEEN 1 AND 2147483647
                THEN (p.v->>'assigned_rider_id')::integer
              ELSE NULL
            END
          ELSE NULL
        END AS pipe_rider_id,
        CASE
          WHEN (p.v->>'booked_fee') ~ '^\d+(\.\d+)?$'
            THEN (p.v->>'booked_fee')::numeric
          ELSE NULL
        END AS pipe_booked_fee,
        CASE
          WHEN lower(COALESCE(p.v->>'fee_verify_status', '')) IN ('approved', 'flagged', 'pending')
            THEN lower(p.v->>'fee_verify_status')
          ELSE NULL
        END AS pipe_verify_status,
        CASE
          WHEN (p.v->>'pickup_at') ~ '^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)?$' THEN
            CASE
              WHEN (p.v->>'pickup_at') ~ '(Z|[+-]\d{2}(:?\d{2})?)$' THEN (p.v->>'pickup_at')::timestamptz
              ELSE ((p.v->>'pickup_at')::timestamp AT TIME ZONE 'UTC')
            END
          ELSE NULL
        END AS pipe_pickup_at,
        CASE
          WHEN (p.v->>'delivered_at') ~ '^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)?$' THEN
            CASE
              WHEN (p.v->>'delivered_at') ~ '(Z|[+-]\d{2}(:?\d{2})?)$' THEN (p.v->>'delivered_at')::timestamptz
              ELSE ((p.v->>'delivered_at')::timestamp AT TIME ZONE 'UTC')
            END
          ELSE NULL
        END AS pipe_delivered_at,
        CASE lower(COALESCE(p.v->>'delivery_status', ''))
          WHEN 'delivered' THEN 'Delivered'
          WHEN 'in_transit' THEN 'In Transit'
          WHEN 'assigned' THEN 'Assigned'
          ELSE NULL
        END AS pipe_deliv_status
      FROM pipeline p
    )
    UPDATE public.orders o
    SET
      rider_type = CASE
        WHEN n.pipe_rider_type = 'third_party' THEN 'third_party'
        ELSE o.rider_type
      END,
      rider_name = CASE
        WHEN o.rider_name IS NULL OR trim(o.rider_name) = '' OR lower(trim(o.rider_name)) = 'unassigned'
          THEN COALESCE(n.pipe_rider_name, o.rider_name)
        ELSE o.rider_name
      END,
      rider_id = CASE
        WHEN n.pipe_rider_type = 'third_party' THEN NULL
        WHEN o.rider_id IS NULL AND n.pipe_rider_id IS NOT NULL THEN n.pipe_rider_id
        ELSE o.rider_id
      END,
      third_party_provider = CASE
        WHEN n.pipe_rider_type = 'third_party' OR o.rider_type = 'third_party'
          THEN COALESCE(NULLIF(trim(o.third_party_provider), ''), n.pipe_provider, NULLIF(trim(o.rider_name), ''))
        ELSE o.third_party_provider
      END,
      booked_fee = CASE
        WHEN n.pipe_rider_type = 'third_party' OR o.rider_type = 'third_party'
          THEN COALESCE(o.booked_fee, n.pipe_booked_fee)
        ELSE o.booked_fee
      END,
      fee_verify_status = CASE
        WHEN n.pipe_verify_status IN ('approved', 'flagged') THEN n.pipe_verify_status
        WHEN (n.pipe_rider_type = 'third_party' OR o.rider_type = 'third_party')
          AND COALESCE(NULLIF(trim(o.fee_verify_status), ''), 'none') = 'none'
          THEN COALESCE(n.pipe_verify_status, 'pending')
        ELSE o.fee_verify_status
      END,
      pickup_at = COALESCE(o.pickup_at, n.pipe_pickup_at),
      delivered_at = COALESCE(o.delivered_at, n.pipe_delivered_at),
      delivery_status = CASE
        WHEN o.delivery_status IS NULL AND n.pipe_deliv_status IS NOT NULL THEN n.pipe_deliv_status
        ELSE o.delivery_status
      END,
      packaging_status = CASE
        WHEN (o.packaging_status IS NULL OR o.packaging_status = 'ready_for_fulfillment')
          AND (n.pipe_rider_name IS NOT NULL OR n.pipe_deliv_status IS NOT NULL)
          THEN 'packaged'
        ELSE o.packaging_status
      END,
      updated_at = now()
    FROM normalized n
    WHERE o.id = n.order_id
      AND o.deleted_at IS NULL
      AND (
        (n.pipe_rider_type = 'third_party' AND COALESCE(o.rider_type, 'internal') <> 'third_party')
        OR (n.pipe_provider IS NOT NULL AND NULLIF(trim(o.third_party_provider), '') IS NULL)
        OR (n.pipe_booked_fee IS NOT NULL AND o.booked_fee IS NULL AND (n.pipe_rider_type = 'third_party' OR o.rider_type = 'third_party'))
        OR (n.pipe_verify_status IN ('approved', 'flagged') AND COALESCE(o.fee_verify_status, 'none') <> n.pipe_verify_status)
        OR ((n.pipe_rider_type = 'third_party' OR o.rider_type = 'third_party') AND COALESCE(NULLIF(trim(o.fee_verify_status), ''), 'none') = 'none')
        OR (n.pipe_rider_name IS NOT NULL AND (o.rider_name IS NULL OR trim(o.rider_name) = '' OR lower(trim(o.rider_name)) = 'unassigned'))
        OR (n.pipe_rider_id IS NOT NULL AND o.rider_id IS NULL AND COALESCE(n.pipe_rider_type, COALESCE(o.rider_type, 'internal')) = 'internal')
        OR (o.pickup_at IS NULL AND n.pipe_pickup_at IS NOT NULL)
        OR (o.delivered_at IS NULL AND n.pipe_delivered_at IS NOT NULL)
        OR (o.delivery_status IS NULL AND n.pipe_deliv_status IS NOT NULL)
      );
  EXCEPTION WHEN OTHERS THEN
    IF v_trigger_exists THEN
      EXECUTE 'ALTER TABLE public.orders ENABLE TRIGGER trg_customer_order_push';
    END IF;
    RAISE;
  END;

  IF v_trigger_exists THEN
    EXECUTE 'ALTER TABLE public.orders ENABLE TRIGGER trg_customer_order_push';
  END IF;
END;
$$;
