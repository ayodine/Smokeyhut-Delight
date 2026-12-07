/* global __APP_BUILD_ID__ */
const RELOADED_BUILD_KEY = 'smokeyhut_reloaded_build';
const LAST_FRESHNESS_RELOAD_KEY = 'smokeyhut_last_freshness_reload_ts';
const RELOAD_COOLDOWN_MS = 30_000;
const CATALOG_CACHE_KEY = 'smokeyhut_catalog_cache';
const UPDATE_CHECK_THROTTLE_MS = 30_000;

/**
 * Returns true for routes where interrupting the page with a hard reload
 * could abort an in-progress payment or order confirmation.
 */
export function isProtectedCheckoutPath(pathname = '') {
  const p = String(pathname || '').toLowerCase();
  return p.startsWith('/checkout') || p.startsWith('/payment-success') || p.startsWith('/payment/success');
}

function isWithinReloadCooldown(sessionStorageObj, now = Date.now()) {
  try {
    const prevTs = Number(sessionStorageObj?.getItem?.(LAST_FRESHNESS_RELOAD_KEY) || 0);
    return prevTs > 0 && now - prevTs < RELOAD_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function recordFreshnessReload(sessionStorageObj, now = Date.now()) {
  try {
    sessionStorageObj?.setItem?.(LAST_FRESHNESS_RELOAD_KEY, String(now));
  } catch {
    // Ignore sessionStorage unavailability
  }
}

/**
 * Guards SW `controllerchange` reloads so first-visit activation (`!hadController`),
 * checkout/payment routes, and rapid double-reloads within 30s never trigger a reload.
 */
export function shouldReloadOnControllerChange({
  hadController = false,
  pathname = '/',
  sessionStorageObj = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  now = Date.now(),
} = {}) {
  if (!hadController) return false;
  if (isProtectedCheckoutPath(pathname)) return false;
  if (isWithinReloadCooldown(sessionStorageObj, now)) return false;
  return true;
}

/**
 * Purges CacheStorage and stale storefront catalog keys while preserving
 * auth tokens, cart items, saved address, and push notification preferences.
 */
export async function purgeClientCaches({
  cachesObj = typeof window !== 'undefined' ? window.caches : null,
  storageObj = typeof localStorage !== 'undefined' ? localStorage : null,
  swController = typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null,
} = {}) {
  try {
    if (cachesObj && typeof cachesObj.keys === 'function') {
      const keys = await cachesObj.keys();
      await Promise.all(keys.map((k) => cachesObj.delete(k)));
    }
  } catch {
    // Ignore CacheStorage errors on constrained browsers
  }

  try {
    if (swController && typeof swController.postMessage === 'function') {
      swController.postMessage({ type: 'PURGE_CACHE' });
    }
  } catch {
    // Ignore SW messaging errors
  }

  try {
    if (storageObj && typeof storageObj.removeItem === 'function') {
      storageObj.removeItem(CATALOG_CACHE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Checks /version.json against the currently running build ID.
 * When a newer build is live, purges caches and reloads once unless on checkout/payment.
 */
export async function checkForNewBuildAndRefresh({
  currentBuildId = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '',
  fetchFn = typeof fetch === 'function' ? fetch : null,
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/',
  sessionStorageObj = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  cachesObj = typeof window !== 'undefined' ? window.caches : null,
  storageObj = typeof localStorage !== 'undefined' ? localStorage : null,
  reloadFn = typeof window !== 'undefined' ? () => window.location.reload() : () => {},
  swRegistration = null,
  swController = typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null,
} = {}) {
  if (!fetchFn || !currentBuildId) {
    return { updated: false, reloaded: false };
  }

  let remote = null;
  try {
    const res = await fetchFn(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res || !res.ok) {
      return { updated: false, reloaded: false };
    }
    remote = await res.json();
  } catch {
    return { updated: false, reloaded: false };
  }

  const remoteVersion = String(remote?.version || '').trim();
  if (!remoteVersion || remoteVersion === currentBuildId) {
    return { updated: false, reloaded: false };
  }

  await purgeClientCaches({ cachesObj, storageObj, swController });
  try {
    if (swRegistration && typeof swRegistration.update === 'function') {
      await swRegistration.update();
    }
  } catch {
    // Non-fatal
  }

  if (isProtectedCheckoutPath(pathname)) {
    return { updated: true, reloaded: false, deferred: true, remoteVersion };
  }

  const now = Date.now();
  try {
    if (
      sessionStorageObj?.getItem?.(RELOADED_BUILD_KEY) === remoteVersion ||
      isWithinReloadCooldown(sessionStorageObj, now)
    ) {
      return { updated: true, reloaded: false, alreadyReloaded: true, remoteVersion };
    }
    sessionStorageObj?.setItem?.(RELOADED_BUILD_KEY, remoteVersion);
    recordFreshnessReload(sessionStorageObj, now);
  } catch {
    // Proceed even if sessionStorage is unavailable
  }

  reloadFn();
  return { updated: true, reloaded: true, remoteVersion };
}

/**
 * Registers the Service Worker with zero-cache SW updates, promotes waiting
 * workers immediately, and checks /version.json on wake/foreground events.
 */
export function initPwaFreshness() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;

  // Capture BEFORE register(): on a first visit this is false, so clients.claim() must not reload the page.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;
  let lastCheckAt = 0;
  let activeReg = null;

  const safeReload = () => {
    if (refreshing) return;
    if (isProtectedCheckoutPath(window.location.pathname)) return;
    refreshing = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const now = Date.now();
    if (
      !shouldReloadOnControllerChange({
        hadController,
        pathname: window.location.pathname,
        sessionStorageObj: window.sessionStorage,
        now,
      })
    ) {
      return;
    }
    recordFreshnessReload(window.sessionStorage, now);
    purgeClientCaches({
      swController: navigator.serviceWorker.controller,
    }).finally(safeReload);
  });

  const runFreshnessCheck = ({ force = false } = {}) => {
    const now = Date.now();
    if (!force && now - lastCheckAt < UPDATE_CHECK_THROTTLE_MS) return;
    lastCheckAt = now;

    if (activeReg && typeof activeReg.update === 'function') {
      activeReg.update().catch(() => {});
    }

    checkForNewBuildAndRefresh({
      swRegistration: activeReg,
      swController: navigator.serviceWorker.controller,
    }).catch(() => {});
  };

  const startRegistration = () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        activeReg = registration;

        if (registration.waiting && navigator.serviceWorker.controller) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              installing.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });

        runFreshnessCheck({ force: true });
      })
      .catch(() => {
        runFreshnessCheck({ force: true });
      });
  };

  if (typeof document !== 'undefined' && document.readyState === 'complete') {
    startRegistration();
  } else {
    window.addEventListener('load', startRegistration, { once: true });
  }

  window.addEventListener('focus', () => runFreshnessCheck());
  window.addEventListener('online', () => runFreshnessCheck({ force: true }));
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) runFreshnessCheck({ force: true });
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        runFreshnessCheck();
      }
    });
  }
}
