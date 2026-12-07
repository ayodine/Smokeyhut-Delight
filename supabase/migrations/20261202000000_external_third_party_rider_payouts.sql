-- Migration: 20261202000000_external_third_party_rider_payouts.sql
-- Purpose:
--   1. Add External Third Party columns to public.orders for customer-arranged riders
--      who receive the customer's paid delivery fee upon collection at Smokey Hut.
--   2. Create immutable public.external_rider_payouts audit ledger (UNIQUE order_id,
--      check constraint preventing overpayment, RLS blocking direct client writes).
--   3. Add atomic SECURITY DEFINER RPCs:
--      - transfer_order_to_external_third_party
--      - complete_external_third_party_handover
--      - revert_external_third_party_transfer
--      - convert_order_to_store_pickup (for N0 free-delivery orders)
--   4. Harden assign_order_rider so paid external_third_party orders cannot be
--      reassigned and uncollected transfers clear external metadata cleanly.

-- 1. Extend public.orders with nullable external third-party tracking columns
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS external_rider_status text,
  ADD COLUMN IF NOT EXISTS external_rider_transferred_at timestamptz,
  ADD COLUMN IF NOT EXISTS external_rider_transferred_by text,
  ADD COLUMN IF NOT EXISTS external_rider_transfer_reason text,
  ADD COLUMN IF NOT EXISTS external_rider_name text,
  ADD COLUMN IF NOT EXISTS external_rider_phone text,
  ADD COLUMN IF NOT EXISTS external_rider_company text,
  ADD COLUMN IF NOT EXISTS external_rider_handover_staff text,
  ADD COLUMN IF NOT EXISTS external_rider_collected_at timestamptz,
  ADD COLUMN IF NOT EXISTS external_rider_payout_amount numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS external_rider_payout_method text,
  ADD COLUMN IF NOT EXISTS external_rider_payout_status text,
  ADD COLUMN IF NOT EXISTS external_rider_payout_ref text,
  ADD COLUMN IF NOT EXISTS external_rider_payout_proof_path text,
  ADD COLUMN IF NOT EXISTS external_rider_paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS external_rider_paid_by text;

CREATE INDEX IF NOT EXISTS idx_orders_external_third_party
  ON public.orders (rider_type, external_rider_status, created_at DESC)
  WHERE rider_type = 'external_third_party';

-- 2. Immutable External Rider Payouts Audit Table
CREATE TABLE IF NOT EXISTS public.external_rider_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id text NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_name text,
  customer_phone text,
  delivery_zone text,
  customer_paid_delivery_fee numeric NOT NULL DEFAULT 0,
  payout_amount numeric NOT NULL DEFAULT 0
    CHECK (payout_amount >= 0 AND payout_amount <= customer_paid_delivery_fee),
  payout_method text NOT NULL
    CHECK (payout_method IN ('cash', 'bank_transfer', 'none')),
  payout_ref text,
  payout_proof_path text,
  rider_name text NOT NULL,
  rider_phone text NOT NULL,
  rider_company text,
  handover_staff text NOT NULL,
  transferred_by text,
  paid_by text NOT NULL,
  paid_at timestamptz NOT NULL DEFAULT now(),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.external_rider_payouts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.external_rider_payouts FROM anon, authenticated;
GRANT SELECT ON TABLE public.external_rider_payouts TO anon, authenticated;

