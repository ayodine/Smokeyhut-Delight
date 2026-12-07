/**
 * Analytics helper for Google Analytics 4 (GA4), Meta (Facebook) Pixel,
 * and Snapchat Pixel tracking.
 * Safe to execute in browser and SSR/test environments (guards against missing window/globals).
 */

import { getAttribution } from './attribution';

export const GA4_MEASUREMENT_ID = 'G-Y6HGZ973EK';
export const PRIMARY_META_PIXEL_ID = '2075210502884185';
export const BUKA_RICE_META_PIXEL_ID = '1469697521918320';
export const SNAP_PIXEL_ID = '50b7945b-504b-48b7-9802-0411c32675b2';
export const BUKA_RICE_SNAP_PIXEL_ID = '45d1f695-91b8-47a5-85d6-e24a59207ac9';
const TRACKED_SNAP_PURCHASES_KEY = 'smokey_snap_tracked_purchases';
const TRACKED_SNAP_BUKA_PURCHASES_KEY = 'smokey_snap_buka_tracked_purchases';
const TRACKED_META_PURCHASES_KEY = 'smokey_meta_tracked_purchases';
const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL || 'https://itpnfalqjjicesqcjzix.supabase.co';
const SUPABASE_ANON_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY || '';
export const SNAP_BUKA_EVENTS_ENDPOINT = `${SUPABASE_URL}/functions/v1/snap-buka-events`;

export function isBukaRiceCategory(category = '', name = '') {
  const catLower = String(category || '').toLowerCase();
  const nameLower = String(name || '').toLowerCase();
  return catLower.includes('buka') || nameLower.includes('buka rice');
}

export function isBukaRiceUrl(search = '', pathname = '') {
  return /buka/i.test(`${pathname || ''}${search || ''}`);
}

export function getBukaRiceCartSummary(items = []) {
  const list = Array.isArray(items) ? items : [];
  const bukaRiceItems = list.filter((it) =>
    isBukaRiceCategory(it?.category_id || it?.category || '', it?.name || '')
  );
  const bukaRiceCount = bukaRiceItems.reduce(
    (sum, it) => sum + Math.max(1, Number(it?.qty) || 1),
    0
  );
  const bukaRiceSubtotal = bukaRiceItems.reduce(
    (sum, it) => sum + (Number(it?.price) || 0) * Math.max(1, Number(it?.qty) || 1),
    0
  );
  const bukaRiceItemIds = bukaRiceItems
    .filter((it) => it?.id != null)
    .map((it) => String(it.id));

  return {
    hasBukaRice: bukaRiceItems.length > 0,
    bukaRiceItems,
    bukaRiceCount,
    bukaRiceSubtotal,
    bukaRiceItemIds,
  };
}

function fbqTrackSingle(pixelId, eventName, payload) {
  if (!isBrowser() || typeof window.fbq !== 'function') return;
  if (payload !== undefined) {
    window.fbq('trackSingle', pixelId, eventName, payload);
  } else {
    window.fbq('trackSingle', pixelId, eventName);
  }
}

function isBrowser() {
  return typeof window !== 'undefined';
}

/**
 * Safe wrapper around window.gtag (Google Analytics 4).
 * No-ops silently if gtag is not loaded.
 */
function ga4(command, ...args) {
  if (isBrowser() && typeof window.gtag === 'function') {
    try {
      window.gtag(command, ...args);
    } catch (e) {
      console.warn('[Analytics] GA4 error:', e);
    }
  }
}

/**
 * Normalizes email according to Snapchat requirements:
 * Trim whitespace and convert to lowercase.
 */
export function normalizeEmail(email) {
  if (!email) return '';
  return String(email).trim().toLowerCase();
}

/**
 * Normalizes phone number according to Snapchat / E.164 requirements:
 * Remove non-digits. Ensure country code 234 without '+' for Nigerian numbers.
 */
export function normalizePhone(phone) {
  if (!phone) return '';
  let digits = String(phone).replace(/\D/g, '');
  if (!digits) return '';
  // If 11 digits starting with 0 (standard Nigerian mobile: 080..., 090...), convert to 234...
  if (digits.startsWith('0') && digits.length === 11) {
    digits = '234' + digits.slice(1);
  } else if (digits.length === 10) {
    digits = '234' + digits;
  }
  return digits;
}

