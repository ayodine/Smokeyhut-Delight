import { describe, it, expect } from 'vitest';
import {
  applySvgColorMap,
  getDiscountPercent,
  resolveProductBadgeLayout,
  sanitizeSvgMarkup,
} from './productBadges';

describe('productBadges helper (strict Badge Studio opt-in)', () => {
  it('computes discount percent from compare_price', () => {
    expect(getDiscountPercent({ price: 22500, compare_price: 25000 })).toBe(10);
    expect(getDiscountPercent({ price: 118000, compare_price: 132500 })).toBe(11);
  });

  it('renders ZERO badges for legacy badge strings, compare_price, or free_shipping when not enabled in Badge Studio', () => {
    // Party Pack with compare_price only
    expect(
      resolveProductBadgeLayout({
        id: 17,
        name: 'PARTY PACK',
        price: 118000,
        compare_price: 132500,
        badge: null,
        badge_config: {},
      })
    ).toEqual([]);

    // Ember Trio with legacy badge string + compare_price
    expect(
      resolveProductBadgeLayout({
        id: 35,
        name: 'EMBER TRIO',
        price: 33500,
        compare_price: 37500,
        badge: 'CHRISTMAS SPECIAL',
        badge_config: {},
      })
    ).toEqual([]);

    // Free shipping product with empty badge_config
    expect(
      resolveProductBadgeLayout({
        id: 99,
        name: 'Sample Dish',
        price: 15000,
        free_shipping: true,
        badge_config: {},
      })
    ).toEqual([]);
  });

  it('renders custom shape badge and discount badge when explicitly enabled in badge_config', () => {
    const layout = resolveProductBadgeLayout({
      price: 22500,
      compare_price: 25000,
      badge_config: {
        version: 2,
        custom: {
          enabled: true,
          mode: 'shape',
          text: 'Free Delivery',
          bgColor: '#FEB012',
          textColor: '#1C1917',
          shape: 'pill',
          x: 94,
          y: 6,
        },
        discount: {
          enabled: true,
          mode: 'shape',
          bgColor: '#c0201f',
          textColor: '#ffffff',
          shape: 'burst',
          x: 10,
          y: 10,
        },
      },
    });

    expect(layout).toEqual([
      {
        slot: 'custom',
        mode: 'shape',
        label: 'Free Delivery',
        discountPercent: 0,
        bgColor: '#feb012',
        textColor: '#1c1917',
        shape: 'pill',
        x: 94,
        y: 6,
      },
      {
        slot: 'discount',
        mode: 'shape',
        label: '10% OFF',
        discountPercent: 10,
        bgColor: '#c0201f',
        textColor: '#ffffff',
        shape: 'burst',
        x: 10,
        y: 10,
      },
    ]);
  });

  it('renders sanitized imported SVG badges and strips unsafe scripts/handlers', () => {
    const dirtySvg =
      '<svg viewBox="0 0 40 20" onclick="alert(1)"><script>alert(2)</script><rect width="40" height="20" fill="#c0201f"/></svg>';
    const cleaned = sanitizeSvgMarkup(dirtySvg);

    expect(cleaned).not.toContain('<script');
    expect(cleaned).not.toContain('onclick');
    expect(cleaned).toContain('xmlns="http://www.w3.org/2000/svg"');

    const layout = resolveProductBadgeLayout({
      price: 15000,
      badge_config: {
        version: 2,
        custom: {
          enabled: true,
          mode: 'svg',
          svgMarkup: dirtySvg,
          svgSizePct: 40,
          x: 50,
          y: 12,
        },
      },
    });

    expect(layout).toHaveLength(1);
    expect(layout[0]).toMatchObject({
      slot: 'custom',
      mode: 'svg',
      svgSizePct: 40,
      x: 50,
      y: 12,
    });
    expect(layout[0].svgDataUri).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
  });

  it('remaps individual colors inside an imported SVG without flattening or overlaying text', () => {
    const sampleSvg =
      '<svg viewBox="0 0 60 30"><path d="M0 0h60v30H0z" fill="#feb012"/><path d="M5 5h50" fill="#1c1917"/></svg>';

    const recolored = applySvgColorMap(sampleSvg, {
      '#feb012': '#c0201f',
      '#1c1917': '#ffffff',
    });

    expect(recolored).toContain('fill="#c0201f"');
    expect(recolored).toContain('fill="#ffffff"');

    const layout = resolveProductBadgeLayout({
      price: 15000,
      badge_config: {
        version: 2,
        custom: {
          enabled: true,
          mode: 'svg',
          svgMarkup: sampleSvg,
          svgColorMap: { '#feb012': '#c0201f', '#1c1917': '#ffffff' },
          svgSizePct: 44,
          x: 12,
          y: 8,
        },
      },
    });

    expect(layout).toHaveLength(1);
    expect(layout[0]).toMatchObject({
      slot: 'custom',
      mode: 'svg',
      svgSizePct: 44,
    });
    expect(layout[0].overlayText).toBeUndefined();
    expect(decodeURIComponent(layout[0].svgDataUri)).toContain('fill="#c0201f"');
    expect(decodeURIComponent(layout[0].svgDataUri)).toContain('fill="#ffffff"');
  });
});
