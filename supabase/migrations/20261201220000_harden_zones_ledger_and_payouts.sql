-- Comprehensive hardening of delivery_zones/delivery_areas integrity,
-- server-authoritative rider_trip_ledger protection & 3PL isolation,
-- authoritative disburse_rider_payout calculation, and safe ledger reconciliation.

-- 1. Deduplicate delivery_areas, remove empty orphan delivery_zones,
--    enforce case-insensitive uniqueness, and auto-bump storefront_cache_version.
DELETE FROM public.delivery_areas
WHERE id IN (122, 123, 142);

DELETE FROM public.delivery_zones dz
WHERE dz.id IN (22, 23, 24)
  AND NOT EXISTS (
    SELECT 1 FROM public.delivery_areas da WHERE da.zone_id = dz.id
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_areas_unique_norm_name
  ON public.delivery_areas (lower(btrim(name)));

CREATE OR REPLACE FUNCTION public.trg_bump_storefront_cache_on_zone_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.app_settings
  SET value = to_jsonb((COALESCE(NULLIF(value #>> '{}', ''), '1')::int + 1)::text),
      updated_at = now()
  WHERE key = 'storefront_cache_version';
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_delivery_zones_bump_cache ON public.delivery_zones;
CREATE TRIGGER trg_delivery_zones_bump_cache
  AFTER INSERT OR UPDATE OR DELETE ON public.delivery_zones
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.trg_bump_storefront_cache_on_zone_change();

DROP TRIGGER IF EXISTS trg_delivery_areas_bump_cache ON public.delivery_areas;
CREATE TRIGGER trg_delivery_areas_bump_cache
  AFTER INSERT OR UPDATE OR DELETE ON public.delivery_areas
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.trg_bump_storefront_cache_on_zone_change();

-- 2. Server-side protection trigger on app_settings:
--    Blocks direct PostgREST client overwrites of rider_trip_ledger & rider_payout_history,
--    and preserves monotonic paid_total on client fleet_riders updates.
CREATE OR REPLACE FUNCTION public.trg_protect_rider_ledger_settings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_allow text := COALESCE(current_setting('app.allow_protected_settings_write', true), '');
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF v_allow = 'true' THEN
    RETURN NEW;
  END IF;

  IF current_user IN ('anon', 'authenticated') OR v_jwt_role IN ('anon', 'authenticated') THEN
    IF NEW.key IN ('rider_trip_ledger', 'rider_payout_history') THEN
      RAISE EXCEPTION 'Direct client writes to % are disabled; use atomic lifecycle RPCs.', NEW.key
        USING ERRCODE = '42501';
    END IF;

    IF NEW.key = 'fleet_riders'
       AND TG_OP = 'UPDATE'
       AND OLD.value IS NOT NULL
       AND NEW.value IS NOT NULL
       AND jsonb_typeof(OLD.value) = 'array'
       AND jsonb_typeof(NEW.value) = 'array' THEN
      SELECT COALESCE(
        jsonb_agg(
          CASE
            WHEN old_elem.elem IS NOT NULL THEN
              new_elem.elem || jsonb_build_object(
                'paid_total',
                GREATEST(
                  COALESCE(NULLIF(old_elem.elem->>'paid_total', '')::numeric, 0),
                  COALESCE(NULLIF(new_elem.elem->>'paid_total', '')::numeric, 0)
                )
              )
            ELSE new_elem.elem
          END
        ),
        '[]'::jsonb
      )
      INTO NEW.value
      FROM jsonb_array_elements(NEW.value) AS new_elem(elem)
      LEFT JOIN LATERAL (
        SELECT oe.elem
        FROM jsonb_array_elements(OLD.value) AS oe(elem)
        WHERE NULLIF(btrim(COALESCE(oe.elem->>'rider_user_id', '')), '') IS NOT NULL
          AND (oe.elem->>'rider_user_id') = (new_elem.elem->>'rider_user_id')
        LIMIT 1
      ) old_elem ON true;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_rider_ledger_settings ON public.app_settings;
CREATE TRIGGER trg_protect_rider_ledger_settings
  BEFORE INSERT OR UPDATE ON public.app_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_protect_rider_ledger_settings();

-- 3. Harden all 7 atomic order lifecycle RPCs:
--    * Authorize protected app_settings writes inside transaction
--    * Strictly isolate internal riders in rider_trip_ledger (remove 3PL entries)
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
    -- Ensure third-party courier trips never linger in the in-house rider trip ledger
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

CREATE OR REPLACE FUNCTION public.accept_order_delivery(p_order_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text;
  v_effective_fee numeric;
  v_ledger_entry jsonb;
BEGIN
  v_canonical := trim(COALESCE(p_order_ref, ''));
  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order not found');
  END IF;

  UPDATE public.orders
  SET
    delivery_status = CASE
      WHEN lower(COALESCE(delivery_status, '')) = 'delivered' THEN delivery_status
      ELSE 'In Transit'
    END,
    packaging_status = 'packaged',
    pickup_at = COALESCE(pickup_at, now()),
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

  IF COALESCE(v_order.rider_type, 'internal') = 'internal'
     AND NULLIF(trim(COALESCE(v_order.rider_name, '')), '') IS NOT NULL
     AND lower(trim(v_order.rider_name)) <> 'unassigned' THEN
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
      'status', CASE
        WHEN lower(COALESCE(v_order.delivery_status, '')) = 'delivered' THEN 'delivered'
        ELSE 'in_transit'
      END,
      'pickup_at', v_order.pickup_at,
      'dispatch_date', COALESCE(to_char(v_order.pickup_at, 'YYYY-MM-DD'), to_char(now(), 'YYYY-MM-DD'))
    );

    UPDATE public.app_settings
    SET
      value = COALESCE(value, '{}'::jsonb) || jsonb_build_object(v_canonical, COALESCE(value->v_canonical, '{}'::jsonb) || v_ledger_entry),
      updated_at = now()
    WHERE key = 'rider_trip_ledger';
  ELSIF COALESCE(v_order.rider_type, 'internal') = 'third_party' THEN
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

CREATE OR REPLACE FUNCTION public.confirm_rider_collection(p_order_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text;
  v_effective_fee numeric;
  v_ledger_entry jsonb;
BEGIN
  v_canonical := trim(p_order_ref);
  IF v_canonical IS NULL OR v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  IF v_order.rider_name IS NULL OR v_order.rider_name = '' OR v_order.rider_name = 'Unassigned' THEN
    RETURN jsonb_build_object('success', false, 'error', 'unassigned', 'message', 'Cannot dispatch: No driver assigned');
  END IF;

  v_effective_fee := public.resolve_effective_rider_delivery_fee(
    v_order.delivery_fee,
    v_order.base_delivery_fee,
    v_order.delivery_zone,
    v_order.delivery_address
  );

  IF lower(COALESCE(v_order.delivery_status, '')) IN ('in transit', 'delivered') THEN
    RETURN jsonb_build_object(
      'success', true,
      'order', row_to_json(v_order),
      'already_collected', true,
      'effective_rider_delivery_fee', v_effective_fee
    );
  END IF;

  UPDATE public.orders
  SET
    delivery_status = 'In Transit',
    packaging_status = 'packaged',
    pickup_at = COALESCE(pickup_at, now()),
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  IF COALESCE(v_order.rider_type, 'internal') = 'internal' THEN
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
      'status', 'in_transit',
      'pickup_at', v_order.pickup_at,
      'dispatch_date', COALESCE(to_char(v_order.pickup_at, 'YYYY-MM-DD'), to_char(now(), 'YYYY-MM-DD'))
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

CREATE OR REPLACE FUNCTION public.mark_order_delivered(p_order_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text;
  v_effective_fee numeric;
  v_ledger_entry jsonb;
BEGIN
  v_canonical := trim(p_order_ref);
  IF v_canonical IS NULL OR v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  v_effective_fee := public.resolve_effective_rider_delivery_fee(
    v_order.delivery_fee,
    v_order.base_delivery_fee,
    v_order.delivery_zone,
    v_order.delivery_address
  );

  IF lower(COALESCE(v_order.delivery_status, '')) = 'delivered' AND lower(COALESCE(v_order.status, '')) = 'delivered' THEN
    RETURN jsonb_build_object(
      'success', true,
      'order', row_to_json(v_order),
      'already_delivered', true,
      'effective_rider_delivery_fee', v_effective_fee
    );
  END IF;

  UPDATE public.orders
  SET
    delivery_status = 'Delivered',
    status = 'delivered',
    packaging_status = 'packaged',
    delivered_at = COALESCE(delivered_at, now()),
    pickup_at = COALESCE(pickup_at, now()),
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  IF COALESCE(v_order.rider_type, 'internal') = 'internal' THEN
    v_ledger_entry := jsonb_build_object(
      'order_ref', v_canonical,
      'rider_name', COALESCE(v_order.rider_name, 'Rider'),
      'rider_user_id', v_order.rider_id,
      'rider_type', 'internal',
      'customer_name', v_order.customer_name,
      'address', v_order.delivery_address,
      'delivery_fee', v_effective_fee,
      'base_delivery_fee', GREATEST(COALESCE(v_order.base_delivery_fee, 0), v_effective_fee),
      'customer_delivery_fee', COALESCE(v_order.delivery_fee, 0),
      'delivery_zone', v_order.delivery_zone,
      'status', 'delivered',
      'delivered_at', v_order.delivered_at,
      'pickup_at', v_order.pickup_at,
      'dispatch_date', COALESCE(to_char(v_order.delivered_at, 'YYYY-MM-DD'), to_char(now(), 'YYYY-MM-DD'))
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

CREATE OR REPLACE FUNCTION public.verify_and_complete_delivery(
  p_order_ref       text,
  p_pin             text DEFAULT NULL,
  p_verified_by     text DEFAULT NULL,
  p_override_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order         public.orders%ROWTYPE;
  v_canonical     text := trim(COALESCE(p_order_ref, ''));
  v_clean_pin     text := regexp_replace(COALESCE(p_pin, ''), '\D', '', 'g');
  v_override      text := NULLIF(trim(COALESCE(p_override_reason, '')), '');
  v_effective_fee numeric;
  v_ledger_entry  jsonb;
BEGIN
  IF v_canonical = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_id', 'message', 'Order reference required');
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE UPPER(TRIM(id)) = UPPER(v_canonical)
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order ' || v_canonical || ' not found');
  END IF;

  v_canonical := v_order.id;

  v_effective_fee := public.resolve_effective_rider_delivery_fee(
    v_order.delivery_fee,
    v_order.base_delivery_fee,
    v_order.delivery_zone,
    v_order.delivery_address
  );

  IF lower(COALESCE(v_order.delivery_status, '')) = 'delivered'
     AND lower(COALESCE(v_order.status, '')) = 'delivered' THEN
    RETURN jsonb_build_object(
      'success', true,
      'order', row_to_json(v_order),
      'already_delivered', true,
      'effective_rider_delivery_fee', v_effective_fee
    );
  END IF;

  IF v_order.delivery_pin IS NOT NULL AND trim(v_order.delivery_pin) != '' AND v_override IS NULL THEN
    IF v_clean_pin = '' OR length(v_clean_pin) != 4 OR v_clean_pin != trim(v_order.delivery_pin) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'invalid_pin',
        'message', 'Invalid customer delivery PIN. Ask the customer for their 4-digit PIN before completing delivery.'
      );
    END IF;
  END IF;

  UPDATE public.orders
  SET
    delivery_status = 'Delivered',
    status = 'delivered',
    packaging_status = 'packaged',
    delivered_at = COALESCE(delivered_at, now()),
    pickup_at = COALESCE(pickup_at, now()),
    delivery_pin_verified_at = now(),
    delivery_pin_verified_by = COALESCE(NULLIF(trim(p_verified_by), ''), v_order.rider_name, 'Rider'),
    delivery_pin_override_reason = v_override,
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  IF COALESCE(v_order.rider_type, 'internal') = 'internal' THEN
    v_ledger_entry := jsonb_build_object(
      'order_ref', v_canonical,
      'rider_name', COALESCE(v_order.rider_name, 'Rider'),
      'rider_user_id', v_order.rider_id,
      'rider_type', 'internal',
      'customer_name', v_order.customer_name,
      'address', v_order.delivery_address,
      'delivery_fee', v_effective_fee,
      'base_delivery_fee', GREATEST(COALESCE(v_order.base_delivery_fee, 0), v_effective_fee),
      'customer_delivery_fee', COALESCE(v_order.delivery_fee, 0),
      'delivery_zone', v_order.delivery_zone,
      'status', 'delivered',
      'delivered_at', v_order.delivered_at,
      'pickup_at', v_order.pickup_at,
      'dispatch_date', COALESCE(to_char(v_order.delivered_at, 'YYYY-MM-DD'), to_char(now(), 'YYYY-MM-DD'))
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

CREATE OR REPLACE FUNCTION public.decline_order_delivery(p_order_ref text, p_reason text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_canonical text;
  v_notes text;
BEGIN
  v_canonical := trim(p_order_ref);
  SELECT * INTO v_order FROM public.orders WHERE id = v_canonical FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found', 'message', 'Order not found');
  END IF;

  v_notes := COALESCE(v_order.notes, '');
  IF p_reason IS NOT NULL AND trim(p_reason) != '' THEN
    v_notes := trim(v_notes || ' [Declined by rider: ' || trim(p_reason) || ']');
  END IF;

  UPDATE public.orders
  SET
    delivery_status = 'Ready for Dispatch',
    rider_name = NULL,
    rider_id = NULL,
    pickup_at = NULL,
    notes = v_notes,
    updated_at = now()
  WHERE id = v_canonical
  RETURNING * INTO v_order;

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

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

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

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

GRANT EXECUTE ON FUNCTION public.accept_order_delivery(text) TO anon, authenticated, service_role;

-- 4. Authoritative disburse_rider_payout RPC:
--    Locks both fleet_riders & rider_trip_ledger, recomputes lifetime_earnings & pending_payout
--    server-side from delivered internal ledger trips + archived_lifetime_earnings,
--    validates disbursement > 0, caps to pending, and records immutable audit entry.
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
  v_ledger jsonb;
  v_elem jsonb;
  v_found boolean := false;
  v_prev_paid numeric := 0;
  v_archived_lifetime numeric := 0;
  v_ledger_lifetime numeric := 0;
  v_computed_lifetime numeric := 0;
  v_authoritative_pending numeric := 0;
  v_disburse numeric := 0;
  v_next_paid numeric := 0;
  v_next_pending numeric := 0;
  v_updated_rider jsonb := NULL;
  v_next_fleet jsonb := '[]'::jsonb;
  v_disbursed_by text := COALESCE(NULLIF(btrim(p_disbursed_by), ''), 'Admin');
  v_now timestamptz := now();
  v_history jsonb;
  v_history_entry jsonb;
  v_rider_name_norm text;
BEGIN
  IF p_rider_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'invalid_rider_id',
      'message', 'Rider user ID is required'
    );
  END IF;

  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  SELECT value INTO v_fleet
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

  SELECT COALESCE(value, '{}'::jsonb) INTO v_ledger
    FROM public.app_settings
   WHERE key = 'rider_trip_ledger'
     FOR UPDATE;

  FOR v_elem IN
    SELECT value FROM jsonb_array_elements(v_fleet)
  LOOP
    IF (v_elem->>'rider_user_id')::bigint = p_rider_user_id THEN
      v_found := true;
      v_prev_paid := COALESCE(NULLIF(v_elem->>'paid_total', '')::numeric, 0);
      v_archived_lifetime := COALESCE(NULLIF(v_elem->>'archived_lifetime_earnings', '')::numeric, 0);
      v_rider_name_norm := lower(btrim(COALESCE(v_elem->>'rider_name', '')));

      SELECT COALESCE(SUM(COALESCE(NULLIF(t.v->>'delivery_fee', '')::numeric, 0)), 0)
        INTO v_ledger_lifetime
        FROM jsonb_each(v_ledger) AS t(k, v)
       WHERE lower(COALESCE(t.v->>'status', '')) = 'delivered'
         AND COALESCE(lower(t.v->>'rider_type'), 'internal') = 'internal'
         AND (
           (NULLIF(btrim(COALESCE(t.v->>'rider_user_id', '')), '') IS NOT NULL
            AND (t.v->>'rider_user_id')::bigint = p_rider_user_id)
           OR (v_rider_name_norm <> ''
               AND lower(btrim(COALESCE(t.v->>'rider_name', ''))) = v_rider_name_norm)
         );

      v_computed_lifetime := v_archived_lifetime + v_ledger_lifetime;
      v_authoritative_pending := GREATEST(0, v_computed_lifetime - v_prev_paid);

      IF p_amount IS NULL THEN
        v_disburse := v_authoritative_pending;
      ELSE
        v_disburse := LEAST(GREATEST(0, p_amount), v_authoritative_pending);
      END IF;

      IF v_disburse <= 0 THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', 'nothing_to_disburse',
          'message', 'No pending payout balance to disburse for this rider'
        );
      END IF;

      v_next_paid := v_prev_paid + v_disburse;
      v_next_pending := GREATEST(0, v_computed_lifetime - v_next_paid);

      v_updated_rider := v_elem
        || jsonb_build_object(
          'lifetime_earnings', v_computed_lifetime,
          'paid_total', v_next_paid,
          'pending_payout', v_next_pending,
          'net_balance', v_next_pending,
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
    'computed_lifetime', v_computed_lifetime,
    'amount_disbursed', v_disburse,
    'prev_paid_total', v_prev_paid,
    'new_paid_total', v_next_paid,
    'disbursed_by', v_disbursed_by,
    'disbursed_at', v_now
  );

  SELECT value INTO v_history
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

-- 5. Safe Idempotent Data Cleanup & Reconciliation:
--    * Strip 3PL couriers out of in-house rider_trip_ledger
--    * Repair delivered/cancelled status drift (fixes Sodiq's 21 reverted trips)
--    * Repair corrupted delivery_fee / base_delivery_fee / customer_delivery_fee / delivery_zone
--    * Recalculate fleet_riders derived lifetime/counts/pending WITHOUT altering paid_total
DO $$
DECLARE
  v_ledger jsonb;
  v_cleaned_ledger jsonb;
  v_fleet jsonb;
  v_updated_fleet jsonb;
BEGIN
  PERFORM set_config('app.allow_protected_settings_write', 'true', true);

  SELECT value INTO v_ledger
  FROM public.app_settings
  WHERE key = 'rider_trip_ledger'
  FOR UPDATE;

  IF v_ledger IS NOT NULL AND jsonb_typeof(v_ledger) = 'object' THEN
    WITH inspected AS (
      SELECT
        t.k,
        t.v,
        o.id AS matched_order_id,
        o.status AS o_status,
        o.delivery_status AS o_delivery_status,
        o.delivered_at AS o_delivered_at,
        o.updated_at AS o_updated_at,
        o.created_at AS o_created_at,
        o.delivery_fee AS o_delivery_fee,
        o.base_delivery_fee AS o_base_delivery_fee,
        o.delivery_zone AS o_delivery_zone,
        o.rider_type AS o_rider_type,
        o.third_party_provider AS o_third_party_provider,
        public.resolve_effective_rider_delivery_fee(
          o.delivery_fee,
          o.base_delivery_fee,
          o.delivery_zone,
          o.delivery_address
        ) AS expected_fee
      FROM jsonb_each(v_ledger) AS t(k, v)
      LEFT JOIN public.orders o
        ON UPPER(btrim(o.id)) = UPPER(btrim(COALESCE(NULLIF(btrim(t.v->>'order_ref'), ''), t.k)))
       AND o.deleted_at IS NULL
    ),
    filtered AS (
      SELECT
        i.k,
        i.v
        || jsonb_build_object(
          'rider_type', 'internal',
          'status', CASE
            WHEN i.matched_order_id IS NOT NULL AND lower(COALESCE(i.o_status, '')) IN ('cancelled', 'refunded') THEN 'cancelled'
            WHEN i.matched_order_id IS NOT NULL AND (lower(COALESCE(i.o_delivery_status, '')) = 'delivered' OR lower(COALESCE(i.o_status, '')) = 'delivered') THEN 'delivered'
            ELSE COALESCE(NULLIF(i.v->>'status', ''), 'pending')
          END,
          'delivered_at', CASE
            WHEN i.matched_order_id IS NOT NULL AND (lower(COALESCE(i.o_delivery_status, '')) = 'delivered' OR lower(COALESCE(i.o_status, '')) = 'delivered') THEN
              COALESCE(
                NULLIF(i.v->>'delivered_at', ''),
                to_char(COALESCE(i.o_delivered_at, i.o_updated_at, i.o_created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
              )
            ELSE NULLIF(i.v->>'delivered_at', '')
          END
        )
        || CASE
          WHEN i.matched_order_id IS NOT NULL AND COALESCE(i.expected_fee, 0) > 0 THEN
            jsonb_build_object(
              'delivery_fee', i.expected_fee,
              'base_delivery_fee', GREATEST(COALESCE(i.o_base_delivery_fee, 0), i.expected_fee),
              'customer_delivery_fee', COALESCE(i.o_delivery_fee, 0),
              'delivery_zone', i.o_delivery_zone
            )
          ELSE '{}'::jsonb
        END AS clean_entry
      FROM inspected i
      WHERE NOT (
        COALESCE(i.o_rider_type, '') = 'third_party'
        OR NULLIF(btrim(COALESCE(i.o_third_party_provider, '')), '') IS NOT NULL
        OR lower(btrim(COALESCE(i.v->>'rider_type', ''))) = 'third_party'
        OR lower(btrim(COALESCE(i.v->>'rider_name', ''))) IN ('uber connect', 'indrive courier', 'gokada', 'bolt', 'gig logistics')
      )
    )
    SELECT COALESCE(jsonb_object_agg(f.k, f.clean_entry), '{}'::jsonb)
    INTO v_cleaned_ledger
    FROM filtered f;

    UPDATE public.app_settings
    SET value = v_cleaned_ledger,
        updated_at = now()
    WHERE key = 'rider_trip_ledger';
  ELSE
    v_cleaned_ledger := '{}'::jsonb;
  END IF;

  -- Resync fleet_riders derived metrics from cleaned ledger while keeping paid_total & archived_lifetime_earnings intact
  SELECT value INTO v_fleet
  FROM public.app_settings
  WHERE key = 'fleet_riders'
  FOR UPDATE;

  IF v_fleet IS NOT NULL AND jsonb_typeof(v_fleet) = 'array' THEN
    SELECT COALESCE(
      jsonb_agg(
        elem
        || jsonb_build_object(
          'active_assignments', stats.active_cnt,
          'total_completed', COALESCE(NULLIF(elem->>'archived_completed_count', '')::int, 0) + stats.deliv_cnt,
          'lifetime_earnings', COALESCE(NULLIF(elem->>'archived_lifetime_earnings', '')::numeric, 0) + stats.deliv_sum,
          'pending_payout', GREATEST(
            0,
            (COALESCE(NULLIF(elem->>'archived_lifetime_earnings', '')::numeric, 0) + stats.deliv_sum)
            - COALESCE(NULLIF(elem->>'paid_total', '')::numeric, 0)
          ),
          'net_balance', GREATEST(
            0,
            (COALESCE(NULLIF(elem->>'archived_lifetime_earnings', '')::numeric, 0) + stats.deliv_sum)
            - COALESCE(NULLIF(elem->>'paid_total', '')::numeric, 0)
          ),
          'status', CASE
            WHEN lower(COALESCE(elem->>'status', '')) = 'offline' THEN 'offline'
            WHEN stats.active_cnt > 0 THEN 'on_trip'
            ELSE 'active'
          END
        )
      ),
      '[]'::jsonb
    )
    INTO v_updated_fleet
    FROM jsonb_array_elements(v_fleet) AS elem
    CROSS JOIN LATERAL (
      SELECT
        COUNT(*) FILTER (WHERE lower(COALESCE(t.v->>'status', '')) IN ('assigned', 'in_transit', 'out_for_delivery', 'picked_up'))::int AS active_cnt,
        COUNT(*) FILTER (WHERE lower(COALESCE(t.v->>'status', '')) = 'delivered')::int AS deliv_cnt,
        COALESCE(SUM(COALESCE(NULLIF(t.v->>'delivery_fee', '')::numeric, 0)) FILTER (WHERE lower(COALESCE(t.v->>'status', '')) = 'delivered'), 0) AS deliv_sum
      FROM jsonb_each(v_cleaned_ledger) AS t(k, v)
      WHERE (
        NULLIF(btrim(COALESCE(t.v->>'rider_user_id', '')), '') IS NOT NULL
        AND NULLIF(btrim(COALESCE(elem->>'rider_user_id', '')), '') IS NOT NULL
        AND (t.v->>'rider_user_id') = (elem->>'rider_user_id')
      ) OR (
        lower(btrim(COALESCE(t.v->>'rider_name', ''))) <> ''
        AND lower(btrim(COALESCE(t.v->>'rider_name', ''))) = lower(btrim(COALESCE(elem->>'rider_name', '')))
      )
    ) AS stats;

    UPDATE public.app_settings
    SET value = v_updated_fleet,
        updated_at = now()
    WHERE key = 'fleet_riders';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