/**
 * Normalizes first or last name according to Snapchat requirements:
 * Lowercase, trimmed, punctuation removed.
 */
export function normalizeName(name) {
  if (!name) return '';
  return String(name).trim().toLowerCase().replace(/[^a-z0-9\s]/g, '');
}

/**
 * Splits full name into first and last name components.
 */
export function splitFullName(name) {
  if (!name) return { firstName: '', lastName: '' };
  const parts = String(name).trim().split(/\s+/);
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' ') || '',
  };
}

/**
 * Normalizes postal code:
 * Trim, lowercase, remove whitespace. Defaults to '100001' (Lagos Central) if absent.
 */
export function normalizePostalCode(code) {
  if (!code) return '100001';
  const cleaned = String(code).trim().toLowerCase().replace(/\s+/g, '');
  return cleaned || '100001';
}

/**
 * Computes SHA-256 hash using native crypto.subtle in browsers and Node.js.
 * Returns 64-character lowercase hex string.
 */
export async function sha256(value) {
  if (!value) return '';
  const str = String(value).trim();
  if (!str) return '';
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buffer = new TextEncoder().encode(str);
      const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
      return Array.from(new Uint8Array(hashBuffer))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch (e) {
    console.warn('[Analytics] SHA-256 error:', e);
  }
  return '';
}

// Client IP caching
let cachedClientIp = null;

export async function fetchClientIp() {
  if (cachedClientIp) return cachedClientIp;
  if (!isBrowser()) return null;

  try {
    const stored = window.sessionStorage?.getItem('smokey_client_ip');
    if (stored) {
      cachedClientIp = stored;
      return stored;
    }
  } catch {}

  // Skip network fetch in Node test environments
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    return null;
  }

  try {
    const res = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(1500) });
    if (res.ok) {
      const data = await res.json();
      if (data?.ip) {
        cachedClientIp = data.ip;
        try {
          window.sessionStorage?.setItem('smokey_client_ip', data.ip);
        } catch {}
        return data.ip;
      }
    }
  } catch {}

  return cachedClientIp || null;
}

export function getCachedIp() {
  if (cachedClientIp) return cachedClientIp;
  if (!isBrowser()) return null;
  try {
    cachedClientIp = window.sessionStorage?.getItem('smokey_client_ip');
  } catch {}
  return cachedClientIp || null;
}

// Auto-trigger background IP fetch in browser environments
if (isBrowser() && !(typeof process !== 'undefined' && process.env?.NODE_ENV === 'test')) {
  setTimeout(() => {
    fetchClientIp().catch(() => {});
  }, 1000);
}

function hasTrackedPurchase(storageKey, orderId) {
  if (!orderId || !isBrowser()) return false;
  try {
    const raw = window.localStorage?.getItem(storageKey);
    const list = raw ? JSON.parse(raw) : [];
    return list.includes(String(orderId));
  } catch {
    return false;
  }
}

function markTrackedPurchase(storageKey, orderId) {
  if (!orderId || !isBrowser()) return;
  try {
    const raw = window.localStorage?.getItem(storageKey);
    const list = raw ? JSON.parse(raw) : [];
    const idStr = String(orderId);
    if (!list.includes(idStr)) {
      list.push(idStr);
      // Retain max 200 orders to keep localStorage lean
      if (list.length > 200) list.splice(0, list.length - 200);
      window.localStorage?.setItem(storageKey, JSON.stringify(list));
    }
  } catch {}
}

/**
 * Once-only order purchase tracking helper to prevent duplicate Snapchat events
 */
export function hasSnapPurchaseFired(orderId) {
  return hasTrackedPurchase(TRACKED_SNAP_PURCHASES_KEY, orderId);
}

export function markSnapPurchaseFired(orderId) {
  markTrackedPurchase(TRACKED_SNAP_PURCHASES_KEY, orderId);
}

export function hasBukaSnapPurchaseFired(orderId) {
  return hasTrackedPurchase(TRACKED_SNAP_BUKA_PURCHASES_KEY, orderId);
}

export function markBukaSnapPurchaseFired(orderId) {
  markTrackedPurchase(TRACKED_SNAP_BUKA_PURCHASES_KEY, orderId);
}

export function hasMetaPurchaseFired(orderId) {
  return hasTrackedPurchase(TRACKED_META_PURCHASES_KEY, orderId);
}

