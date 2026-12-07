import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  getPushSupportState,
  subscribeDeviceToPush,
  urlBase64ToUint8Array,
} from './pushNotifications';

describe('urlBase64ToUint8Array', () => {
  it('converts a URL-safe base64 VAPID key into a Uint8Array', () => {
    // 65-byte uncompressed EC point base64url sample
    const sample = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
    const arr = urlBase64ToUint8Array(sample);
    expect(arr).toBeInstanceOf(Uint8Array);
    expect(arr.length).toBe(65);
    expect(arr[0]).toBe(0x04);
  });
});

describe('getPushSupportState', () => {
  it('returns ios_install_required when on iOS outside standalone mode', () => {
    expect(
      getPushSupportState({
        windowObj: {},
        navigatorObj: {},
        isIos: true,
        isStandalone: false,
      })
    ).toBe('ios_install_required');
  });

  it('returns unsupported when Notification / PushManager / serviceWorker are missing', () => {
    expect(
      getPushSupportState({
        windowObj: {},
        navigatorObj: {},
        isIos: false,
        isStandalone: false,
      })
    ).toBe('unsupported');
  });

  it('returns Notification.permission when supported', () => {
    expect(
      getPushSupportState({
        windowObj: { Notification: { permission: 'granted' }, PushManager: function () {} },
        navigatorObj: { serviceWorker: {} },
        isIos: true,
        isStandalone: true,
      })
    ).toBe('granted');
  });
});

describe('subscribeDeviceToPush', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns missing_vapid_key when VAPID public key is empty', async () => {
    const notif = { permission: 'granted' };
    vi.stubGlobal('window', { Notification: notif, PushManager: function () {} });
    vi.stubGlobal('navigator', { serviceWorker: {} });
    vi.stubGlobal('Notification', notif);

    const res = await subscribeDeviceToPush({ vapidPublicKey: '' });
    expect(res).toEqual({ ok: false, reason: 'missing_vapid_key' });
  });

  it('subscribes and calls upsert_push_subscription RPC on success', async () => {
    const fakeSub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
      }),
    };
    const pushManager = {
      getSubscription: vi.fn().mockResolvedValue(null),
      subscribe: vi.fn().mockResolvedValue(fakeSub),
    };
    const notif = {
      permission: 'default',
      requestPermission: vi.fn().mockResolvedValue('granted'),
    };
    vi.stubGlobal('window', { Notification: notif, PushManager: function () {} });
    vi.stubGlobal('Notification', notif);
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14)',
      serviceWorker: {
        ready: Promise.resolve({ pushManager }),
      },
    });

    const rpc = vi.fn().mockResolvedValue({ data: { ok: true }, error: null });
    const res = await subscribeDeviceToPush({
      vapidPublicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
      customerPhone: '+2348012345678',
      customerEmail: 'Test@Example.com',
      client: { rpc },
    });

    expect(res.ok).toBe(true);
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('upsert_push_subscription', {
      p_endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      p_p256dh: 'p256dh-key',
      p_auth: 'auth-key',
      p_customer_phone: '08012345678',
      p_customer_email: 'test@example.com',
      p_user_agent: 'Mozilla/5.0 (Linux; Android 14)',
      p_platform: 'android',
      p_is_active: true,
    });
  });
});
