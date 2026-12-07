import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { layoutScript, starPath, stickerSpots } from './stickerSlapMath';
import SmokeyStickerFooter from './SmokeyStickerFooter';
import DesktopLayout from './DesktopLayout';

vi.mock('../DeliveryAreaSheet', () => ({
  default: () => null,
  readSavedDeliveryZone: () => ({ label: 'Sabo Yaba', price: 2000, isPickup: false }),
  writeSavedDeliveryZone: (z) => z,
}));

vi.mock('../CartSidebar', () => ({ default: () => null }));
vi.mock('./DesktopAppInstallModal', () => ({ default: () => null }));

vi.mock('../../context/CartContext', () => ({
  useCart: () => ({ items: [], total: 0, itemCount: 0, promoOffer: null }),
}));

vi.mock('../../context/CustomerAuthContext', () => ({
  useCustomerAuth: () => ({ user: null, loading: false, signInWithGoogle: vi.fn(), signOut: vi.fn() }),
}));

vi.mock('../../context/PwaInstallContext', () => ({
  usePwaInstall: () => ({ canPromptNative: false, isInstalled: false, triggerNativeInstall: vi.fn() }),
}));

describe('StickerSlapFooter', () => {
  it('lays out smokeyhut script strokes, starburst paths, and deterministic sticker spots', () => {
    const word = layoutScript('smokeyhut');
    expect(word.main.startsWith('M')).toBe(true);
    expect(word.extra).toHaveLength(1);
    expect(word.boxes).toHaveLength(9);
    expect(word.width).toBeGreaterThan(80);

    const star = starPath(11, 48, 30, 0, 0, 0.3, 7);
    expect(star.startsWith('M')).toBe(true);
    expect(star.endsWith('Z')).toBe(true);

    const spots = stickerSpots(word, 6, 3);
    expect(spots).toHaveLength(6);
    expect(stickerSpots(word, 6, 3)).toEqual(spots);
  });

  it('renders Smokeyhut Sticker Slap Footer with real branding and zero studio filler', () => {
    const html = renderToString(
      <MemoryRouter initialEntries={['/']}>
        <SmokeyStickerFooter />
      </MemoryRouter>
    );

    expect(html).toContain('Write smokeyhut again');
    expect(html).toContain('smokeyhut, home');
    expect(html).toContain('on the grill');
    expect(html).toContain('guinea fowl');
    expect(html).toContain('yaba kitchen');
    expect(html).toContain('13 McNeil Street,');
    expect(html).toContain('Sabo Yaba, Lagos State');
    expect(html).toContain('Smokeyhut04@gmail.com');
    expect(html).toContain('https://wa.me/2348141748281');
    expect(html).toContain('https://www.instagram.com/smokeyhut_delight/');
    expect(html).toContain('/figma-accordion/guineafowl.png');
    expect(html).toContain('/figma-accordion/smokey-rice.png');
    expect(html).toContain('/logo.svg');
    expect(html).toContain('#C31C1A');

    expect(html).not.toContain('sunny.studio');
    expect(html).not.toContain('bakery lane');
    expect(html).not.toContain('senior motion designer');
  });

  it('mounts SmokeyStickerFooter only on the desktop homepage route', () => {
    const homeHtml = renderToString(
      <MemoryRouter initialEntries={['/']}>
        <DesktopLayout>
          <div>Home</div>
        </DesktopLayout>
      </MemoryRouter>
    );
    expect(homeHtml).toContain('Write smokeyhut again');
    expect(homeHtml).not.toContain('Popular Lagos Areas');

    const menuHtml = renderToString(
      <MemoryRouter initialEntries={['/menu']}>
        <DesktopLayout>
          <div>Menu</div>
        </DesktopLayout>
      </MemoryRouter>
    );
    expect(menuHtml).toContain('Popular Lagos Areas');
    expect(menuHtml).not.toContain('Write smokeyhut again');
  });
});
