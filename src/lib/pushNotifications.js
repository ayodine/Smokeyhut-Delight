import { publicSupabase, customerSupabase } from './supabase';
import { normalizeNigerianPhone, readCustomerProfile } from './onboardingProfile';

export const PUSH_ENABLED_STORAGE_KEY = 'smokeyhut_push_enabled';
export const PUSH_PROMPT_DISMISSED_KEY = 'smokeyhut_push_prompt_dismissed_at';

export function urlBase64ToUint8Array(base64String) {
  const clean = String(base64String || '').trim();
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');

  const rawData = atob(base64);

  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function getPushSupportState({
  windowObj = typeof window !== 'undefined' ? window : null,
  navigatorObj = typeof navigator !== 'undefined' ? navigator : null,
  isIos = false,
  isStandalone = false,
} = {}) {
  if (!windowObj || !navigatorObj) return 'unsupported';
  if (isIos && !isStandalone) {
    return 'ios_install_required';
  }
  if (
    !('Notification' in windowObj) ||
    !('serviceWorker' in navigatorObj) ||
    !('PushManager' in windowObj)
  ) {
    return 'unsupported';
  }
  return windowObj.Notification.permission || 'default';
}

export function readPushPreference(storage) {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return false;
  try {
    return store.getItem(PUSH_ENABLED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writePushPreference(enabled, storage) {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return;
  try {
    store.setItem(PUSH_ENABLED_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function resolvePlatformLabel() {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'web';
}

function resolveContactContext({ customerPhone, customerEmail, customer } = {}) {
  const profile = readCustomerProfile();
  const phone = normalizeNigerianPhone(
    customerPhone || customer?.phone || profile?.phone || ''
  );
  const email = String(
    customerEmail || customer?.email || profile?.email || ''
  ).trim().toLowerCase();
  return {
    phone: phone || null,
    email: email || null,
  };
}

export async function subscribeDeviceToPush({
  vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY,
  customerPhone,
  customerEmail,
  customer,
  client,
} = {}) {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { ok: false, reason: 'unsupported' };
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, reason: 'unsupported' };
  }
  if (!vapidPublicKey) {
    return { ok: false, reason: 'missing_vapid_key' };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    writePushPreference(false);
    return { ok: false, reason: permission };
  }

  let subscription = null;
  try {
    const existingReg = await navigator.serviceWorker.getRegistration();
    if (!existingReg) {
      await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    }
    const registration = await navigator.serviceWorker.ready;
    subscription = await registration.pushManager.getSubscription();
    const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey,
      });
    }
  } catch (subErr) {
    try {
      const registration = await navigator.serviceWorker.ready;
      const stale = await registration.pushManager.getSubscription();
      if (stale) await stale.unsubscribe();
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
    } catch (retryErr) {
      return {
        ok: false,
        reason: 'subscribe_error',
        error: retryErr?.message || subErr?.message || 'Push subscription failed',
      };
    }
  }

  const json = subscription.toJSON();
  const endpoint = json?.endpoint || subscription.endpoint;
  const p256dh = json?.keys?.p256dh || '';
  const auth = json?.keys?.auth || '';

  if (!endpoint || !p256dh || !auth) {
    return { ok: false, reason: 'invalid_subscription' };
  }

  const rpcClient = client || (customer?.id ? customerSupabase : publicSupabase);
  const contact = resolveContactContext({ customerPhone, customerEmail, customer });

  const { error } = await rpcClient.rpc('upsert_push_subscription', {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_customer_phone: contact.phone,
    p_customer_email: contact.email,
    p_user_agent: navigator.userAgent || null,
    p_platform: resolvePlatformLabel(),
    p_is_active: true,
  });

  if (error) {
    return { ok: false, reason: 'rpc_error', error: error.message };
  }

  writePushPreference(true);
  return { ok: true, subscription };
}

export async function unsubscribeDeviceFromPush({ customer, client } = {}) {
  writePushPreference(false);
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return { ok: true };
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      const json = subscription.toJSON();
      const rpcClient = client || (customer?.id ? customerSupabase : publicSupabase);
      await rpcClient.rpc('upsert_push_subscription', {
        p_endpoint: json?.endpoint || subscription.endpoint,
        p_p256dh: json?.keys?.p256dh || '',
        p_auth: json?.keys?.auth || '',
        p_is_active: false,
      });
      await subscription.unsubscribe();
    }
  } catch {
    // ignore errors when unsubscribing locally
  }
  return { ok: true };
}

export async function syncExistingPushSubscription({
  vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY,
  customerPhone,
  customerEmail,
  customer,
  client,
} = {}) {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    Notification.permission !== 'granted'
  ) {
    return { ok: false, reason: 'not_granted' };
  }

  try {
    const existingReg = await navigator.serviceWorker.getRegistration();
    if (!existingReg) {
      await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    }
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription && vapidPublicKey) {
      try {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      } catch {
        subscription = null;
      }
    }
    if (!subscription) return { ok: false, reason: 'no_subscription' };

    const json = subscription.toJSON();
    const endpoint = json?.endpoint || subscription.endpoint;
    const p256dh = json?.keys?.p256dh || '';
    const auth = json?.keys?.auth || '';
    if (!endpoint || !p256dh || !auth) return { ok: false, reason: 'invalid_subscription' };

    const rpcClient = client || (customer?.id ? customerSupabase : publicSupabase);
    const contact = resolveContactContext({ customerPhone, customerEmail, customer });

    const { error } = await rpcClient.rpc('upsert_push_subscription', {
      p_endpoint: endpoint,
      p_p256dh: p256dh,
      p_auth: auth,
      p_customer_phone: contact.phone,
      p_customer_email: contact.email,
      p_user_agent: navigator.userAgent || null,
      p_platform: resolvePlatformLabel(),
      p_is_active: true,
    });
    if (error) return { ok: false, reason: 'rpc_error', error: error.message };
    writePushPreference(true);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'sync_failed' };
  }
}

export async function showLocalOrderNotification({ title, body, orderId, url } = {}) {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    Notification.permission !== 'granted'
  ) {
    return { ok: false, reason: 'not_granted' };
  }

  try {
    const existingReg = await navigator.serviceWorker.getRegistration();
    if (!existingReg) {
      await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    }
    const registration = await navigator.serviceWorker.ready;
    if (!registration?.showNotification) {
      return { ok: false, reason: 'unsupported' };
    }
    const cleanId = String(orderId || '').trim();
    const targetUrl = url || (cleanId ? `/orders/${encodeURIComponent(cleanId)}` : '/orders?tab=history');
    await registration.showNotification(title || `Order ${cleanId} confirmed!`, {
      body: body || 'Payment received — our kitchen has started preparing your order.',
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-192x192.png',
      tag: cleanId ? `order-${cleanId}` : 'smokeyhut-order',
      data: { url: targetUrl, orderId: cleanId },
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: 'show_failed' };
  }
}