export function markMetaPurchaseFired(orderId) {
  markTrackedPurchase(TRACKED_META_PURCHASES_KEY, orderId);
}

export function getSnapCookieId() {
  if (!isBrowser() || typeof document === 'undefined') return '';
  try {
    const cookies = String(document.cookie || '').split(';');
    for (const part of cookies) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      if (name === '_scid') {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
  } catch {}
  return '';
}

export function getSnapClickId() {
  if (!isBrowser()) return '';
  try {
    const search = window.location?.search || '';
    if (search) {
      const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
      for (const [key, val] of params.entries()) {
        const lower = key.toLowerCase();
        if ((lower === 'sccid' || lower === 'sc_cid') && val.trim()) {
          return val.trim();
        }
      }
    }
    const attr = getAttribution();
    if (
      attr?.click_id_type === 'ScCid' &&
      attr.ad_click_id &&
      attr.ad_click_id !== 'snap_ref' &&
      attr.ad_click_id !== 'snap_utm'
    ) {
      return String(attr.ad_click_id).trim();
    }
  } catch {}
  return '';
}

/**
 * Dispatch a server-side Conversions API v3 event strictly for the dedicated
 * Buka Rice Snap Pixel without invoking window.snaptr (which broadcasts to all pixels).
 */
export function sendBukaRiceSnapCapiEvent({
  eventName,
  eventId,
  customData = {},
  userData = {},
} = {}) {
  if (!isBrowser() || !eventName) return;

  const fetchFn = (typeof window !== 'undefined' && window.fetch) || (typeof fetch === 'function' ? fetch : null);
  const isTestEnv = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
  if (!fetchFn || (isTestEnv && !('mock' in fetchFn))) return;

  try {
    const rawUserData = {
      sc_cookie1: getSnapCookieId(),
      sc_click_id: getSnapClickId(),
      client_user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      client_ip_address: getCachedIp() || undefined,
      ...userData,
    };

    const user_data = {};
    for (const [key, val] of Object.entries(rawUserData)) {
      if (val === undefined || val === null || val === '') continue;
      if (Array.isArray(val) && val.length === 0) continue;
      user_data[key] = val;
    }

    const custom_data = {};
    for (const [key, val] of Object.entries(customData || {})) {
      if (val === undefined || val === null || val === '') continue;
      if (Array.isArray(val) && val.length === 0) continue;
      custom_data[key] = val;
    }

    const payload = {
      event_name: eventName,
      ...(eventId ? { event_id: eventId } : {}),
      event_time: Math.floor(Date.now() / 1000),
      ...(window.location?.href ? { event_source_url: window.location.href } : {}),
      user_data,
      ...(Object.keys(custom_data).length > 0 ? { custom_data } : {}),
    };

    const headers = { 'Content-Type': 'application/json' };
    if (SUPABASE_ANON_KEY) {
      headers.apikey = SUPABASE_ANON_KEY;
      headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
    }

    Promise.resolve(
      fetchFn(SNAP_BUKA_EVENTS_ENDPOINT, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        keepalive: true,
      })
    ).catch(() => {});
  } catch (e) {
    console.warn('[Analytics] Buka Rice Snap CAPI error:', e);
  }
}

/**
 * Track page view across active ad pixels
 */
export function trackPageView() {
  if (!isBrowser()) return;

  // GA4
  ga4('event', 'page_view', {
    page_location: window.location.href,
    page_path: window.location.pathname,
    page_title: document.title,
  });

  if (window.fbq) {
    try {
      fbqTrackSingle(PRIMARY_META_PIXEL_ID, 'PageView');
      if (isBukaRiceUrl(window.location?.search, window.location?.pathname)) {
        fbqTrackSingle(BUKA_RICE_META_PIXEL_ID, 'PageView');
      }
    } catch (e) {
      console.warn('[Analytics] Meta Pixel PageView error:', e);
    }
  }

  if (window.snaptr) {
    try {
      window.snaptr('track', 'PAGE_VIEW');
    } catch (e) {
      console.warn('[Analytics] Snap Pixel PAGE_VIEW error:', e);
    }
  }

  if (isBukaRiceUrl(window.location?.search, window.location?.pathname)) {
    sendBukaRiceSnapCapiEvent({
      eventName: 'PAGE_VIEW',
      customData: { content_category: 'buka-rice' },
    });
  }
}

/**
 * Track catalog/product group or item viewing
 */
