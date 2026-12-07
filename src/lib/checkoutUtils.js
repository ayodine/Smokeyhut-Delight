import { normalizeNigerianPhone, readCustomerProfile } from './onboardingProfile';

export const CHECKOUT_IDEMPOTENCY_STORAGE_KEY = 'smokeyhut_checkout_idempotency';
export const LAST_ORDER_STORAGE_KEY = 'smokeyhut_last_order';
export const ORDER_HISTORY_STORAGE_KEY = 'smokeyhut_order_history';

function getSessionStorage(storage) {
  if (storage) return storage;
  return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
}

function getLocalStorage(storage) {
  if (storage) return storage;
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Deterministic signature for a cart + fulfillment configuration so retries reuse the same key.
 */
export function buildCheckoutSignature({
  items = [],
  deliveryType = 'delivery',
  deliveryZone = '',
  deliveryArea = '',
  storeId = null,
  couponCode = '',
  scheduleDate = '',
}) {
  const normalizedItems = [...items]
    .map((i) => `${i.variant_id || i.id || i.name}:${Number(i.qty) || 1}:${i.is_promo_reward ? 1 : 0}`)
    .sort()
    .join('|');

  return [
    normalizedItems,
    deliveryType,
    deliveryZone || '',
    deliveryArea || '',
    storeId ?? '',
    String(couponCode || '').trim().toUpperCase(),
    scheduleDate || '',
  ].join('::');
}

/**
 * Reuses the current checkout idempotency key for an identical basket/configuration,
 * or rotates it when the signature changes.
 */
export function getOrCreateIdempotencyKey(signature, storage) {
  const store = getSessionStorage(storage);
  if (!store) return generateUuid();

  try {
    const raw = store.getItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.signature === signature && typeof parsed?.key === 'string' && parsed.key) {
        return parsed.key;
      }
    }
  } catch {
    // Ignore storage parse failure and rotate key
  }

  const nextKey = generateUuid();
  try {
    store.setItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY, JSON.stringify({ signature, key: nextKey }));
  } catch {
    // Ignore storage quota failure
  }
  return nextKey;
}

export function clearIdempotencyKey(storage) {
  const store = getSessionStorage(storage);
  if (!store) return;
  try {
    store.removeItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function splitContactFields({ contact = '', phone = '', email = '' } = {}) {
  const cleanContact = String(contact || '').trim();
  let resolvedPhone = normalizeNigerianPhone(phone || '');
  let resolvedEmail = String(email || '').trim();

  if (cleanContact) {
    if (cleanContact.includes('@') && !resolvedEmail) {
      resolvedEmail = cleanContact;
    } else if (!resolvedPhone) {
      const digits = normalizeNigerianPhone(cleanContact);
      if (digits.length >= 7) resolvedPhone = digits;
    }
  }

  return {
    phone: resolvedPhone,
    email: resolvedEmail,
    contact: resolvedPhone || resolvedEmail || cleanContact,
  };
}

export function saveLastOrderForTracking(
  { orderId, contact = '', phone = '', email = '', total = 0 },
  storage
) {
  if (!orderId) return;
  const store = getLocalStorage(storage);
  if (!store) return;

  const cleanOrderId = String(orderId).trim().toUpperCase();
  const parsedContact = splitContactFields({ contact, phone, email });
  const entry = {
    orderId: cleanOrderId,
    contact: parsedContact.contact,
    phone: parsedContact.phone,
    email: parsedContact.email,
    total: Number(total) || 0,
    createdAt: new Date().toISOString(),
  };

  try {
    store.setItem(LAST_ORDER_STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage errors
  }

  try {
    const existingRaw = JSON.parse(store.getItem(ORDER_HISTORY_STORAGE_KEY) || '[]');
    const existing = Array.isArray(existingRaw) ? existingRaw : [];
    const deduped = [
      entry,
      ...existing.filter((item) => String(item?.orderId || '').trim().toUpperCase() !== cleanOrderId),
    ].slice(0, 25);
    store.setItem(ORDER_HISTORY_STORAGE_KEY, JSON.stringify(deduped));
  } catch {
    // Ignore storage errors
  }
}

export function readSavedOrderTrackingContext(storage) {
  const store = getLocalStorage(storage);
  const profile = readCustomerProfile(store);
  let lastOrder = null;
  let historyList = [];

  if (store) {
    try {
      const rawLast = JSON.parse(store.getItem(LAST_ORDER_STORAGE_KEY) || 'null');
      if (rawLast && typeof rawLast === 'object') lastOrder = rawLast;
    } catch {
      // Ignore storage errors
    }
    try {
      const rawHistory = JSON.parse(store.getItem(ORDER_HISTORY_STORAGE_KEY) || '[]');
      if (Array.isArray(rawHistory)) historyList = rawHistory;
    } catch {
      // Ignore storage errors
    }
  }

  const orderIds = [];
  const seen = new Set();
  const addId = (rawId) => {
    const clean = String(rawId || '').trim().toUpperCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      orderIds.push(clean);
    }
  };

  addId(lastOrder?.orderId);
  for (const item of historyList) addId(item?.orderId);

  const merged = splitContactFields({
    contact: lastOrder?.contact || historyList[0]?.contact || '',
    phone: lastOrder?.phone || historyList[0]?.phone || profile?.phone || '',
    email: lastOrder?.email || historyList[0]?.email || profile?.email || '',
  });

  return {
    lastOrderId: orderIds[0] || '',
    orderIds,
    phone: merged.phone,
    email: merged.email,
    contact: merged.phone || merged.email || merged.contact,
  };
}

/**
 * Builds the parameter payload expected by `quote_checkout(p jsonb)`.
 */
export function buildQuotePayload({
  items = [],
  deliveryZone = '',
  deliveryArea = '',
  couponCode = null,
  customerPhone = null,
  customerEmail = null,
  baseDeliveryFee = 0,
}) {
  return {
    items: items.map((i) => ({
      product_id: i.variant_id || i.id || null,
      id: i.variant_id || i.id || null,
      name: i.name,
      variant_label: i.variant_label || null,
      group_id: i.parent_group_key || i.group_id || null,
      qty: Number(i.qty) || 1,
      is_promo_reward: Boolean(i.is_promo_reward || (!i.variant_id && !i.id)),
    })),
    delivery_zone: deliveryZone || '',
    delivery_area: deliveryArea || '',
    coupon_code: couponCode || null,
    customer_phone: customerPhone || null,
    customer_email: customerEmail || null,
    base_delivery_fee: Number(baseDeliveryFee) || 0,
  };
}

