-- Fix get_order_tracking (remove nonexistent columns like oi.sku / oi.variant_label / v_order.payment_status)
-- and add get_customer_orders RPC so mobile PWA customers see their full paid order history.

CREATE OR REPLACE FUNCTION public.get_order_tracking(
  p_order_id       text,
  p_phone_or_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order              public.orders%ROWTYPE;
  v_items              jsonb;
  v_history            jsonb := '[]'::jsonb;
  v_contact_clean      text := lower(trim(COALESCE(p_phone_or_email, '')));
  v_contact_phone      text := right(regexp_replace(COALESCE(p_phone_or_email, ''), '\D', '', 'g'), 10);
  v_order_phone        text;
  v_authorized         boolean := false;
  v_today_lagos        date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date;
  v_payment_status     text;
  v_fulfillment_status text;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE UPPER(TRIM(id)) = UPPER(TRIM(p_order_id))
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  v_order_phone := right(regexp_replace(COALESCE(v_order.customer_phone, ''), '\D', '', 'g'), 10);

  IF auth.uid() IS NOT NULL AND (v_order.user_id = auth.uid() OR public.is_staff()) THEN
    v_authorized := true;
  ELSIF v_contact_clean != '' THEN
    IF (v_contact_phone != '' AND length(v_contact_phone) >= 7 AND v_order_phone = v_contact_phone)
       OR (v_order.customer_email IS NOT NULL AND lower(trim(v_order.customer_email)) = v_contact_clean) THEN
      v_authorized := true;
    END IF;
  END IF;

  IF NOT v_authorized THEN
    RAISE EXCEPTION 'Please enter the phone number or email address used for this order.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', oi.id,
    'product_id', oi.product_id,
    'name', oi.name,
    'qty', oi.qty,
    'price', oi.price,
    'image', p.image,
    'line_total', (COALESCE(oi.qty, 1) * COALESCE(oi.price, 0)),
    'is_preorder', COALESCE(oi.is_preorder, false),
    'preorder_release_date', oi.preorder_release_date
  ) ORDER BY oi.id), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  LEFT JOIN public.products p ON p.id = oi.product_id
  WHERE oi.order_id = v_order.id;

  BEGIN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'to_status', h.to_status,
      'note', h.note,
      'created_at', h.created_at
    ) ORDER BY h.created_at ASC), '[]'::jsonb)
    INTO v_history
    FROM public.order_status_history h
    WHERE h.order_id = v_order.id;
  EXCEPTION WHEN OTHERS THEN
    v_history := '[]'::jsonb;
  END;

  v_payment_status := CASE
    WHEN v_order.paid_at IS NOT NULL OR lower(COALESCE(v_order.status, '')) IN ('processing', 'shipped', 'delivered', 'paid') THEN 'paid'
    WHEN lower(COALESCE(v_order.status, '')) = 'cancelled' THEN 'failed'
    ELSE 'pending'
  END;

  v_fulfillment_status := CASE
    WHEN lower(COALESCE(v_order.status, '')) = 'cancelled' THEN 'cancelled'
    WHEN lower(COALESCE(v_order.status, '')) = 'delivered'
      OR lower(COALESCE(v_order.delivery_status, '')) = 'delivered'
      OR v_order.delivered_at IS NOT NULL THEN 'delivered'
    WHEN lower(COALESCE(v_order.delivery_status, '')) IN ('in_transit', 'in transit')
      OR lower(COALESCE(v_order.status, '')) = 'shipped' THEN 'out_for_delivery'
    WHEN lower(COALESCE(v_order.packaging_status, '')) = 'packaged' THEN 'packaged'
    ELSE v_order.status
  END;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'customer_name', v_order.customer_name,
    'customer_phone', v_order.customer_phone,
    'customer_email', v_order.customer_email,
    'delivery_address', v_order.delivery_address,
    'delivery_zone', v_order.delivery_zone,
    'total', v_order.total,
    'delivery_fee', v_order.delivery_fee,
    'coupon_discount', v_order.coupon_discount,
    'status', v_order.status,
    'payment_status', v_payment_status,
    'fulfillment_status', v_fulfillment_status,
    'delivery_status', v_order.delivery_status,
    'packaging_status', v_order.packaging_status,
    'rider_name', v_order.rider_name,
    'payment_method', v_order.payment_method,
    'paid', (v_order.paid_at IS NOT NULL OR v_payment_status = 'paid'),
    'paid_at', v_order.paid_at,
    'packaged_at', v_order.packaged_at,
    'pickup_at', v_order.pickup_at,
    'delivered_at', v_order.delivered_at,
    'created_at', v_order.created_at,
    'updated_at', v_order.updated_at,
    'delivery_pin', v_order.delivery_pin,
    'delivery_pin_verified_at', v_order.delivery_pin_verified_at,
    'is_preorder', COALESCE(v_order.is_preorder, false),
    'preorder_status', v_order.preorder_status,
    'preorder_release_date', v_order.preorder_release_date,
    'preorder_scheduling_mode', v_order.preorder_scheduling_mode,
    'scheduled_delivery_date', v_order.scheduled_delivery_date,
    'can_schedule_now', CASE
      WHEN v_order.status IN ('cancelled', 'delivered') THEN false
      WHEN v_order.preorder_scheduling_mode = 'schedule_at_checkout' THEN true
      WHEN v_order.preorder_release_date IS NULL THEN true
      WHEN v_today_lagos >= v_order.preorder_release_date THEN true
      ELSE false
    END,
    'order_items', v_items,
    'status_history', v_history
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_order_tracking(text, text) TO anon, authenticated, service_role;


