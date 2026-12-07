import { describe, it, expect } from 'vitest';
import {
  PWA_DISMISS_COOLDOWN_MS,
  PWA_INSTALL_DISMISSED_KEY,
  PWA_INSTALLED_KEY,
  detectPwaPlatform,
  readPwaInstallState,
  shouldShowFirstTimeInstallPrompt,
  writePwaInstallDismissed,
  writePwaInstalled,
} from './pwaInstall';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe('detectPwaPlatform', () => {
  it('detects iPhone Safari in browser tab vs standalone', () => {
    const ua =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
    expect(
      detectPwaPlatform({ userAgent: ua, standaloneMedia: false, navigatorStandalone: false })
    ).toEqual({
      isIos: true,
      isAndroid: false,
      isMobile: true,
      isSafari: true,
      isStandalone: false,
      isNarrowViewport: false,
    });

    expect(
      detectPwaPlatform({ userAgent: ua, standaloneMedia: false, navigatorStandalone: true })
    ).toMatchObject({
      isIos: true,
      isStandalone: true,
    });
  });

  it('detects iPadOS desktop UA with touch points as iOS', () => {
    const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
    expect(detectPwaPlatform({ userAgent: ua, maxTouchPoints: 5, standaloneMedia: false })).toMatchObject({
      isIos: true,
      isMobile: true,
      isSafari: true,
    });
  });

  it('detects Android Chrome correctly', () => {
    const ua =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
    expect(detectPwaPlatform({ userAgent: ua, standaloneMedia: false })).toEqual({
      isIos: false,
      isAndroid: true,
      isMobile: true,
      isSafari: false,
      isStandalone: false,
      isNarrowViewport: false,
    });
  });

  it('detects Desktop browser as non-mobile', () => {
    const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36';
    expect(detectPwaPlatform({ userAgent: ua, maxTouchPoints: 0, standaloneMedia: false })).toMatchObject({
      isIos: false,
      isAndroid: false,
      isMobile: false,
      isStandalone: false,
    });
  });
});

describe('shouldShowFirstTimeInstallPrompt', () => {
  it('shows on mobile or narrow viewport after onboarding even without beforeinstallprompt', () => {
    expect(
      shouldShowFirstTimeInstallPrompt({
        isMobile: true,
        isStandalone: false,
        onboardingCompleted: true,
        hasNativePrompt: true,
        dismissedAt: null,
        installed: false,
      })
    ).toBe(true);

    expect(
      shouldShowFirstTimeInstallPrompt({
        isMobile: true,
        isStandalone: false,
        onboardingCompleted: true,
        hasNativePrompt: false,
        dismissedAt: null,
        installed: false,
      })
    ).toBe(true);

    expect(
      shouldShowFirstTimeInstallPrompt({
        isMobile: false,
        isNarrowViewport: true,
        isStandalone: false,
        onboardingCompleted: true,
        hasNativePrompt: false,
        dismissedAt: null,
        installed: false,
      })
    ).toBe(true);
  });

  it('hides before onboarding completes, on wide desktop without prompt, when standalone, or when installed', () => {
    expect(
      shouldShowFirstTimeInstallPrompt({
        isMobile: true,
        isStandalone: false,
        onboardingCompleted: false,
        hasNativePrompt: true,
      })
    ).toBe(false);

    expect(
      shouldShowFirstTimeInstallPrompt({
        isMobile: false,
        isNarrowViewport: false,
        isStandalone: false,
        onboardingCompleted: true,
        hasNativePrompt: false,
      })
    ).toBe(false);

    expect(
      shouldShowFirstTimeInstallPrompt({
        isMobile: false,
        isNarrowViewport: false,
        isStandalone: false,
        onboardingCompleted: true,
        hasNativePrompt: true,
      })
    ).toBe(true);

    expect(
      shouldShowFirstTimeInstallPrompt({
        isMobile: true,
        isStandalone: true,
        onboardingCompleted: true,
        hasNativePrompt: false,
      })
    ).toBe(false);

    expect(
      shouldShowFirstTimeInstallPrompt({
        isMobile: true,
        isStandalone: false,
        onboardingCompleted: true,
        hasNativePrompt: true,
        installed: true,
      })
    ).toBe(false);
  });

  it('respects dismiss cooldown and re-allows after cooldown expires', () => {
    const now = 1_700_000_000_000;
    expect(
      shouldShowFirstTimeInstallPrompt({
        isMobile: true,
        isStandalone: false,
        onboardingCompleted: true,
        hasNativePrompt: true,
        isIos: false,
        dismissedAt: now - 1000,
        installed: false,
        now,
      })
    ).toBe(false);

    expect(
      shouldShowFirstTimeInstallPrompt({
        isMobile: true,
        isStandalone: false,
        onboardingCompleted: true,
        hasNativePrompt: true,
        isIos: false,
        dismissedAt: now - PWA_DISMISS_COOLDOWN_MS - 1,
        installed: false,
        now,
      })
    ).toBe(true);
  });
});

describe('readPwaInstallState / write helpers', () => {
  it('persists dismissedAt and installed state in storage', () => {
    const store = createMemoryStorage();
    expect(readPwaInstallState(store)).toEqual({ dismissedAt: null, installed: false });

    writePwaInstallDismissed(123456, store);
    expect(store.getItem(PWA_INSTALL_DISMISSED_KEY)).toBe('123456');

    writePwaInstalled(store);
    expect(store.getItem(PWA_INSTALLED_KEY)).toBe('1');
    expect(readPwaInstallState(store)).toEqual({ dismissedAt: 123456, installed: true });
  });
});