export function trackViewContent({ category = 'Shop Catalog', name = 'Shop Catalog' } = {}) {
  if (!isBrowser()) return;

  // GA4
  ga4('event', 'view_item_list', {
    item_list_id: category,
    item_list_name: name,
  });

  if (window.fbq) {
    try {
      fbqTrackSingle(PRIMARY_META_PIXEL_ID, 'ViewContent', {
        content_type: 'product_group',
        content_name: name,
        content_category: category,
      });
      if (
        isBukaRiceCategory(category, name) ||
        isBukaRiceUrl(window.location?.search, window.location?.pathname)
      ) {
        fbqTrackSingle(BUKA_RICE_META_PIXEL_ID, 'ViewContent', {
          content_type: 'product_group',
          content_name: name,
          content_category: 'buka-rice',
        });
      }
    } catch (e) {
      console.warn('[Analytics] Meta Pixel ViewContent error:', e);
    }
  }

  if (window.snaptr) {
    try {
      window.snaptr('track', 'VIEW_CONTENT', {
        item_category: category,
        description: name,
      });
    } catch (e) {
      console.warn('[Analytics] Snap Pixel VIEW_CONTENT error:', e);
    }
  }

  if (
    isBukaRiceCategory(category, name) ||
    isBukaRiceUrl(window.location?.search, window.location?.pathname)
  ) {
    sendBukaRiceSnapCapiEvent({
      eventName: 'VIEW_CONTENT',
      customData: { content_category: 'buka-rice' },
    });
  }
}

/**
 * Track adding an item to the shopping cart
 */
export function trackAddToCart({ id, name, price = 0, qty = 1, category = '', currency = 'NGN' } = {}) {
  if (!isBrowser()) return;

  const lineQty = Math.max(1, Number(qty) || 1);
  const numPrice = Number(price) || 0;
  const lineValue = numPrice * lineQty;

  // GA4
  ga4('event', 'add_to_cart', {
    currency,
    value: lineValue,
    items: [{
      item_id: id != null ? String(id) : undefined,
      item_name: name,
      price: numPrice,
      quantity: lineQty,
    }],
  });

  if (window.fbq) {
    try {
      const fbPayload = {
        content_name: name,
        content_ids: id != null ? [String(id)] : [],
        content_type: 'product',
        ...(category ? { content_category: String(category) } : {}),
        value: lineValue,
        currency,
      };
      fbqTrackSingle(PRIMARY_META_PIXEL_ID, 'AddToCart', fbPayload);

      if (isBukaRiceCategory(category, name)) {
        fbqTrackSingle(BUKA_RICE_META_PIXEL_ID, 'AddToCart', {
          content_name: name,
          content_ids: id != null ? [String(id)] : [],
          content_type: 'product',
          content_category: 'buka-rice',
          value: lineValue,
          currency,
        });
      }
    } catch (e) {
      console.warn('[Analytics] Meta Pixel AddToCart error:', e);
    }
  }

  if (window.snaptr) {
    try {
      window.snaptr('track', 'ADD_CART', {
        item_category: 'product',
        item_ids: id != null ? [String(id)] : [],
        description: name,
        price: lineValue,
        currency,
        number_items: lineQty,
      });
    } catch (e) {
      console.warn('[Analytics] Snap Pixel ADD_CART error:', e);
    }
  }

  if (isBukaRiceCategory(category, name)) {
    sendBukaRiceSnapCapiEvent({
      eventName: 'ADD_CART',
      customData: {
        value: lineValue,
        currency,
        ...(id != null ? { content_ids: [String(id)] } : {}),
        content_category: 'buka-rice',
        num_items: lineQty,
      },
    });
  }
}

/**
 * Track starting checkout
 */
