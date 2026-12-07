export function normalizePhoneForPush(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return { normalized: '', last10: '' };

  let normalized = digits;
  if (digits.startsWith('234') && digits.length >= 13) {
    normalized = `0${digits.slice(3, 13)}`;
  } else if (digits.length === 10 && /^[789]/.test(digits)) {
    normalized = `0${digits}`;
  }

  return {
    normalized,
    last10: normalized.slice(-10),
  };
}

const PLACEHOLDER_RIDERS = new Set(['', 'unassigned', 'pending rider', 'assigned rider']);

function cleanRiderName(raw) {
  const name = String(raw || '').trim();
  if (PLACEHOLDER_RIDERS.has(name.toLowerCase())) return '';
  return name;
}

function normalizeStatusToken(raw) {
  return String(raw || '').trim().toLowerCase().replace(/\s+/g, '_');
}

export function buildOrderPushPayload(record, oldRecord = {}) {
  if (!record?.id) return null;

  const orderId = String(record.id).trim();
  const status = normalizeStatusToken(record.status);
  const oldStatus = normalizeStatusToken(oldRecord?.status);
  const paymentStatus = normalizeStatusToken(record.payment_status);
  const oldPaymentStatus = normalizeStatusToken(oldRecord?.payment_status);
  const fulfillment = normalizeStatusToken(record.fulfillment_status);
  const oldFulfillment = normalizeStatusToken(oldRecord?.fulfillment_status);
  const packaging = normalizeStatusToken(record.packaging_status);
  const oldPackaging = normalizeStatusToken(oldRecord?.packaging_status);
  const delivery = normalizeStatusToken(record.delivery_status);
  const oldDelivery = normalizeStatusToken(oldRecord?.delivery_status);
  const riderName = cleanRiderName(record.rider_name);
  const oldRiderName = cleanRiderName(oldRecord?.rider_name);
  const riderType = normalizeStatusToken(record.rider_type);
  const oldRiderType = normalizeStatusToken(oldRecord?.rider_type);
  const extStatus = normalizeStatusToken(record.external_rider_status);
  const oldExtStatus = normalizeStatusToken(oldRecord?.external_rider_status);
  const url = `/orders/${encodeURIComponent(orderId)}`;
  const tag = `order-${orderId}`;

  // 1. Delivered / External Rider Collected
  const isDelivered =
    status === 'delivered' ||
    fulfillment === 'delivered' ||
    delivery === 'delivered' ||
    extStatus === 'collected' ||
    Boolean(record.delivered_at);
  const wasDelivered =
    oldStatus === 'delivered' ||
    oldFulfillment === 'delivered' ||
    oldDelivery === 'delivered' ||
    oldExtStatus === 'collected' ||
    Boolean(oldRecord?.delivered_at);

  if (isDelivered && !wasDelivered) {
    if (riderType === 'external_third_party') {
      return {
        title: `Order ${orderId} collected!`,
        body: 'Your order has been handed over to your dispatch rider.',
        orderId,
        url,
        tag,
      };
    }
    return {
      title: `Order ${orderId} delivered!`,
      body: 'Your Smokeyhut order has arrived. Enjoy every bite!',
      orderId,
      url,
      tag,
    };
  }

  // 1b. Transferred to External Third Party (awaiting customer's own rider)
  if (
    riderType === 'external_third_party' &&
    extStatus !== 'collected' &&
    (oldRiderType !== 'external_third_party' || (extStatus === 'awaiting_collection' && oldExtStatus !== 'awaiting_collection'))
  ) {
    return {
      title: `Order ${orderId} ready for your rider`,
      body: 'Your order is ready at Smokey Hut for your dispatch rider to collect.',
      orderId,
      url,
      tag,
    };
  }

  // 2. Arrived at customer location
  const isArrived =
    status === 'arrived' ||
    fulfillment === 'arrived' ||
    delivery === 'arrived';
  const wasArrived =
    oldStatus === 'arrived' ||
    oldFulfillment === 'arrived' ||
    oldDelivery === 'arrived';

  if (isArrived && !wasArrived) {
    return {
      title: `Order ${orderId} has arrived!`,
      body: riderName
        ? `Rider ${riderName} has arrived with your Smokeyhut order.`
        : 'Your Smokeyhut order has arrived at your location.',
      orderId,
      url,
      tag,
    };
  }

  // 3. Cancelled
  const isCancelled = status === 'cancelled' || fulfillment === 'cancelled';
  const wasCancelled = oldStatus === 'cancelled' || oldFulfillment === 'cancelled';
  if (isCancelled && !wasCancelled) {
    return {
      title: `Order ${orderId} cancelled`,
      body: 'Your order status was updated to cancelled. Tap for details.',
      orderId,
      url,
      tag,
    };
  }

  // 4. In transit / Rider dispatched
  const isInTransit =
    delivery === 'in_transit' ||
    fulfillment === 'out_for_delivery' ||
    fulfillment === 'shipped' ||
    status === 'shipped' ||
    status === 'out_for_delivery';
  const wasInTransit =
    oldDelivery === 'in_transit' ||
    oldFulfillment === 'out_for_delivery' ||
    oldFulfillment === 'shipped' ||
    oldStatus === 'shipped' ||
    oldStatus === 'out_for_delivery';

  if ((isInTransit && !wasInTransit) || (riderName && riderName !== oldRiderName)) {
    return {
      title: `Order ${orderId} is on the way!`,
      body: riderName
        ? `Rider ${riderName} picked up your order and is heading to you.`
        : 'Your order has been dispatched and is heading to you.',
      orderId,
      url,
      tag,
    };
  }

  // 5. Order Packaged
  const isPackaged = packaging === 'packaged' || fulfillment === 'packaged';
  const wasPackaged = oldPackaging === 'packaged' || oldFulfillment === 'packaged';
  if (isPackaged && !wasPackaged) {
    return {
      title: `Order ${orderId} is packaged!`,
      body: 'Your meal is packed and waiting for rider pickup.',
      orderId,
      url,
      tag,
    };
  }

  // 6. Kitchen Preparing
  if (
    packaging === 'packaging' &&
    oldPackaging !== 'packaging' &&
    oldPackaging !== 'packaged'
  ) {
    return {
      title: `Order ${orderId} is being prepared`,
      body: 'Our kitchen has started preparing your order.',
      orderId,
      url,
      tag,
    };
  }

  // 7. Payment confirmed / Order received
  const isPaidNow =
    (Boolean(record.paid_at) && !Boolean(oldRecord?.paid_at)) ||
    (paymentStatus === 'paid' && oldPaymentStatus !== 'paid') ||
    (status === 'processing' && oldStatus !== 'processing' && oldStatus !== '');

  if (isPaidNow) {
    return {
      title: `Payment confirmed for ${orderId}`,
      body: 'Your order is confirmed and queued for the grill.',
      orderId,
      url,
      tag,
    };
  }

  // 8. Scheduled delivery date updated
  if (
    record.scheduled_delivery_date &&
    record.scheduled_delivery_date !== oldRecord?.scheduled_delivery_date
  ) {
    return {
      title: `Delivery scheduled for ${orderId}`,
      body: `Your order is scheduled for ${record.scheduled_delivery_date}.`,
      orderId,
      url,
      tag,
    };
  }

  return null;
}
