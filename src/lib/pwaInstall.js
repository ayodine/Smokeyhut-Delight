export const PWA_INSTALL_DISMISSED_KEY = 'smokeyhut_pwa_install_dismissed_at';
export const PWA_INSTALLED_KEY = 'smokeyhut_pwa_installed';
export const PWA_DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export function detectPwaPlatform(env = {}) {
  const nav = env.navigator ?? (typeof navigator !== 'undefined' ? navigator : null);
  const win = env.window ?? (typeof window !== 'undefined' ? window : null);

  const ua = String(env.userAgent ?? nav?.userAgent ?? '');
  const maxTouchPoints = Number(env.maxTouchPoints ?? nav?.maxTouchPoints ?? 0);
  const isIpadOs = /Macintosh/i.test(ua) && maxTouchPoints > 1;
  const isIos = /iphone|ipad|ipod/i.test(ua) || isIpadOs;
  const isAndroid = /android/i.test(ua);
  const isMobile = isIos || isAndroid || /mobile|mobi/i.test(ua);
  const isSafari = isIos && /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua);

  const standaloneMedia = typeof env.standaloneMedia === 'boolean'
    ? env.standaloneMedia
    : Boolean(win?.matchMedia?.('(display-mode: standalone)')?.matches);
  const navigatorStandalone = typeof env.navigatorStandalone === 'boolean'
    ? env.navigatorStandalone
    : Boolean(nav?.standalone);

  const isStandalone = standaloneMedia || navigatorStandalone;
  const innerWidth = typeof env.innerWidth === 'number'
    ? env.innerWidth
    : (typeof win?.innerWidth === 'number' ? win.innerWidth : null);
  const isNarrowViewport = innerWidth !== null ? innerWidth <= 768 : false;

  return {
    isIos,
    isAndroid,
    isMobile,
    isSafari,
    isStandalone,
    isNarrowViewport,
  };
}

export function readPwaInstallState(storage) {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return { dismissedAt: null, installed: false };
  try {
    const rawDismissed = store.getItem(PWA_INSTALL_DISMISSED_KEY);
    const dismissedAt = rawDismissed ? Number(rawDismissed) : null;
    const installed = store.getItem(PWA_INSTALLED_KEY) === '1';
    return {
      dismissedAt: Number.isFinite(dismissedAt) ? dismissedAt : null,
      installed,
    };
  } catch {
    return { dismissedAt: null, installed: false };
  }
}

export function writePwaInstallDismissed(now = Date.now(), storage) {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return;
  try {
    store.setItem(PWA_INSTALL_DISMISSED_KEY, String(now));
  } catch {
    // ignore storage quota errors
  }
}

export function writePwaInstalled(storage) {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return;
  try {
    store.setItem(PWA_INSTALLED_KEY, '1');
  } catch {
    // ignore storage quota errors
  }
}

export function shouldShowFirstTimeInstallPrompt({
  isMobile,
  isNarrowViewport = false,
  isStandalone,
  onboardingCompleted,
  hasNativePrompt = false,
  dismissedAt,
  installed,
  now = Date.now(),
  cooldownMs = PWA_DISMISS_COOLDOWN_MS,
}) {
  if (isStandalone || installed || !onboardingCompleted) {
    return false;
  }
  if (!isMobile && !isNarrowViewport && !hasNativePrompt) {
    return false;
  }
  if (dismissedAt && now - dismissedAt < cooldownMs) {
    return false;
  }
  return true;
}