export function trackInitiateCheckout({ total = 0, itemsCount = 0, itemIds = [], items = [], currency = 'NGN' } = {}) {
  if (!isBrowser()) return;

  const numTotal = Number(total) || 0;
  const numItems = Number(itemsCount) || 0;

  // GA4
  ga4('event', 'begin_checkout', {
    currency,
    value: numTotal,
  });

  if (window.fbq) {
    try {
      fbqTrackSingle(PRIMARY_META_PIXEL_ID, 'InitiateCheckout', {
        content_type: 'product',
        content_ids: itemIds && itemIds.length > 0 ? itemIds.map(String) : undefined,
        num_items: numItems,
        value: numTotal,
        currency,
      });

      const buka = getBukaRiceCartSummary(items);
      if (buka.hasBukaRice) {
        fbqTrackSingle(BUKA_RICE_META_PIXEL_ID, 'InitiateCheckout', {
          content_type: 'product',
          content_category: 'buka-rice',
          content_ids: buka.bukaRiceItemIds,
          num_items: buka.bukaRiceCount,
          value: buka.bukaRiceSubtotal,
          currency,
        });
      }
    } catch (e) {
      console.warn('[Analytics] Meta Pixel InitiateCheckout error:', e);
    }
  }

  if (window.snaptr) {
    try {
      const snapPayload = {
        price: numTotal,
        currency,
        number_items: numItems,
      };
      if (itemIds && itemIds.length > 0) {
        snapPayload.item_ids = itemIds.map(String);
      }
      window.snaptr('track', 'START_CHECKOUT', snapPayload);
    } catch (e) {
      console.warn('[Analytics] Snap Pixel START_CHECKOUT error:', e);
    }
  }

  const buka = getBukaRiceCartSummary(items);
  if (buka.hasBukaRice) {
    sendBukaRiceSnapCapiEvent({
      eventName: 'START_CHECKOUT',
      customData: {
        value: buka.bukaRiceSubtotal,
        currency,
        content_ids: buka.bukaRiceItemIds,
        content_category: 'buka-rice',
        num_items: buka.bukaRiceCount,
      },
    });
  }
}

/**
 * Updates Snapchat Pixel Advanced Matching parameters whenever user identifiers
 * (email, phone, name) become available before purchase (e.g. during checkout typing).
 */
export async function updateSnapchatUserMatching(customer = {}) {
  if (!isBrowser() || !window.snaptr) return;

  try {
    const emailNorm = normalizeEmail(customer?.email);
    const phoneNorm = normalizePhone(customer?.phone);
    const firstNorm = normalizeName(customer?.firstName);
    const lastNorm = normalizeName(customer?.lastName);
    const postalNorm = normalizePostalCode(customer?.postalCode || customer?.postcode);
    const ip = getCachedIp() || await fetchClientIp();

    const [emailHash, phoneHash, firstHash, lastHash, postalHash] = await Promise.all([
      sha256(emailNorm),
      sha256(phoneNorm),
      sha256(firstNorm),
      sha256(lastNorm),
      sha256(postalNorm),
    ]);

    const snapUser = {};
    if (emailNorm) {
      snapUser.user_email = emailNorm;
      snapUser.user_hashed_email = emailHash;
    }
    if (phoneNorm) {
      snapUser.user_phone_number = phoneNorm;
      snapUser.user_hashed_phone_number = phoneHash;
    }
    if (firstNorm) {
      snapUser.firstname = firstNorm;
      snapUser.user_hashed_first_name = firstHash;
    }
    if (lastNorm) {
      snapUser.lastname = lastNorm;
      snapUser.user_hashed_last_name = lastHash;
    }
    if (postalNorm) {
      snapUser.geo_postal_code = postalNorm;
      snapUser.postal_code = postalNorm;
      snapUser.user_hashed_postal_code = postalHash;
    }
    if (ip) {
      snapUser.ip_address = ip;
    }

    if (Object.keys(snapUser).length > 0) {
      window.snaptr('init', SNAP_PIXEL_ID, snapUser);
    }
  } catch (e) {
    console.warn('[Analytics] updateSnapchatUserMatching error:', e);
  }
}


/**
 * Track adding payment info (e.g. proceeding to card payment)
 */
