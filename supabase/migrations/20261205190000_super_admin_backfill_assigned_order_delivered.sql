-- Super Admin Only: Historical Backfill Dispatch & Handover RPCs
-- Strictly enforces:
--   1. Caller email MUST be 'fivedigita@gmail.com'
--   2. Historical backfill date ONLY: p_backfill_date <= today (Africa/Lagos)
--   3. Supports all 3 dispatch modes: 'internal', 'third_party', 'external_third_party'
--   4. Supports backfilling External Third Party Handover & Payout timestamps
--   5. Never uses 'Scheduled' delivery_status; stamps every timestamp to p_backfill_date (WAT)

CREATE OR REPLACE FUNCTION public.backfill_order_dispatch(
  p_order_ref         text,
  p_backfill_date     date,
  p_backfill_time     text    DEFAULT '18:00',
  p_dispatch_mode     text    DEFAULT 'internal',
  p_mark_delivered    boolean DEFAULT true,
  p_actor_email       text    DEFAULT NULL,
  p_actor_name        text    DEFAULT 'Super Admin',
  p_reason            text    DEFAULT NULL,
  p_rider_id          bigint  DEFAULT NULL,
  p_rider_name        text    DEFAULT NULL,
  p_booked_fee        numeric DEFAULT NULL,
  p_fee_evidence_path text    DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order          public.orders%ROWTYPE;
  v_canonical      text := trim(COALESCE(p_order_ref, ''));
  v_actor_email    text := lower(btrim(COALESCE(p_actor_email, '')));
  v_actor_name     text := COALESCE(NULLIF(btrim(COALESCE(p_actor_name, '')), ''), 'Super Admin');
  v_reason         text := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_mode           text := lower(btrim(COALESCE(p_dispatch_mode, 'internal')));
  v_raw_time       text := btrim(COALESCE(p_backfill_time, ''));
  v_time_str       text;
  v_today_lagos    date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_mark_delivered boolean := COALESCE(p_mark_delivered, true);
  v_rider_id       bigint;
  v_rider_name     text;
  v_evidence       text := NULL;
  v_booked_fee     numeric;
  v_customer_paid  numeric := 0;
  v_backfill_ts    timestamptz;
  v_delivered_ts   timestamptz;
  v_pickup_ts      timestamptz;
  v_packaged_ts    timestamptz;
  v_effective_fee  numeric;
  v_ledger_entry   jsonb;
  v_pipeline_entry jsonb;
  v_audit_note     text;
  v_next_notes     text;
BEGIN
  IF v_actor_email <> 'fivedigita@gmail.com' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'forbidden',
      'message', 'Only Root Super Admin can backfill dispatch records.'
    );
  END IF;

  IF v_canonical = '' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'invalid_id',
      'message', 'Order reference required'
    );
  END IF;

  IF p_backfill_date IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'invalid_date',
      'message', 'Historical backfill date is required.'
    );
  END IF;

  IF p_backfill_date > v_today_lagos THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'future_date_forbidden',
      'message', 'Backfill date cannot be in the future. Choose today or an earlier historical date.'
    );
  END IF;

  IF v_mode NOT IN ('internal', 'third_party', 'external_third_party') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'invalid_dispatch_mode',
      'message', 'Dispatch mode must be internal, third_party, or external_third_party.'
    );
  END IF;

  IF v_raw_time = '' THEN
    v_time_str := '18:00:00';
  ELSIF v_raw_time ~ '^\d{2}:\d{2}$' THEN
    v_time_str := v_raw_time || ':00';
  ELSIF v_raw_time ~ '^\d{2}:\d{2}:\d{2}$' THEN
    v_time_str := v_raw_time;
  ELSE
    RETURN jsonb_build_object(
      'success', false,
      'error', 'invalid_time',
      'message', 'Backfill time must be formatted as HH:MM'
    );
  END IF;

  IF split_part(v_time_str, ':', 1)::int > 23 OR split_part(v_time_str, ':', 2)::int > 59 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'invalid_time',
      'message', 'Backfill time is out of valid 24-hour bounds'
    );
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE UPPER(btrim(id)) = UPPER(v_canonical)
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'not_found',
      'message', 'Order ' || v_canonical || ' not found'
    );
  END IF;

  v_canonical := v_order.id;

  IF lower(COALESCE(v_order.status, '')) IN ('cancelled', 'refunded') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'invalid_order_status',
      'message', 'Cancelled or refunded orders cannot be backfilled.'
    );
  END IF;

  v_backfill_ts := (p_backfill_date::text || ' ' || v_time_str)::timestamp AT TIME ZONE 'Africa/Lagos';

  -- =========================================================================
  -- MODE 1: External Third Party (Customer's Own Rider) Historical Transfer
  -- =========================================================================
  IF v_mode = 'external_third_party' THEN
    IF lower(COALESCE(v_order.external_rider_status, '')) = 'collected'
       OR lower(COALESCE(v_order.external_rider_payout_status, '')) = 'paid'
       OR EXISTS (SELECT 1 FROM public.external_rider_payouts WHERE order_id = v_canonical) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'already_paid_out',
        'message', 'Order ' || v_canonical || ' has already been collected and paid out to an external rider.'
      );
    END IF;

    v_customer_paid := GREATEST(0, COALESCE(v_order.delivery_fee, 0));
    IF v_customer_paid <= 0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'free_delivery_use_store_pickup',
        'message', 'Customer paid ₦0 delivery on this order. External Third Party transfer requires a paid delivery fee.'
      );
    END IF;

    v_packaged_ts := CASE
      WHEN v_order.packaged_at IS NOT NULL AND v_order.packaged_at <= v_backfill_ts THEN v_order.packaged_at
      ELSE v_backfill_ts - interval '30 minutes'
    END;

    v_audit_note := '[Super Admin Backfill External 3P: ' || p_backfill_date::text || ' ' || left(v_time_str, 5) ||
      ' WAT by ' || v_actor_name ||
      CASE WHEN v_reason IS NOT NULL THEN ' — ' || v_reason ELSE '' END || ']';

    v_next_notes := CASE
      WHEN COALESCE(btrim(v_order.notes), '') = '' THEN v_audit_note
      ELSE btrim(v_order.notes) || ' ' || v_audit_note
    END;

    UPDATE public.orders
    SET
      status = 'processing',
      delivery_status = 'External Rider Pickup',
      packaging_status = 'packaged',
      packaged_at = v_packaged_ts,
      scheduled_delivery_date = p_backfill_date,
      rider_type = 'external_third_party',
      rider_id = NULL,
      rider_name = 'External Third Party (Awaiting Rider)',
      third_party_provider = NULL,
      booked_fee = NULL,
      fee_evidence_path = NULL,
      fee_verify_status = 'none',
      pickup_at = NULL,
      delivered_at = NULL,
      external_rider_status = 'awaiting_collection',
      external_rider_transferred_at = v_backfill_ts,
      external_rider_transferred_by = v_actor_name,
      external_rider_transfer_reason = COALESCE(v_reason, 'Super Admin historical backfill transfer'),
      external_rider_payout_amount = v_customer_paid,
      external_rider_payout_status = 'pending',
      external_rider_name = NULL,
      external_rider_phone = NULL,
      external_rider_company = NULL,
      external_rider_handover_staff = NULL,
      external_rider_collected_at = NULL,
      external_rider_payout_method = NULL,
      external_rider_payout_ref = NULL,
      external_rider_payout_proof_path = NULL,
      external_rider_paid_at = NULL,
      external_rider_paid_by = NULL,
      notes = v_next_notes,
      updated_at = now()
    WHERE id = v_canonical
    RETURNING * INTO v_order;

    PERFORM set_config('app.allow_protected_settings_write', 'true', true);

    UPDATE public.app_settings
    SET value = COALESCE(value, '{}'::jsonb) - v_canonical,
        updated_at = now()
    WHERE key = 'rider_trip_ledger';

    v_pipeline_entry := jsonb_build_object(
      'order_status', 'packaged',
      'delivery_status', 'external_third_party',
      'packaged_at', to_char(v_order.packaged_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
      'packaged_by_name', COALESCE(NULLIF(btrim(COALESCE(v_order.packaged_by, '')), ''), 'PACKAGING TEAM'),
      'assigned_rider', v_order.rider_name,
      'rider_type', 'external_third_party'
    );

    UPDATE public.app_settings
    SET
      value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(
        v_canonical,
        ((COALESCE(value -> v_canonical, '{}'::jsonb) - 'pickup_at' - 'delivered_at' - 'assigned_rider_id') || v_pipeline_entry)
      ),
      updated_at = now()
    WHERE key = 'order_pipeline_state';

    RETURN jsonb_build_object(
      'success', true,
      'order', row_to_json(v_order),
      'payout_amount', v_customer_paid
    );
  END IF;

  -- =========================================================================
  -- MODE 2 & 3: Internal Rider or Third-Party Courier Historical Backfill
  -- =========================================================================
  IF lower(COALESCE(v_order.external_rider_status, '')) = 'collected'
     OR lower(COALESCE(v_order.external_rider_payout_status, '')) = 'paid'
     OR EXISTS (SELECT 1 FROM public.external_rider_payouts WHERE order_id = v_canonical) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'already_paid_out',
      'message', 'Order ' || v_canonical || ' was already paid out as an External Third Party delivery.'
    );
  END IF;

  v_rider_name := COALESCE(
    NULLIF(btrim(COALESCE(p_rider_name, '')), ''),
    NULLIF(btrim(COALESCE(v_order.rider_name, '')), '')
  );

  IF v_mode = 'third_party' THEN
    v_rider_id := NULL;
  ELSE
    v_rider_id := COALESCE(p_rider_id, v_order.rider_id);
  END IF;

  IF v_rider_name IS NULL OR lower(v_rider_name) = 'unassigned' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'rider_required',
      'message', 'Select an assigned rider or courier before backfilling.'
    );
  END IF;

  IF p_booked_fee IS NOT NULL THEN
    IF p_booked_fee < 0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'invalid_fee',
        'message', 'Booked fee cannot be negative.'
      );
    END IF;
    v_booked_fee := p_booked_fee;
  ELSE
    v_booked_fee := v_order.booked_fee;
  END IF;

  IF p_fee_evidence_path IS NOT NULL AND btrim(p_fee_evidence_path) ~* '^(data:image/|https?://|/)' THEN
    v_evidence := btrim(p_fee_evidence_path);
  END IF;

  IF v_mark_delivered THEN
    v_delivered_ts := v_backfill_ts;
    v_pickup_ts := CASE
      WHEN v_order.pickup_at IS NOT NULL AND v_order.pickup_at <= v_delivered_ts THEN v_order.pickup_at
      ELSE v_delivered_ts - interval '1 hour'
    END;
    v_packaged_ts := CASE
      WHEN v_order.packaged_at IS NOT NULL AND v_order.packaged_at <= v_pickup_ts THEN v_order.packaged_at
      ELSE v_pickup_ts - interval '30 minutes'
    END;
  ELSE
    v_delivered_ts := NULL;
    v_pickup_ts := v_backfill_ts;
    v_packaged_ts := CASE
      WHEN v_order.packaged_at IS NOT NULL AND v_order.packaged_at <= v_pickup_ts THEN v_order.packaged_at
      ELSE v_pickup_ts - interval '30 minutes'
    END;
  END IF;

  v_audit_note := '[Super Admin Backfill ' ||
    CASE WHEN v_mark_delivered THEN 'Delivered' ELSE 'Dispatched' END ||
    ': ' || p_backfill_date::text || ' ' || left(v_time_str, 5) ||
    ' WAT (' || v_mode || ': ' || v_rider_name || ') by ' || v_actor_name ||
    CASE WHEN v_reason IS NOT NULL THEN ' — ' || v_reason ELSE '' END || ']';

  v_next_notes := CASE
    WHEN COALESCE(btrim(v_order.notes), '') = '' THEN v_audit_note
    ELSE btrim(v_order.notes) || ' ' || v_audit_note
  END;

  UPDATE public.orders
  SET
    status = CASE WHEN v_mark_delivered THEN 'delivered' ELSE 'processing' END,
    delivery_status = CASE WHEN v_mark_delivered THEN 'Delivered' ELSE 'In Transit' END,
    packaging_status = 'packaged',
    scheduled_delivery_date = p_backfill_date,
    rider_id = v_rider_id,
    rider_name = v_rider_name,
    rider_type = v_mode,
    third_party_provider = CASE WHEN v_mode = 'third_party' THEN v_rider_name ELSE NULL END,
    booked_fee = CASE WHEN v_mode = 'third_party' THEN v_booked_fee ELSE NULL END,
    fee_evidence_path = CASE
      WHEN v_mode = 'third_party' THEN COALESCE(v_evidence, fee_evidence_path)
      ELSE fee_evidence_path
    END,
    fee_verify_status = CASE
      WHEN v_mode = 'third_party' THEN
        CASE WHEN COALESCE(fee_verify_status, 'none') = 'verified' THEN 'verified' ELSE 'pending' END
      ELSE 'none'
    END,
    external_rider_status = NULL,
    external_rider_transferred_at = NULL,
    external_rider_transferred_by = NULL,
    external_rider_transfer_reason = NULL,
    external_rider_payout_amount = 0,
    external_rider_payout_status = NULL,
    packaged_at = v_packaged_ts,
    pickup_at = v_pickup_ts,
    delivered_at = v_delivered_ts,
    notes = v_next_notes,
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  v_effective_fee := public.resolve_effective_rider_delivery_fee(
    v_order.delivery_fee,
    v_order.base_delivery_fee,
    v_order.delivery_zone,
    v_order.delivery_address
  );

  IF v_mode = 'internal' THEN
    v_ledger_entry := jsonb_build_object(
      'order_ref', v_canonical,
      'rider_name', v_order.rider_name,
      'rider_user_id', v_order.rider_id,
      'rider_type', 'internal',
      'customer_name', v_order.customer_name,
      'address', v_order.delivery_address,
      'delivery_fee', v_effective_fee,
      'base_delivery_fee', GREATEST(COALESCE(v_order.base_delivery_fee, 0), v_effective_fee),
      'customer_delivery_fee', COALESCE(v_order.delivery_fee, 0),
      'delivery_zone', v_order.delivery_zone,
      'status', CASE WHEN v_mark_delivered THEN 'delivered' ELSE 'in_transit' END,
      'pickup_at', v_order.pickup_at,
      'delivered_at', v_order.delivered_at,
      'dispatch_date', p_backfill_date::text,
      'backfilled_by', v_actor_name
    );

    UPDATE public.app_settings
    SET
      value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(
        v_canonical,
        (COALESCE(value -> v_canonical, '{}'::jsonb) || v_ledger_entry)
      ),
      updated_at = now()
    WHERE key = 'rider_trip_ledger';
  ELSE
    UPDATE public.app_settings
    SET
      value = COALESCE(value, '{}'::jsonb) - v_canonical,
      updated_at = now()
    WHERE key = 'rider_trip_ledger';
  END IF;

  v_pipeline_entry := jsonb_strip_nulls(jsonb_build_object(
    'order_status', 'packaged',
    'delivery_status', CASE WHEN v_mark_delivered THEN 'delivered' ELSE 'in_transit' END,
    'packaged_at', to_char(v_order.packaged_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
    'packaged_by_name', COALESCE(NULLIF(btrim(COALESCE(v_order.packaged_by, '')), ''), 'PACKAGING TEAM'),
    'assigned_rider', v_order.rider_name,
    'assigned_rider_id', v_order.rider_id,
    'rider_type', v_mode,
    'booked_fee', v_order.booked_fee,
    'fee_evidence_path', v_order.fee_evidence_path,
    'pickup_at', to_char(v_order.pickup_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
    'delivered_at', CASE
      WHEN v_order.delivered_at IS NOT NULL THEN to_char(v_order.delivered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
      ELSE NULL
    END
  ));

  UPDATE public.app_settings
  SET
    value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(
      v_canonical,
      (CASE
        WHEN v_mark_delivered THEN COALESCE(value -> v_canonical, '{}'::jsonb)
        ELSE COALESCE(value -> v_canonical, '{}'::jsonb) - 'delivered_at'
      END) || v_pipeline_entry
    ),
    updated_at = now()
  WHERE key = 'order_pipeline_state';

  RETURN jsonb_build_object(
    'success', true,
    'order', row_to_json(v_order),
    'effective_rider_delivery_fee', v_effective_fee
  );
END;
$$;

-- Super Admin Only: Historical Backfill for External Third Party Handover & Payout
CREATE OR REPLACE FUNCTION public.backfill_complete_external_third_party_handover(
  p_order_ref         text,
  p_backfill_date     date,
  p_backfill_time     text    DEFAULT '18:00',
  p_actor_email       text    DEFAULT NULL,
  p_rider_name        text    DEFAULT NULL,
  p_rider_phone       text    DEFAULT NULL,
  p_handover_staff    text    DEFAULT NULL,
  p_payout_amount     numeric DEFAULT NULL,
  p_payout_method     text    DEFAULT 'cash',
  p_paid_by           text    DEFAULT NULL,
  p_rider_company     text    DEFAULT NULL,
  p_payout_ref        text    DEFAULT NULL,
  p_payout_proof_path text    DEFAULT NULL,
  p_notes             text    DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order         public.orders%ROWTYPE;
  v_canonical     text := trim(COALESCE(p_order_ref, ''));
  v_actor_email   text := lower(btrim(COALESCE(p_actor_email, '')));
  v_rider_name    text := NULLIF(trim(COALESCE(p_rider_name, '')), '');
  v_rider_phone   text := NULLIF(trim(COALESCE(p_rider_phone, '')), '');
  v_staff         text := NULLIF(trim(COALESCE(p_handover_staff, '')), '');
  v_paid_by       text;
  v_company       text := NULLIF(trim(COALESCE(p_rider_company, '')), '');
  v_method        text := lower(trim(COALESCE(p_payout_method, 'cash')));
  v_ref           text := NULLIF(trim(COALESCE(p_payout_ref, '')), '');
  v_notes_extra   text := NULLIF(trim(COALESCE(p_notes, '')), '');
  v_proof         text := NULL;
  v_raw_time      text := btrim(COALESCE(p_backfill_time, ''));
  v_time_str      text;
  v_today_lagos   date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_backfill_ts   timestamptz;
  v_transfer_ts   timestamptz;
  v_packaged_ts   timestamptz;
  v_customer_paid numeric := 0;
  v_payout        numeric := 0;
  v_payout_status text;
  v_payout_row    public.external_rider_payouts%ROWTYPE;
  v_audit_note    text;
  v_pipeline_entry jsonb;
BEGIN
  IF v_actor_email <> 'fivedigita@gmail.com' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'forbidden',
      'message', 'Only Root Super Admin can backfill External Third Party handovers.'
    );
  END IF;

  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  IF p_backfill_date IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_date', 'message', 'Historical backfill date is required');
  END IF;

  IF p_backfill_date > v_today_lagos THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'future_date_forbidden',
      'message', 'Backfill date cannot be in the future. Choose today or an earlier historical date.'
    );
  END IF;

  IF v_raw_time = '' THEN
    v_time_str := '18:00:00';
  ELSIF v_raw_time ~ '^\d{2}:\d{2}$' THEN
    v_time_str := v_raw_time || ':00';
  ELSIF v_raw_time ~ '^\d{2}:\d{2}:\d{2}$' THEN
    v_time_str := v_raw_time;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_time', 'message', 'Backfill time must be formatted as HH:MM');
  END IF;

  IF split_part(v_time_str, ':', 1)::int > 23 OR split_part(v_time_str, ':', 2)::int > 59 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_time', 'message', 'Backfill time is out of valid 24-hour bounds');
  END IF;

  IF v_rider_name IS NULL OR v_rider_phone IS NULL OR v_staff IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'missing_handover_fields',
      'message', 'External rider name, rider phone, and handover staff name are required'
    );
  END IF;

  v_paid_by := COALESCE(NULLIF(trim(COALESCE(p_paid_by, '')), ''), v_staff);

  SELECT * INTO v_order
    FROM public.orders
   WHERE UPPER(btrim(id)) = UPPER(v_canonical)
     AND deleted_at IS NULL
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  v_canonical := v_order.id;

  IF COALESCE(v_order.rider_type, '') <> 'external_third_party' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'not_external_third_party',
      'message', 'Order ' || v_canonical || ' has not been transferred to External Third Party'
    );
  END IF;

  IF lower(COALESCE(v_order.external_rider_status, '')) = 'collected'
     OR lower(COALESCE(v_order.external_rider_payout_status, '')) = 'paid'
     OR EXISTS (SELECT 1 FROM public.external_rider_payouts WHERE order_id = v_canonical) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'already_paid_out',
      'message', 'Order ' || v_canonical || ' has already been collected and paid out'
    );
  END IF;

  IF lower(COALESCE(v_order.status, '')) IN ('cancelled', 'refunded') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'invalid_order_status',
      'message', 'Cancelled or refunded orders cannot be paid out'
    );
  END IF;

  v_customer_paid := GREATEST(0, COALESCE(v_order.delivery_fee, 0));
  v_payout := COALESCE(p_payout_amount, v_customer_paid);

  IF v_payout < 0 OR v_payout > v_customer_paid THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'payout_exceeds_paid_fee',
      'message', format(
        'Payout amount (₦%s) cannot exceed the customer paid delivery fee (₦%s)',
        v_payout,
        v_customer_paid
      )
    );
  END IF;

  IF v_payout = 0 THEN
    IF v_method NOT IN ('none', 'cash', 'bank_transfer') THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_payout_method', 'message', 'Invalid payout method');
    END IF;
    v_method := 'none';
    v_payout_status := 'not_applicable';
  ELSE
    IF v_method NOT IN ('cash', 'bank_transfer') THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'invalid_payout_method',
        'message', 'Payout method must be cash or bank_transfer when paying out a delivery fee'
      );
    END IF;
    v_payout_status := 'paid';
  END IF;

  IF p_payout_proof_path IS NOT NULL
     AND trim(p_payout_proof_path) ~* '^(data:image/|https?://|/)' THEN
    v_proof := trim(p_payout_proof_path);
  END IF;

  v_backfill_ts := (p_backfill_date::text || ' ' || v_time_str)::timestamp AT TIME ZONE 'Africa/Lagos';
  v_transfer_ts := LEAST(COALESCE(v_order.external_rider_transferred_at, v_backfill_ts), v_backfill_ts);
  v_packaged_ts := LEAST(COALESCE(v_order.packaged_at, v_transfer_ts - interval '30 minutes'), v_transfer_ts);

  v_audit_note := '[Super Admin Backfill External 3P Handover: ' || p_backfill_date::text || ' ' || left(v_time_str, 5) ||
    ' WAT — ' || v_rider_name || ' (' || v_rider_phone || '), Payout ₦' || v_payout::text ||
    ' via ' || v_method || ', Staff: ' || v_staff ||
    CASE WHEN v_notes_extra IS NOT NULL THEN ', Note: ' || v_notes_extra ELSE '' END || ']';

  UPDATE public.orders
     SET status = 'delivered',
         delivery_status = 'Delivered',
         packaging_status = 'packaged',
         scheduled_delivery_date = p_backfill_date,
         packaged_at = v_packaged_ts,
         pickup_at = v_backfill_ts,
         delivered_at = v_backfill_ts,
         rider_name = 'External Rider: ' || v_rider_name,
         rider_id = NULL,
         third_party_provider = NULL,
         booked_fee = NULL,
         fee_verify_status = 'none',
         external_rider_transferred_at = v_transfer_ts,
         external_rider_status = 'collected',
         external_rider_name = v_rider_name,
         external_rider_phone = v_rider_phone,
         external_rider_company = v_company,
         external_rider_handover_staff = v_staff,
         external_rider_collected_at = v_backfill_ts,
         external_rider_payout_amount = v_payout,
         external_rider_payout_method = v_method,
         external_rider_payout_status = v_payout_status,
         external_rider_payout_ref = v_ref,
         external_rider_payout_proof_path = COALESCE(v_proof, external_rider_payout_proof_path),
         external_rider_paid_at = v_backfill_ts,
         external_rider_paid_by = v_paid_by,
         notes = trim(COALESCE(notes, '') || CASE WHEN COALESCE(trim(notes), '') = '' THEN '' ELSE ' ' END || v_audit_note),
         updated_at = now()
   WHERE id = v_canonical
   RETURNING * INTO v_order;

  INSERT INTO public.external_rider_payouts (
    order_id,
    customer_name,
    customer_phone,
    delivery_zone,
    customer_paid_delivery_fee,
    payout_amount,
    payout_method,
    payout_ref,
    payout_proof_path,
    rider_name,
    rider_phone,
    rider_company,
    handover_staff,
    transferred_by,
    paid_by,
    paid_at,
    created_at,
    notes
  )
  VALUES (
    v_canonical,
    v_order.customer_name,
    v_order.customer_phone,
    v_order.delivery_zone,
    v_customer_paid,
    v_payout,
    v_method,
    v_ref,
    v_proof,
    v_rider_name,
    v_rider_phone,
    v_company,
    v_staff,
    v_order.external_rider_transferred_by,
    v_paid_by,
    v_backfill_ts,
    v_backfill_ts,
    v_notes_extra
  )
  RETURNING * INTO v_payout_row;

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  UPDATE public.app_settings
     SET value = COALESCE(value, '{}'::jsonb) - v_canonical,
         updated_at = now()
   WHERE key = 'rider_trip_ledger';

  v_pipeline_entry := jsonb_build_object(
    'order_status', 'packaged',
    'delivery_status', 'delivered',
    'packaged_at', to_char(v_order.packaged_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
    'packaged_by_name', COALESCE(NULLIF(btrim(COALESCE(v_order.packaged_by, '')), ''), 'PACKAGING TEAM'),
    'assigned_rider', v_order.rider_name,
    'rider_type', 'external_third_party',
    'pickup_at', to_char(v_order.pickup_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
    'delivered_at', to_char(v_order.delivered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
  );

  UPDATE public.app_settings
     SET value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(
           v_canonical,
           (COALESCE(value -> v_canonical, '{}'::jsonb) - 'assigned_rider_id') || v_pipeline_entry
         ),
         updated_at = now()
   WHERE key = 'order_pipeline_state';

  RETURN jsonb_build_object(
    'success', true,
    'order', row_to_json(v_order),
    'payout', row_to_json(v_payout_row)
  );
END;
$$;

-- Backwards-compatible wrapper for direct delivered backfill callers
CREATE OR REPLACE FUNCTION public.backfill_assigned_order_delivered(
  p_order_ref             text,
  p_delivery_date         date,
  p_delivery_time         text    DEFAULT '18:00',
  p_actor_email           text    DEFAULT NULL,
  p_actor_name            text    DEFAULT 'Super Admin',
  p_reason                text    DEFAULT NULL,
  p_sync_scheduled_date   boolean DEFAULT true,
  p_rider_id              bigint  DEFAULT NULL,
  p_rider_name            text    DEFAULT NULL,
  p_rider_type            text    DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mode text := CASE
    WHEN lower(btrim(COALESCE(p_rider_type, ''))) = 'third_party' THEN 'third_party'
    ELSE 'internal'
  END;
BEGIN
  RETURN public.backfill_order_dispatch(
    p_order_ref => p_order_ref,
    p_backfill_date => p_delivery_date,
    p_backfill_time => p_delivery_time,
    p_dispatch_mode => v_mode,
    p_mark_delivered => true,
    p_actor_email => p_actor_email,
    p_actor_name => p_actor_name,
    p_reason => p_reason,
    p_rider_id => p_rider_id,
    p_rider_name => p_rider_name,
    p_booked_fee => NULL,
    p_fee_evidence_path => NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.backfill_order_dispatch(text, date, text, text, boolean, text, text, text, bigint, text, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.backfill_order_dispatch(text, date, text, text, boolean, text, text, text, bigint, text, numeric, text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.backfill_complete_external_third_party_handover(text, date, text, text, text, text, text, numeric, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.backfill_complete_external_third_party_handover(text, date, text, text, text, text, text, numeric, text, text, text, text, text, text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.backfill_assigned_order_delivered(text, date, text, text, text, text, boolean, bigint, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.backfill_assigned_order_delivered(text, date, text, text, text, text, boolean, bigint, text, text) TO anon, authenticated, service_role;