CREATE OR REPLACE FUNCTION public.get_customer_orders(
  p_phone     text   DEFAULT NULL,
  p_email     text   DEFAULT NULL,
  p_order_ids text[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone_last10 text := right(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), 10);
  v_email_clean  text := lower(trim(COALESCE(p_email, '')));
  v_clean_ids    text[] := COALESCE(
    ARRAY(
      SELECT UPPER(TRIM(x))
      FROM unnest(COALESCE(p_order_ids, ARRAY[]::text[])) AS x
      WHERE TRIM(x) <> ''
    ),
    ARRAY[]::text[]
  );
  v_result       jsonb;
BEGIN
  IF auth.uid() IS NULL
     AND (v_phone_last10 = '' OR length(v_phone_last10) < 7)
     AND v_email_clean = '' THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      o.created_at,
      jsonb_build_object(
        'id', o.id,
        'customer_name', o.customer_name,
        'customer_phone', o.customer_phone,
        'customer_email', o.customer_email,
        'delivery_address', o.delivery_address,
        'delivery_zone', o.delivery_zone,
        'total', o.total,
        'delivery_fee', o.delivery_fee,
        'coupon_discount', o.coupon_discount,
        'status', o.status,
        'payment_status', CASE
          WHEN o.paid_at IS NOT NULL OR lower(COALESCE(o.status, '')) IN ('processing', 'shipped', 'delivered', 'paid') THEN 'paid'
          WHEN lower(COALESCE(o.status, '')) = 'cancelled' THEN 'failed'
          ELSE 'pending'
        END,
        'fulfillment_status', CASE
          WHEN lower(COALESCE(o.status, '')) = 'cancelled' THEN 'cancelled'
          WHEN lower(COALESCE(o.status, '')) = 'delivered'
            OR lower(COALESCE(o.delivery_status, '')) = 'delivered'
            OR o.delivered_at IS NOT NULL THEN 'delivered'
          WHEN lower(COALESCE(o.delivery_status, '')) IN ('in_transit', 'in transit')
            OR lower(COALESCE(o.status, '')) = 'shipped' THEN 'out_for_delivery'
          WHEN lower(COALESCE(o.packaging_status, '')) = 'packaged' THEN 'packaged'
          ELSE o.status
        END,
        'delivery_status', o.delivery_status,
        'packaging_status', o.packaging_status,
        'rider_name', o.rider_name,
        'payment_method', o.payment_method,
        'paid', (o.paid_at IS NOT NULL OR lower(COALESCE(o.status, '')) IN ('processing', 'shipped', 'delivered', 'paid')),
        'paid_at', o.paid_at,
        'packaged_at', o.packaged_at,
        'pickup_at', o.pickup_at,
        'delivered_at', o.delivered_at,
        'created_at', o.created_at,
        'updated_at', o.updated_at,
        'delivery_pin', o.delivery_pin,
        'scheduled_delivery_date', o.scheduled_delivery_date,
        'is_preorder', COALESCE(o.is_preorder, false),
        'preorder_release_date', o.preorder_release_date,
        'order_items', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', oi.id,
            'product_id', oi.product_id,
            'name', oi.name,
            'qty', oi.qty,
            'price', oi.price,
            'image', p.image,
            'line_total', (COALESCE(oi.qty, 1) * COALESCE(oi.price, 0)),
            'is_preorder', COALESCE(oi.is_preorder, false),
            'preorder_release_date', oi.preorder_release_date
          ) ORDER BY oi.id)
          FROM public.order_items oi
          LEFT JOIN public.products p ON p.id = oi.product_id
          WHERE oi.order_id = o.id
        ), '[]'::jsonb)
      ) AS row_obj
    FROM public.orders o
    WHERE o.deleted_at IS NULL
      AND (
        lower(COALESCE(o.status, '')) != 'pending_payment'
        OR o.paid_at IS NOT NULL
        OR (cardinality(v_clean_ids) > 0 AND UPPER(TRIM(o.id)) = ANY(v_clean_ids))
      )
      AND (
        (auth.uid() IS NOT NULL AND o.user_id = auth.uid())
        OR (
          v_phone_last10 != '' AND length(v_phone_last10) >= 7
          AND right(regexp_replace(COALESCE(o.customer_phone, ''), '\D', '', 'g'), 10) = v_phone_last10
        )
        OR (
          v_email_clean != '' AND o.customer_email IS NOT NULL
          AND lower(trim(o.customer_email)) = v_email_clean
        )
        OR (
          cardinality(v_clean_ids) > 0 AND UPPER(TRIM(o.id)) = ANY(v_clean_ids)
          AND (
            (v_phone_last10 != '' AND right(regexp_replace(COALESCE(o.customer_phone, ''), '\D', '', 'g'), 10) = v_phone_last10)
            OR (v_email_clean != '' AND lower(trim(COALESCE(o.customer_email, ''))) = v_email_clean)
          )
        )
      )
    ORDER BY o.created_at DESC
    LIMIT 25
  ) sub;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_customer_orders(text, text, text[]) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