export function trackAddPaymentInfo({ total = 0, itemsCount = 0, items = [], currency = 'NGN' } = {}) {
  if (!isBrowser()) return;

  const numTotal = Number(total) || 0;
  const numItems = Number(itemsCount) || 0;

  // GA4
  ga4('event', 'add_payment_info', {
    currency,
    value: numTotal,
  });

  if (window.fbq) {
    try {
      fbqTrackSingle(PRIMARY_META_PIXEL_ID, 'AddPaymentInfo', {
        content_type: 'product',
        value: numTotal,
        currency,
        num_items: numItems,
      });

      const buka = getBukaRiceCartSummary(items);
      if (buka.hasBukaRice) {
        fbqTrackSingle(BUKA_RICE_META_PIXEL_ID, 'AddPaymentInfo', {
          content_type: 'product',
          content_category: 'buka-rice',
          content_ids: buka.bukaRiceItemIds,
          value: buka.bukaRiceSubtotal,
          currency,
          num_items: buka.bukaRiceCount,
        });
      }
    } catch (e) {
      console.warn('[Analytics] Meta Pixel AddPaymentInfo error:', e);
    }
  }

  if (window.snaptr) {
    try {
      window.snaptr('track', 'ADD_BILLING', {
        price: numTotal,
        currency,
        number_items: numItems,
      });
    } catch (e) {
      console.warn('[Analytics] Snap Pixel ADD_BILLING error:', e);
    }
  }

  const buka = getBukaRiceCartSummary(items);
  if (buka.hasBukaRice) {
    sendBukaRiceSnapCapiEvent({
      eventName: 'ADD_BILLING',
      customData: {
        value: buka.bukaRiceSubtotal,
        currency,
        content_ids: buka.bukaRiceItemIds,
        content_category: 'buka-rice',
        num_items: buka.bukaRiceCount,
      },
    });
  }
}

/**
 * Track order purchase completion.
 * Passes comprehensive customer identifiers (normalized and SHA-256 hashed),
 * client deduplication ID, purchase value, currency and transaction ID.
 * Ensures the Snapchat and Meta Purchase events fire only once per completed order.
 */