DROP POLICY IF EXISTS "Allow read external_rider_payouts" ON public.external_rider_payouts;
CREATE POLICY "Allow read external_rider_payouts"
  ON public.external_rider_payouts
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 3. Transfer a paid-delivery order to External Third Party (Customer's Own Rider)
CREATE OR REPLACE FUNCTION public.transfer_order_to_external_third_party(
  p_order_ref text,
  p_transferred_by text DEFAULT 'Operations Staff',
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
  v_staff text := COALESCE(NULLIF(trim(COALESCE(p_transferred_by, '')), ''), 'Operations Staff');
  v_reason text := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_customer_paid numeric := 0;
  v_payout_exists boolean := false;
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
      'message', 'Delivered, cancelled, or refunded orders cannot be transferred to External Third Party'
    );
  END IF;

  IF lower(COALESCE(v_order.delivery_zone, '')) ~ 'pickup'
     OR lower(COALESCE(v_order.delivery_address, '')) ~ 'store\s*pickup|counter\s*pickup'
     OR lower(COALESCE(v_order.delivery_status, '')) IN ('ready for pickup', 'ready_for_pickup', 'collected') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'already_store_pickup',
      'message', 'Store pickup orders should remain at Store Pickup Counter'
    );
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.external_rider_payouts WHERE order_id = v_canonical
  ) INTO v_payout_exists;

  IF v_payout_exists OR lower(COALESCE(v_order.external_rider_payout_status, '')) = 'paid' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'already_paid_out',
      'message', 'Order ' || v_canonical || ' has already been paid out to an external rider'
    );
  END IF;

  v_customer_paid := GREATEST(0, COALESCE(v_order.delivery_fee, 0));
  IF v_customer_paid <= 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'free_delivery_use_store_pickup',
      'message', 'Customer paid ₦0 delivery on this order (Free Delivery). Convert the order to Store Pickup instead so their rider collects with ₦0 payout.'
    );
  END IF;

  v_audit_note := '[Transferred to External Third Party by ' || v_staff ||
    CASE WHEN v_reason IS NOT NULL THEN ': ' || v_reason ELSE '' END || ']';

  UPDATE public.orders
     SET packaging_status = CASE
           WHEN lower(COALESCE(packaging_status, '')) IN ('packaged', 'dispatched') THEN packaging_status
           ELSE 'packaged'
         END,
         packaged_at = COALESCE(packaged_at, now()),
         delivery_status = 'External Rider Pickup',
         rider_type = 'external_third_party',
         rider_name = 'External Third Party (Awaiting Rider)',
         rider_id = NULL,
         third_party_provider = NULL,
         booked_fee = NULL,
         fee_verify_status = 'none',
         pickup_at = NULL,
         external_rider_status = 'awaiting_collection',
         external_rider_transferred_at = COALESCE(external_rider_transferred_at, now()),
         external_rider_transferred_by = v_staff,
         external_rider_transfer_reason = COALESCE(v_reason, external_rider_transfer_reason),
         external_rider_payout_amount = v_customer_paid,
         external_rider_payout_status = 'pending',
         external_rider_payout_method = NULL,
         external_rider_payout_ref = NULL,
         external_rider_payout_proof_path = NULL,
         external_rider_paid_at = NULL,
         external_rider_paid_by = NULL,
         notes = trim(COALESCE(notes, '') || CASE WHEN COALESCE(trim(notes), '') = '' THEN '' ELSE ' ' END || v_audit_note),
         updated_at = now()
   WHERE id = v_canonical
   RETURNING * INTO v_order;

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  UPDATE public.app_settings
     SET value = COALESCE(value, '{}'::jsonb) - v_canonical,
         updated_at = now()
   WHERE key = 'rider_trip_ledger';

  RETURN jsonb_build_object(
    'success', true,
    'order', row_to_json(v_order),
    'payout_amount', v_customer_paid
  );
END;
$$;

-- 4. Complete External Third Party Handover & Payout to Customer's Rider
CREATE OR REPLACE FUNCTION public.complete_external_third_party_handover(
  p_order_ref text,
  p_rider_name text,
  p_rider_phone text,
  p_handover_staff text,
  p_payout_amount numeric DEFAULT NULL,
  p_payout_method text DEFAULT 'cash',
  p_paid_by text DEFAULT NULL,
  p_rider_company text DEFAULT NULL,
  p_payout_ref text DEFAULT NULL,
  p_payout_proof_path text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text := trim(COALESCE(p_order_ref, ''));
  v_rider_name text := NULLIF(trim(COALESCE(p_rider_name, '')), '');
  v_rider_phone text := NULLIF(trim(COALESCE(p_rider_phone, '')), '');
  v_staff text := NULLIF(trim(COALESCE(p_handover_staff, '')), '');
  v_paid_by text;
  v_company text := NULLIF(trim(COALESCE(p_rider_company, '')), '');
  v_method text := lower(trim(COALESCE(p_payout_method, 'cash')));
  v_ref text := NULLIF(trim(COALESCE(p_payout_ref, '')), '');
  v_notes_extra text := NULLIF(trim(COALESCE(p_notes, '')), '');
  v_proof text := NULL;
  v_customer_paid numeric := 0;
  v_payout numeric := 0;
  v_payout_status text;
  v_payout_row public.external_rider_payouts%ROWTYPE;
  v_audit_note text;
BEGIN
  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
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

  v_audit_note := '[External 3P Handover: ' || v_rider_name || ' (' || v_rider_phone || '), Payout ₦' ||
    v_payout::text || ' via ' || v_method || ', Staff: ' || v_staff ||
    CASE WHEN v_notes_extra IS NOT NULL THEN ', Note: ' || v_notes_extra ELSE '' END || ']';

  UPDATE public.orders
     SET status = 'delivered',
         delivery_status = 'Delivered',
         packaging_status = 'packaged',
         packaged_at = COALESCE(packaged_at, now()),
         pickup_at = COALESCE(pickup_at, now()),
         delivered_at = COALESCE(delivered_at, now()),
         rider_name = 'External Rider: ' || v_rider_name,
         rider_id = NULL,
         third_party_provider = NULL,
         booked_fee = NULL,
         fee_verify_status = 'none',
         external_rider_status = 'collected',
         external_rider_name = v_rider_name,
         external_rider_phone = v_rider_phone,
         external_rider_company = v_company,
         external_rider_handover_staff = v_staff,
         external_rider_collected_at = now(),
         external_rider_payout_amount = v_payout,
         external_rider_payout_method = v_method,
         external_rider_payout_status = v_payout_status,
         external_rider_payout_ref = v_ref,
         external_rider_payout_proof_path = COALESCE(v_proof, external_rider_payout_proof_path),
         external_rider_paid_at = now(),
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
    now(),
    v_notes_extra
  )
  RETURNING * INTO v_payout_row;

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  UPDATE public.app_settings
     SET value = COALESCE(value, '{}'::jsonb) - v_canonical,
         updated_at = now()
   WHERE key = 'rider_trip_ledger';

  RETURN jsonb_build_object(
    'success', true,
    'order', row_to_json(v_order),
    'payout', row_to_json(v_payout_row)
  );
