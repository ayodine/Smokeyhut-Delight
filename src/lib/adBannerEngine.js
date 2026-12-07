const SESSION_SEEN_KEY = 'smokeyhut_popup_session_seen_v1';
const LOCAL_SEEN_KEY = 'smokeyhut_popup_local_seen_v1';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const PROTECTED_ROUTE_PREFIXES = [
  '/checkout',
  '/payment',
  '/onboarding',
  '/address',
  '/admin',
  '/ops',
  '/login',
  '/signup',
];

/**
 * Returns true on checkout, onboarding, payment, or dashboard routes where
 * promotional pop-ups or banners must never interrupt the user flow.
 */
export function isProtectedAdRoute(pathname = '/') {
  const clean = String(pathname || '/').trim().toLowerCase();
  return PROTECTED_ROUTE_PREFIXES.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`)
  );
}

/**
 * Normalizes routes so `/shop` aliases `/menu` cleanly for page targeting.
 */
export function normalizeRouteForTarget(pathname = '/') {
  let clean = String(pathname || '/').trim().toLowerCase();
  if (!clean.startsWith('/')) clean = `/${clean}`;
  if (clean.length > 1 && clean.endsWith('/')) {
    clean = clean.slice(0, -1);
  }
  if (clean === '/shop' || clean.startsWith('/shop/')) {
    return '/menu';
  }
  return clean;
}

export function matchesDeviceTarget(banner, isDesktop = false) {
  const target = String(banner?.target_devices || 'all').toLowerCase();
  if (target === 'desktop') return Boolean(isDesktop);
  if (target === 'mobile_pwa') return !isDesktop;
  return true;
}

export function matchesPageTarget(banner, pathname = '/') {
  const pages = Array.isArray(banner?.target_pages) && banner.target_pages.length > 0
    ? banner.target_pages
    : ['all'];
  const normalizedPages = pages.map((p) => String(p || '').trim().toLowerCase());
  if (normalizedPages.includes('all') || normalizedPages.includes('*')) return true;

  const current = normalizeRouteForTarget(pathname);
  return normalizedPages.some((p) => {
    const target = normalizeRouteForTarget(p);
    if (target === '/') return current === '/';
    return current === target || current.startsWith(`${target}/`);
  });
}

export function isBannerWithinSchedule(banner, nowMs = Date.now()) {
  if (!banner || banner.is_active === false) return false;
  if (banner.starts_at) {
    const startMs = new Date(banner.starts_at).getTime();
    if (Number.isFinite(startMs) && nowMs < startMs) return false;
  }
  if (banner.ends_at) {
    const endMs = new Date(banner.ends_at).getTime();
    if (Number.isFinite(endMs) && nowMs > endMs) return false;
  }
  return true;
}

function safeReadMap(store, key) {
  if (!store || typeof store.getItem !== 'function') return {};
  try {
    const raw = store.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function safeWriteMap(store, key, map) {
  if (!store || typeof store.setItem !== 'function') return;
  try {
    store.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function isPopupEligibleByFrequencyCap(
  banner,
  {
    storage = typeof localStorage !== 'undefined' ? localStorage : null,
    sessionStore = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    nowMs = Date.now(),
  } = {}
) {
  const id = String(banner?.id || '');
  if (!id) return false;
  const cap = String(banner?.frequency_cap || 'once_per_session');
  if (cap === 'every_visit') return true;

  if (cap === 'once_per_session') {
    const seen = safeReadMap(sessionStore, SESSION_SEEN_KEY);
    return !seen[id];
  }

  const localSeen = safeReadMap(storage, LOCAL_SEEN_KEY);
  const lastSeenAt = Number(localSeen[id] || 0);
  if (!lastSeenAt) return true;
  if (cap === 'once_ever') return false;
  if (cap === 'once_per_day') {
    return nowMs - lastSeenAt >= ONE_DAY_MS;
  }
  return true;
}

export function markPopupSeen(
  bannerIds,
  {
    storage = typeof localStorage !== 'undefined' ? localStorage : null,
    sessionStore = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    nowMs = Date.now(),
  } = {}
) {
  const ids = (Array.isArray(bannerIds) ? bannerIds : [bannerIds])
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  if (ids.length === 0) return;

  const sessMap = safeReadMap(sessionStore, SESSION_SEEN_KEY);
  const localMap = safeReadMap(storage, LOCAL_SEEN_KEY);
  ids.forEach((id) => {
    sessMap[id] = nowMs;
    localMap[id] = nowMs;
  });
  safeWriteMap(sessionStore, SESSION_SEEN_KEY, sessMap);
  safeWriteMap(storage, LOCAL_SEEN_KEY, localMap);
}

/**
 * Filters and sorts active ads by `sort_order ASC, created_at DESC` for a given placement slot.
 */
export function getEligibleBannersForPlacement(
  banners = [],
  {
    placement = 'popup_overlay',
    pathname = '/',
    isDesktop = false,
    nowMs = Date.now(),
    storage = typeof localStorage !== 'undefined' ? localStorage : null,
    sessionStore = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    ignoreFrequencyCap = false,
  } = {}
) {
  if (!Array.isArray(banners) || banners.length === 0) return [];
  if (isProtectedAdRoute(pathname)) return [];

  return banners
    .filter((b) => {
      if (!b || !b.image_url) return false;
      if ((b.placement || 'popup_overlay') !== placement) return false;
      if (!isBannerWithinSchedule(b, nowMs)) return false;
      if (!matchesDeviceTarget(b, isDesktop)) return false;
      if (placement !== 'inline_product' && !matchesPageTarget(b, pathname)) return false;
      if (placement === 'popup_overlay' && !ignoreFrequencyCap) {
        return isPopupEligibleByFrequencyCap(b, { storage, sessionStore, nowMs });
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      const orderDiff = Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
      if (orderDiff !== 0) return orderDiff;
      const aTs = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bTs = b.created_at ? new Date(b.created_at).getTime() : 0;
      return bTs - aTs;
    });
}

/**
 * Interleaves full-width inline product ads cleanly after `inline_after_row * columnsCount` items.
 */
export function interleaveInlineBanners(products = [], inlineBanners = [], columnsCount = 3) {
  const safeProducts = Array.isArray(products) ? products : [];
  const safeBanners = Array.isArray(inlineBanners) ? inlineBanners : [];
  if (safeProducts.length === 0 || safeBanners.length === 0) {
    return safeProducts.map((product) => ({ type: 'product', product }));
  }

  const cols = Math.max(1, Number(columnsCount) || 3);
  const buckets = new Map();
  const tailBanners = [];

  safeBanners.forEach((banner) => {
    const afterRow = Math.max(1, Number(banner?.inline_after_row) || 2);
    const insertAfterCount = afterRow * cols;
    if (insertAfterCount >= safeProducts.length) {
      tailBanners.push(banner);
    } else {
      const list = buckets.get(insertAfterCount) || [];
      list.push(banner);
      buckets.set(insertAfterCount, list);
    }
  });

  const out = [];
  safeProducts.forEach((product, idx) => {
    out.push({ type: 'product', product });
    const countSoFar = idx + 1;
    const dueBanners = buckets.get(countSoFar);
    if (dueBanners && dueBanners.length > 0) {
      dueBanners.forEach((banner) => out.push({ type: 'banner', banner }));
    }
  });

  tailBanners.forEach((banner) => out.push({ type: 'banner', banner }));
  return out;
}