export async function trackPurchase({
  orderId,
  total,
  itemsCount,
  items = [],
  currency = 'NGN',
  customer = {},
} = {}) {
  if (!isBrowser()) return;

  const numTotal = total != null ? Number(total) : undefined;
  const numItems = itemsCount != null ? Number(itemsCount) : undefined;

  // 1. GA4 — purchase event with e-commerce revenue tracking
  if (numTotal != null) {
    const ga4Payload = {
      transaction_id: orderId != null ? String(orderId) : undefined,
      value: numTotal,
      currency,
    };
    if (numItems != null) ga4Payload.items = [{ item_name: 'Order', quantity: numItems }];
    ga4('event', 'purchase', ga4Payload);
  }

  // 2. Meta (Facebook) Pixel - Primary store pixel + scoped Buka Rice ad account pixel
  if (window.fbq && !(orderId && hasMetaPurchaseFired(orderId))) {
    try {
      const fbPayload = {
        content_type: 'product',
        currency,
      };
      if (numTotal != null) fbPayload.value = numTotal;
      if (numItems != null) fbPayload.num_items = numItems;
      if (orderId != null) fbPayload.order_id = String(orderId);

      fbqTrackSingle(PRIMARY_META_PIXEL_ID, 'Purchase', fbPayload);

      const buka = getBukaRiceCartSummary(items);
      if (buka.hasBukaRice) {
        const bukaPayload = {
          content_type: 'product',
          content_category: 'buka-rice',
          content_ids: buka.bukaRiceItemIds,
          currency,
          value: buka.bukaRiceSubtotal,
          num_items: buka.bukaRiceCount,
        };
        if (orderId != null) bukaPayload.order_id = String(orderId);
        fbqTrackSingle(BUKA_RICE_META_PIXEL_ID, 'Purchase', bukaPayload);
      }

      if (orderId) {
        markMetaPurchaseFired(orderId);
      }
    } catch (e) {
      console.warn('[Analytics] Meta Pixel Purchase error:', e);
    }
  }

  // Normalize & hash customer identifiers once for Snapchat Pixel & Buka Rice CAPI v3
  const buka = getBukaRiceCartSummary(items);
  const shouldFirePrimarySnap = Boolean(window.snaptr && !(orderId && hasSnapPurchaseFired(orderId)));
  const shouldFireBukaSnap = Boolean(buka.hasBukaRice && !(orderId && hasBukaSnapPurchaseFired(orderId)));

  let hashedCustomer = null;
  if (shouldFirePrimarySnap || shouldFireBukaSnap) {
    try {
      const emailNorm = normalizeEmail(customer?.email);
      const phoneNorm = normalizePhone(customer?.phone);
      const firstNorm = normalizeName(customer?.firstName);
      const lastNorm = normalizeName(customer?.lastName);
      const postalNorm = normalizePostalCode(customer?.postalCode || customer?.postcode);
      const ip = getCachedIp() || await fetchClientIp();

      const [emailHash, phoneHash, firstHash, lastHash, postalHash] = await Promise.all([
        sha256(emailNorm),
        sha256(phoneNorm),
        sha256(firstNorm),
        sha256(lastNorm),
        sha256(postalNorm),
      ]);

      hashedCustomer = {
        emailNorm,
        phoneNorm,
        firstNorm,
        lastNorm,
        postalNorm,
        ip,
        emailHash,
        phoneHash,
        firstHash,
        lastHash,
        postalHash,
      };
    } catch (e) {
      console.warn('[Analytics] Snapchat customer hashing error:', e);
    }
  }

  // 3. Snapchat Pixel - enriched tracking with customer matching & deduplication
  if (window.snaptr) {
    if (orderId && hasSnapPurchaseFired(orderId)) {
      console.info(`[Analytics] Snap Purchase event already fired for order ${orderId}. Skipping.`);
    } else if (hashedCustomer) {
      try {
        const {
          emailNorm,
          phoneNorm,
          firstNorm,
          lastNorm,
          postalNorm,
          ip,
          emailHash,
          phoneHash,
          firstHash,
          lastHash,
          postalHash,
        } = hashedCustomer;

        // Build customer matching parameters
        const snapUser = {};
        if (emailNorm) {
          snapUser.user_email = emailNorm;
          snapUser.user_hashed_email = emailHash;
        }
        if (phoneNorm) {
          snapUser.user_phone_number = phoneNorm;
          snapUser.user_hashed_phone_number = phoneHash;
        }
        if (firstNorm) {
          snapUser.firstname = firstNorm;
          snapUser.user_hashed_first_name = firstHash;
        }
        if (lastNorm) {
          snapUser.lastname = lastNorm;
          snapUser.user_hashed_last_name = lastHash;
        }
        if (postalNorm) {
          snapUser.geo_postal_code = postalNorm;
          snapUser.postal_code = postalNorm;
          snapUser.user_hashed_postal_code = postalHash;
        }
        if (ip) {
          snapUser.ip_address = ip;
        }

        // Update pixel user parameters for maximum Advanced Matching diagnostics coverage
        if (Object.keys(snapUser).length > 0) {
          try {
            window.snaptr('init', SNAP_PIXEL_ID, snapUser);
          } catch (initErr) {
            console.warn('[Analytics] Snap init update error:', initErr);
          }
        }

        // Build Purchase event payload with mandatory fields, customer data, and client deduplication ID
        const snapPayload = {
          currency,
          price: numTotal,
          transaction_id: String(orderId),
          client_dedup_id: String(orderId),
          client_deduplication_id: String(orderId),
          ...snapUser,
        };
        if (numItems != null) snapPayload.number_items = numItems;

        window.snaptr('track', 'PURCHASE', snapPayload);

        // Successfully fired — record orderId so it NEVER fires again
        if (orderId) {
          markSnapPurchaseFired(orderId);
        }
      } catch (e) {
        console.warn('[Analytics] Snap Pixel PURCHASE error:', e);
      }
    }
  }

  // 4. Dedicated Buka Rice Snapchat Conversions API v3
  if (shouldFireBukaSnap) {
    try {
      const hc = hashedCustomer || {};
      sendBukaRiceSnapCapiEvent({
        eventName: 'PURCHASE',
        eventId: orderId != null ? `buka_purchase_${orderId}` : undefined,
        customData: {
          value: buka.bukaRiceSubtotal,
          currency,
          content_ids: buka.bukaRiceItemIds,
          content_category: 'buka-rice',
          num_items: buka.bukaRiceCount,
          ...(orderId != null ? { order_id: String(orderId) } : {}),
        },
        userData: {
          ...(hc.emailHash ? { em: [hc.emailHash] } : {}),
          ...(hc.phoneHash ? { ph: [hc.phoneHash] } : {}),
          ...(hc.firstHash ? { fn: [hc.firstHash] } : {}),
          ...(hc.lastHash ? { ln: [hc.lastHash] } : {}),
          ...(hc.postalHash ? { zp: [hc.postalHash] } : {}),
          ...(hc.ip ? { client_ip_address: hc.ip } : {}),
        },
      });
      if (orderId) {
        markBukaSnapPurchaseFired(orderId);
      }
    } catch (e) {
      console.warn('[Analytics] Buka Rice Snap CAPI PURCHASE error:', e);
    }
  }
}
