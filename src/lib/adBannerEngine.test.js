import { describe, expect, it } from 'vitest';
import {
  getEligibleBannersForPlacement,
  interleaveInlineBanners,
  isPopupEligibleByFrequencyCap,
  isProtectedAdRoute,
  markPopupSeen,
} from './adBannerEngine';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
}

describe('adBannerEngine', () => {
  it('suppresses ads on checkout, payment, and onboarding routes', () => {
    expect(isProtectedAdRoute('/checkout')).toBe(true);
    expect(isProtectedAdRoute('/payment/success')).toBe(true);
    expect(isProtectedAdRoute('/onboarding/signup')).toBe(true);
    expect(isProtectedAdRoute('/address')).toBe(true);
    expect(isProtectedAdRoute('/')).toBe(false);
    expect(isProtectedAdRoute('/menu')).toBe(false);
  });

  it('filters by placement, device target, schedule window, and sorts strictly by sort_order', () => {
    const now = Date.UTC(2026, 11, 5, 12, 0, 0);
    const banners = [
      {
        id: 'b-second',
        image_url: 'https://cdn/2.png',
        placement: 'popup_overlay',
        target_devices: 'mobile_pwa',
        target_pages: ['/'],
        sort_order: 2,
        is_active: true,
      },
      {
        id: 'b-first',
        image_url: 'https://cdn/1.png',
        placement: 'popup_overlay',
        target_devices: 'all',
        target_pages: ['all'],
        sort_order: 0,
        is_active: true,
      },
      {
        id: 'b-desktop-only',
        image_url: 'https://cdn/desktop.png',
        placement: 'popup_overlay',
        target_devices: 'desktop',
        target_pages: ['all'],
        sort_order: 1,
        is_active: true,
      },
      {
        id: 'b-future',
        image_url: 'https://cdn/future.png',
        placement: 'popup_overlay',
        target_devices: 'all',
        target_pages: ['all'],
        starts_at: new Date(now + 60 * 60 * 1000).toISOString(),
        sort_order: 0,
        is_active: true,
      },
      {
        id: 'b-heading',
        image_url: 'https://cdn/heading.png',
        placement: 'heading_banner',
        target_devices: 'all',
        target_pages: ['/menu'],
        sort_order: 0,
        is_active: true,
      },
    ];

    const mobilePopups = getEligibleBannersForPlacement(banners, {
      placement: 'popup_overlay',
      pathname: '/',
      isDesktop: false,
      nowMs: now,
      storage: createMemoryStorage(),
      sessionStore: createMemoryStorage(),
    });
    expect(mobilePopups.map((b) => b.id)).toEqual(['b-first', 'b-second']);

    const desktopMenuHeading = getEligibleBannersForPlacement(banners, {
      placement: 'heading_banner',
      pathname: '/shop',
      isDesktop: true,
      nowMs: now,
    });
    expect(desktopMenuHeading.map((b) => b.id)).toEqual(['b-heading']);
  });

  it('enforces session and 24-hour frequency caps cleanly', () => {
    const storage = createMemoryStorage();
    const sessionStore = createMemoryStorage();
    const now = Date.UTC(2026, 11, 5, 12, 0, 0);

    const sessionBanner = { id: 'p-sess', frequency_cap: 'once_per_session' };
    const dailyBanner = { id: 'p-day', frequency_cap: 'once_per_day' };
    const alwaysBanner = { id: 'p-always', frequency_cap: 'every_visit' };

    expect(isPopupEligibleByFrequencyCap(sessionBanner, { storage, sessionStore, nowMs: now })).toBe(true);
    markPopupSeen(['p-sess', 'p-day', 'p-always'], { storage, sessionStore, nowMs: now });

    expect(isPopupEligibleByFrequencyCap(sessionBanner, { storage, sessionStore, nowMs: now })).toBe(false);
    expect(isPopupEligibleByFrequencyCap(dailyBanner, { storage, sessionStore, nowMs: now + 3600_000 })).toBe(false);
    expect(isPopupEligibleByFrequencyCap(dailyBanner, { storage, sessionStore, nowMs: now + 25 * 3600_000 })).toBe(true);
    expect(isPopupEligibleByFrequencyCap(alwaysBanner, { storage, sessionStore, nowMs: now })).toBe(true);
  });

  it('interleaves inline product banners after the configured row without losing trailing banners', () => {
    const products = Array.from({ length: 7 }, (_, i) => ({ id: `p${i + 1}` }));
    const inlineBanners = [
      { id: 'ad-row1', inline_after_row: 1 },
      { id: 'ad-row4', inline_after_row: 4 },
    ];

    const mixed = interleaveInlineBanners(products, inlineBanners, 3);
    expect(mixed.map((entry) => (entry.type === 'product' ? entry.product.id : `AD:${entry.banner.id}`))).toEqual([
      'p1',
      'p2',
      'p3',
      'AD:ad-row1',
      'p4',
      'p5',
      'p6',
      'p7',
      'AD:ad-row4',
    ]);
  });
});
