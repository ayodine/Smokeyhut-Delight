-- Atomic rider payout disbursement RPC with row-level lock on app_settings('fleet_riders')
-- and immutable disbursement audit trail in app_settings('rider_payout_history').

CREATE OR REPLACE FUNCTION public.disburse_rider_payout(
  p_rider_user_id bigint,
  p_amount numeric DEFAULT NULL,
  p_disbursed_by text DEFAULT 'Admin'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_fleet jsonb;
  v_elem jsonb;
  v_found boolean := false;
  v_prev_paid numeric := 0;
  v_lifetime numeric := 0;
  v_disburse numeric := 0;
  v_next_paid numeric := 0;
  v_updated_rider jsonb := NULL;
  v_next_fleet jsonb := '[]'::jsonb;
  v_disbursed_by text := COALESCE(NULLIF(btrim(p_disbursed_by), ''), 'Admin');
  v_now timestamptz := now();
  v_history jsonb;
  v_history_entry jsonb;
BEGIN
  IF p_rider_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'invalid_rider_id',
      'message', 'Rider user ID is required'
    );
  END IF;

  SELECT value
    INTO v_fleet
    FROM public.app_settings
   WHERE key = 'fleet_riders'
     FOR UPDATE;

  IF v_fleet IS NULL OR jsonb_typeof(v_fleet) <> 'array' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'fleet_riders_missing',
      'message', 'Fleet riders ledger is not initialized'
    );
  END IF;

  FOR v_elem IN
    SELECT value FROM jsonb_array_elements(v_fleet)
  LOOP
    IF (v_elem->>'rider_user_id')::bigint = p_rider_user_id THEN
      v_found := true;
      v_prev_paid := COALESCE(NULLIF(v_elem->>'paid_total', '')::numeric, 0);
      v_lifetime := COALESCE(NULLIF(v_elem->>'lifetime_earnings', '')::numeric, 0);
      v_disburse := GREATEST(
        0,
        COALESCE(p_amount, COALESCE(NULLIF(v_elem->>'pending_payout', '')::numeric, 0))
      );
      -- Monotonic upward paid_total: clears outstanding balance if v_disburse > 0
      IF v_disburse > 0 THEN
        v_next_paid := GREATEST(v_prev_paid + v_disburse, v_lifetime);
      ELSE
        v_next_paid := v_prev_paid;
      END IF;

      v_updated_rider := v_elem
        || jsonb_build_object(
          'paid_total', v_next_paid,
          'pending_payout', 0,
          'net_balance', 0,
          'last_disbursed_at', to_jsonb(v_now),
          'last_disbursed_by', to_jsonb(v_disbursed_by)
        );
      v_next_fleet := v_next_fleet || jsonb_build_array(v_updated_rider);
    ELSE
      v_next_fleet := v_next_fleet || jsonb_build_array(v_elem);
    END IF;
  END LOOP;

  IF NOT v_found THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'rider_not_found',
      'message', format('Rider profile %s not found', p_rider_user_id)
    );
  END IF;

  UPDATE public.app_settings
     SET value = v_next_fleet,
         updated_at = v_now
   WHERE key = 'fleet_riders';

  v_history_entry := jsonb_build_object(
    'id', 'PAYOUT-' || extract(epoch from v_now)::bigint || '-' || p_rider_user_id,
    'rider_user_id', p_rider_user_id,
    'rider_name', COALESCE(v_updated_rider->>'rider_name', 'Rider'),
    'amount_disbursed', v_disburse,
    'prev_paid_total', v_prev_paid,
    'new_paid_total', v_next_paid,
    'disbursed_by', v_disbursed_by,
    'disbursed_at', v_now
  );

  SELECT value
    INTO v_history
    FROM public.app_settings
   WHERE key = 'rider_payout_history'
     FOR UPDATE;

  IF v_history IS NULL OR jsonb_typeof(v_history) <> 'array' THEN
    v_history := '[]'::jsonb;
  END IF;

  INSERT INTO public.app_settings (key, value, updated_at)
  VALUES ('rider_payout_history', jsonb_build_array(v_history_entry) || v_history, v_now)
  ON CONFLICT (key) DO UPDATE
    SET value = jsonb_build_array(v_history_entry) || v_history,
        updated_at = v_now;

  RETURN jsonb_build_object(
    'success', true,
    'rider', v_updated_rider,
    'fleet_riders', v_next_fleet,
    'disbursed_amount', v_disburse
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.disburse_rider_payout(bigint, numeric, text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
