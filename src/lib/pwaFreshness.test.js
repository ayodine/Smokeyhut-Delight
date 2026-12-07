import { describe, it, expect, vi } from 'vitest';
import {
  checkForNewBuildAndRefresh,
  isProtectedCheckoutPath,
  purgeClientCaches,
  shouldReloadOnControllerChange,
} from './pwaFreshness';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe('pwaFreshness cache purge & auto-reload', () => {
  it('detects checkout and payment-success paths as protected from interrupting reload', () => {
    expect(isProtectedCheckoutPath('/checkout')).toBe(true);
    expect(isProtectedCheckoutPath('/checkout?itemId=7')).toBe(true);
    expect(isProtectedCheckoutPath('/payment-success')).toBe(true);
    expect(isProtectedCheckoutPath('/payment/success')).toBe(true);
    expect(isProtectedCheckoutPath('/')).toBe(false);
    expect(isProtectedCheckoutPath('/menu')).toBe(false);
  });

  it('purges CacheStorage and stale catalog cache while preserving cart and user profile', async () => {
    const deleted = [];
    const cachesObj = {
      keys: vi.fn().mockResolvedValue(['smokeyhut-v3-pwa-4', 'other-cache']),
      delete: vi.fn((k) => {
        deleted.push(k);
        return Promise.resolve(true);
      }),
    };
    const storageObj = createMemoryStorage({
      smokeyhut_catalog_cache: '{"stale":true}',
      smokeyhut_cart: '[{"id":7,"qty":2}]',
      smokeyhut_customer_profile: '{"firstName":"Biola"}',
    });
    const postMessage = vi.fn();

    await purgeClientCaches({
      cachesObj,
      storageObj,
      swController: { postMessage },
    });

    expect(deleted).toEqual(['smokeyhut-v3-pwa-4', 'other-cache']);
    expect(postMessage).toHaveBeenCalledWith({ type: 'PURGE_CACHE' });
    expect(storageObj.getItem('smokeyhut_catalog_cache')).toBeNull();
    expect(storageObj.getItem('smokeyhut_cart')).toBe('[{"id":7,"qty":2}]');
    expect(storageObj.getItem('smokeyhut_customer_profile')).toBe('{"firstName":"Biola"}');
  });

  it('purges caches and reloads once when /version.json reports a newer build', async () => {
    const cachesObj = {
      keys: vi.fn().mockResolvedValue(['smokeyhut-v3-pwa-4']),
      delete: vi.fn().mockResolvedValue(true),
    };
    const storageObj = createMemoryStorage({ smokeyhut_catalog_cache: 'old' });
    const sessionStorageObj = createMemoryStorage();
    const reloadFn = vi.fn();
    const swUpdate = vi.fn().mockResolvedValue();
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '2026.11.24-new' }),
    });

    const first = await checkForNewBuildAndRefresh({
      currentBuildId: '2026.11.24-old',
      fetchFn,
      pathname: '/menu',
      sessionStorageObj,
      cachesObj,
      storageObj,
      reloadFn,
      swRegistration: { update: swUpdate },
    });

    expect(first).toEqual({
      updated: true,
      reloaded: true,
      remoteVersion: '2026.11.24-new',
    });
    expect(cachesObj.delete).toHaveBeenCalledWith('smokeyhut-v3-pwa-4');
    expect(swUpdate).toHaveBeenCalledTimes(1);
    expect(reloadFn).toHaveBeenCalledTimes(1);
    expect(sessionStorageObj.getItem('smokeyhut_reloaded_build')).toBe('2026.11.24-new');

    // Second check for the same remote build must NOT loop-reload
    const second = await checkForNewBuildAndRefresh({
      currentBuildId: '2026.11.24-old',
      fetchFn,
      pathname: '/menu',
      sessionStorageObj,
      cachesObj,
      storageObj,
      reloadFn,
    });

    expect(second).toEqual({
      updated: true,
      reloaded: false,
      alreadyReloaded: true,
      remoteVersion: '2026.11.24-new',
    });
    expect(reloadFn).toHaveBeenCalledTimes(1);
  });

  it('purges caches silently but defers reload on /checkout and /payment-success', async () => {
    const cachesObj = {
      keys: vi.fn().mockResolvedValue(['smokeyhut-v3-pwa-4']),
      delete: vi.fn().mockResolvedValue(true),
    };
    const reloadFn = vi.fn();
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '2026.11.24-new' }),
    });

    const res = await checkForNewBuildAndRefresh({
      currentBuildId: '2026.11.24-old',
      fetchFn,
      pathname: '/checkout',
      sessionStorageObj: createMemoryStorage(),
      cachesObj,
      storageObj: createMemoryStorage(),
      reloadFn,
    });

    expect(res).toEqual({
      updated: true,
      reloaded: false,
      deferred: true,
      remoteVersion: '2026.11.24-new',
    });
    expect(cachesObj.delete).toHaveBeenCalledWith('smokeyhut-v3-pwa-4');
    expect(reloadFn).not.toHaveBeenCalled();
  });

  it('does nothing when /version.json matches current build', async () => {
    const cachesObj = {
      keys: vi.fn(),
      delete: vi.fn(),
    };
    const reloadFn = vi.fn();
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '2026.11.24-same' }),
    });

    const res = await checkForNewBuildAndRefresh({
      currentBuildId: '2026.11.24-same',
      fetchFn,
      pathname: '/',
      sessionStorageObj: createMemoryStorage(),
      cachesObj,
      storageObj: createMemoryStorage(),
      reloadFn,
    });

    expect(res).toEqual({ updated: false, reloaded: false });
    expect(cachesObj.keys).not.toHaveBeenCalled();
    expect(reloadFn).not.toHaveBeenCalled();
  });

  it('does NOT reload on first-visit SW claim when no prior controller existed', () => {
    expect(
      shouldReloadOnControllerChange({
        hadController: false,
        pathname: '/',
        sessionStorageObj: createMemoryStorage(),
        now: 100_000,
      })
    ).toBe(false);
  });

  it('blocks a follow-up controllerchange reload within 30s after checkForNewBuildAndRefresh reloads', async () => {
    const cachesObj = {
      keys: vi.fn().mockResolvedValue([]),
      delete: vi.fn().mockResolvedValue(true),
    };
    const storageObj = createMemoryStorage();
    const sessionStorageObj = createMemoryStorage();
    const reloadFn = vi.fn();
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '2026.12.05-fresh' }),
    });

    const first = await checkForNewBuildAndRefresh({
      currentBuildId: '2026.12.05-old',
      fetchFn,
      pathname: '/',
      sessionStorageObj,
      cachesObj,
      storageObj,
      reloadFn,
    });

    expect(first.reloaded).toBe(true);
    expect(reloadFn).toHaveBeenCalledTimes(1);

    // Racing controllerchange within 30s must NOT trigger a second reload
    expect(
      shouldReloadOnControllerChange({
        hadController: true,
        pathname: '/',
        sessionStorageObj,
        now: Date.now(),
      })
    ).toBe(false);
  });
});
