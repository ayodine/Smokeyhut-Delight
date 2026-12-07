-- Allow transferring any eligible delivery order (paid or free) to Store Pickup Counter.
-- Preserves order total, zeros rider/delivery fees on the order row, clears rider ledger,
-- and records original zone, address, paid delivery fee, and operator reason in orders.notes.

CREATE OR REPLACE FUNCTION public.convert_order_to_store_pickup(
  p_order_ref text,
  p_converted_by text DEFAULT 'Operations Staff',
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text := trim(COALESCE(p_order_ref, ''));
  v_staff text := COALESCE(NULLIF(trim(COALESCE(p_converted_by, '')), ''), 'Operations Staff');
  v_reason text := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_next_delivery_status text;
  v_audit_note text;
BEGIN
  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  SELECT * INTO v_order
    FROM public.orders
   WHERE UPPER(btrim(id)) = UPPER(v_canonical)
     AND deleted_at IS NULL
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  v_canonical := v_order.id;

  IF lower(COALESCE(v_order.status, '')) IN ('delivered', 'cancelled', 'refunded')
     OR lower(COALESCE(v_order.delivery_status, '')) = 'delivered' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'invalid_order_status',
      'message', 'Delivered, cancelled, or refunded orders cannot be transferred to Store Pickup'
    );
  END IF;

  IF lower(COALESCE(v_order.delivery_zone, '')) = 'store pickup'
     OR lower(COALESCE(v_order.delivery_status, '')) IN ('ready for pickup', 'ready_for_pickup', 'collected') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'already_store_pickup',
      'message', 'Order ' || v_canonical || ' is already a Store Pickup order'
    );
  END IF;

  IF EXISTS (SELECT 1 FROM public.external_rider_payouts WHERE order_id = v_canonical)
     OR lower(COALESCE(v_order.external_rider_payout_status, '')) = 'paid' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'already_paid_out',
      'message', 'Order ' || v_canonical || ' has already been paid out to an external rider'
    );
  END IF;

  v_next_delivery_status := CASE
    WHEN lower(COALESCE(v_order.packaging_status, '')) IN ('packaged', 'dispatched') THEN 'Ready for Pickup'
    ELSE 'In Packaging Queue'
  END;

  v_audit_note := '[Transferred to Store Pickup by ' || v_staff ||
    ' — original zone: ' || COALESCE(NULLIF(trim(COALESCE(v_order.delivery_zone, '')), ''), 'N/A') ||
    CASE WHEN COALESCE(v_order.delivery_fee, 0) > 0 THEN ', original paid delivery fee: ₦' || v_order.delivery_fee::text ELSE '' END ||
    ', address: ' || COALESCE(NULLIF(trim(COALESCE(v_order.delivery_address, '')), ''), 'N/A') ||
    CASE WHEN v_reason IS NOT NULL THEN ', reason: ' || v_reason ELSE '' END || ']';

  UPDATE public.orders
     SET delivery_zone = 'Store Pickup',
         delivery_address = 'Store Pickup Counter',
         base_delivery_fee = 0,
         delivery_fee = 0,
         rider_type = 'internal',
         rider_name = NULL,
         rider_id = NULL,
         third_party_provider = NULL,
         booked_fee = NULL,
         fee_verify_status = 'none',
         pickup_at = NULL,
         external_rider_status = NULL,
         external_rider_transferred_at = NULL,
         external_rider_transferred_by = NULL,
         external_rider_transfer_reason = NULL,
         external_rider_name = NULL,
         external_rider_phone = NULL,
         external_rider_company = NULL,
         external_rider_handover_staff = NULL,
         external_rider_collected_at = NULL,
         external_rider_payout_amount = 0,
         external_rider_payout_method = NULL,
         external_rider_payout_status = NULL,
         external_rider_payout_ref = NULL,
         external_rider_payout_proof_path = NULL,
         external_rider_paid_at = NULL,
         external_rider_paid_by = NULL,
         delivery_status = v_next_delivery_status,
         notes = trim(COALESCE(notes, '') || CASE WHEN COALESCE(trim(notes), '') = '' THEN '' ELSE ' ' END || v_audit_note),
         updated_at = now()
   WHERE id = v_canonical
   RETURNING * INTO v_order;

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  UPDATE public.app_settings
     SET value = COALESCE(value, '{}'::jsonb) - v_canonical,
         updated_at = now()
   WHERE key = 'rider_trip_ledger';

  RETURN jsonb_build_object('success', true, 'order', row_to_json(v_order));
END;
$$;

GRANT EXECUTE ON FUNCTION public.convert_order_to_store_pickup(text, text, text) TO anon, authenticated, service_role;