END;
$$;

-- 5. Revert uncollected External Third Party transfer back to Dispatch Board
CREATE OR REPLACE FUNCTION public.revert_external_third_party_transfer(
  p_order_ref text,
  p_reverted_by text DEFAULT 'Operations Staff',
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
  v_staff text := COALESCE(NULLIF(trim(COALESCE(p_reverted_by, '')), ''), 'Operations Staff');
  v_reason text := NULLIF(trim(COALESCE(p_reason, '')), '');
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

  IF COALESCE(v_order.rider_type, '') <> 'external_third_party' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'not_external_third_party',
      'message', 'Order ' || v_canonical || ' is not in External Third Party queue'
    );
  END IF;

  IF lower(COALESCE(v_order.external_rider_status, '')) = 'collected'
     OR lower(COALESCE(v_order.external_rider_payout_status, '')) = 'paid'
     OR EXISTS (SELECT 1 FROM public.external_rider_payouts WHERE order_id = v_canonical) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'already_paid_out',
      'message', 'Cannot revert an order that has already been collected and paid out'
    );
  END IF;

  v_audit_note := '[Reverted from External Third Party to Dispatch Board by ' || v_staff ||
    CASE WHEN v_reason IS NOT NULL THEN ': ' || v_reason ELSE '' END || ']';

  UPDATE public.orders
     SET packaging_status = 'packaged',
         delivery_status = 'Ready for Dispatch',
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

-- 6. Convert Free-Delivery (N0 paid) order to Store Pickup Counter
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
      'message', 'Delivered, cancelled, or refunded orders cannot be converted to Store Pickup'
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

  IF COALESCE(v_order.delivery_fee, 0) > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'paid_delivery_use_external_third_party',
      'message', format(
        'Customer paid ₦%s delivery fee on this order. Transfer it to External Third Party instead so their rider receives the paid fee.',
        v_order.delivery_fee
      )
    );
  END IF;

  v_next_delivery_status := CASE
    WHEN lower(COALESCE(v_order.packaging_status, '')) IN ('packaged', 'dispatched') THEN 'Ready for Pickup'
    ELSE 'In Packaging Queue'
  END;

  v_audit_note := '[Converted to Store Pickup by ' || v_staff ||
    ' — original zone: ' || COALESCE(NULLIF(trim(COALESCE(v_order.delivery_zone, '')), ''), 'N/A') ||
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

-- 7. Harden assign_order_rider so paid External Third Party orders cannot be reassigned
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
  v_effective_fee numeric;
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

  IF COALESCE(v_order.rider_type, '') = 'external_third_party'
     AND (
       lower(COALESCE(v_order.external_rider_status, '')) = 'collected'
       OR lower(COALESCE(v_order.external_rider_payout_status, '')) = 'paid'
       OR EXISTS (SELECT 1 FROM public.external_rider_payouts WHERE order_id = v_canonical)
     ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'already_collected_external_rider',
      'message', 'Order ' || v_canonical || ' was already collected and paid out via External Third Party'
    );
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
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  v_effective_fee := public.resolve_effective_rider_delivery_fee(
    v_order.delivery_fee,
    v_order.base_delivery_fee,
    v_order.delivery_zone,
    v_order.delivery_address
  );

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  IF v_rider_type = 'internal' THEN
    v_ledger_entry := jsonb_build_object(
      'order_ref', v_canonical,
      'rider_name', v_order.rider_name,
      'rider_user_id', COALESCE(p_rider_id, v_order.rider_id),
      'rider_type', 'internal',
      'customer_name', v_order.customer_name,
      'address', v_order.delivery_address,
      'delivery_fee', v_effective_fee,
      'base_delivery_fee', GREATEST(COALESCE(v_order.base_delivery_fee, 0), v_effective_fee),
      'customer_delivery_fee', COALESCE(v_order.delivery_fee, 0),
      'delivery_zone', v_order.delivery_zone,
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
  ELSE
    UPDATE public.app_settings
    SET
      value = COALESCE(value, '{}'::jsonb) - v_canonical,
      updated_at = now()
    WHERE key = 'rider_trip_ledger';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'order', row_to_json(v_order),
    'effective_rider_delivery_fee', v_effective_fee
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.transfer_order_to_external_third_party(text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.complete_external_third_party_handover(text, text, text, text, numeric, text, text, text, text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.revert_external_third_party_transfer(text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.convert_order_to_store_pickup(text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assign_order_rider(text, text, text, bigint, numeric, text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
