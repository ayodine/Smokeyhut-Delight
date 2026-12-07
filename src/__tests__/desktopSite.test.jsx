import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../lib/supabase', () => ({
  publicSupabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: async () => ({ data: [], error: null }),
        }),
      }),
    }),
  },
  customerSupabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    },
  },
}));

vi.mock('../context/CartContext', () => ({
  useCart: () => ({
    items: [],
    total: 0,
    itemCount: 0,
    promoOffer: null,
    addItem: vi.fn(),
  }),
}));

vi.mock('../context/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('../context/CustomerAuthContext', () => ({
  useCustomerAuth: () => ({
    user: null,
    loading: false,
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../context/PwaInstallContext', () => ({
  usePwaInstall: () => ({
    canPromptNative: false,
    isInstalled: false,
    triggerNativeInstall: vi.fn(),
  }),
}));

import {
  DESKTOP_MEDIA_QUERY,
  STANDALONE_MEDIA_QUERY,
  checkIsDesktopViewport,
  checkIsStandalonePwa,
} from '../hooks/useIsDesktop';
import { DesktopShellProvider } from '../components/desktop/DesktopShellContext';
import DesktopNavbar from '../components/desktop/DesktopNavbar';
import DesktopFooter from '../components/desktop/DesktopFooter';
import DesktopHome from '../pages/storefront/desktop/DesktopHome';
import DesktopShop from '../pages/storefront/desktop/DesktopShop';
import About from '../pages/storefront/About';
import Contact from '../pages/storefront/Contact';
import StoreRules from '../pages/storefront/StoreRules';
import Privacy from '../pages/storefront/Privacy';
import Refund from '../pages/storefront/Refund';
import FAQ from '../pages/storefront/FAQ';
import DesktopFlowFrame from '../components/desktop/DesktopFlowFrame';
import DesktopAppInstallModal from '../components/desktop/DesktopAppInstallModal';
import FaqMasterDetailSection from '../components/desktop/sections/FaqMasterDetailSection';
import StepsShowcaseSection from '../components/desktop/sections/StepsShowcaseSection';
import WhatsOnGrillSection from '../components/desktop/sections/WhatsOnGrillSection';
import { computeCategoryStartPrices, resolvePinZoneInfo } from '../components/desktop/desktopHelpers';
import { faqs } from '../data/mockData';

function wrapDesktop(node) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/']}>
        <DesktopShellProvider
          value={{
            openCart: vi.fn(),
            closeCart: vi.fn(),
            openDeliveryArea: vi.fn(),
            openInstallModal: vi.fn(),
            selectedZone: { label: 'Sabo Yaba', price: 2000, isPickup: false },
            setSelectedZone: vi.fn(),
          }}
        >
          {node}
        </DesktopShellProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Smokeyhut Desktop Website', () => {
  it('detects desktop browser viewports and preserves mobile/standalone PWA', () => {
    const makeMockWindow = ({ wide, standalone, navStandalone = false }) => ({
      matchMedia: (q) => ({
        matches:
          q === DESKTOP_MEDIA_QUERY
            ? wide
            : q === STANDALONE_MEDIA_QUERY
              ? standalone
              : false,
      }),
      navigator: { standalone: navStandalone },
    });

    expect(checkIsDesktopViewport(makeMockWindow({ wide: true, standalone: false }))).toBe(true);
    expect(checkIsDesktopViewport(makeMockWindow({ wide: false, standalone: false }))).toBe(false);
    expect(checkIsDesktopViewport(makeMockWindow({ wide: true, standalone: true }))).toBe(false);
    expect(
      checkIsDesktopViewport(makeMockWindow({ wide: true, standalone: false, navStandalone: true }))
    ).toBe(false);
    expect(checkIsDesktopViewport(undefined)).toBe(false);

    expect(checkIsStandalonePwa(makeMockWindow({ wide: false, standalone: false }))).toBe(false);
    expect(checkIsStandalonePwa(makeMockWindow({ wide: false, standalone: true }))).toBe(true);
    expect(checkIsStandalonePwa(makeMockWindow({ wide: true, standalone: false, navStandalone: true }))).toBe(true);
    expect(checkIsStandalonePwa(undefined)).toBe(false);
  });

  it('renders DesktopHome with Figma Hero, GSAP vector animation targets, and all 9 Smokeyhut sections', () => {
    const html = renderToString(
      wrapDesktop(
        <>
          <DesktopNavbar />
          <DesktopHome />
          <DesktopFooter />
        </>
      )
    );

    // Navbar & Figma Hero
    expect(html).toContain('Smokeyhut Delight');
    expect(html).toContain('Menu');
    expect(html).toContain('Orders');
    expect(html).toContain('Delivery Areas');
    expect(html).toContain('More');
    expect(html).toContain('Sign in');
    expect(html).not.toContain('Choose Delivery Area');
    expect(html).toContain('Delivered');
    expect(html).toContain('Hot');
    expect(html).toContain('Across');
    expect(html).toContain('Lagos.');
    expect(html).toContain('Enter a delivery address');
    expect(html).toContain('Order Now');
    expect(html).toContain('data-gsap="cloud-left"');
    expect(html).toContain('data-gsap="cloud-right"');
    expect(html).toContain('data-gsap="hut-smoke-wisp"');
    expect(html).toContain('data-gsap="rider-bike"');
    expect(html).toContain('data-gsap="palm-tree-tall"');
    expect(html).toContain('/figma-hero/bridge.svg');
    expect(html).toContain('/figma-hero/hill-right.svg');
    expect(html).toContain('/figma-hero/location-pin.svg');
    expect(html).toContain('Guinea fowl');
    expect(html).toContain('Spicy');
    expect(html).toContain('Savouring');
    expect(html).toContain('smh-hero-pill-tooltip');

    // Section 2: Scroll-Pinned Phone + GSAP Horizontal Accordion
    expect(html).toContain("What&#x27;s on the Grill?");
    expect(html).toContain('Guinea Fowl');
    expect(html).toContain('Smokey Rice');
    expect(html).toContain('Combo Packs');
    expect(html).toContain('Chicken');
    expect(html).toContain('Sides &amp; Extras');
    expect(html).toContain('Drinks');
    expect(html).toContain('/figma-accordion/guineafowl.png');
    expect(html).toContain('/figma-accordion/smokey-rice.png');

    // Section 3: 3-column Experience cards
    expect(html).toContain('The Smokeyhut experience');
    expect(html).toContain('SAME DAY LAGOS DELIVERY');
    expect(html).toContain('YABA STORE PICKUP');

    // Section 4: Overlapping Steps card
    expect(html).toContain('How to Order from Smokeyhut');

    // Section 5: Dark reel + marquee + Staggered Smokeyhut Testimonials
    expect(html).toContain('Smokeyhut has you covered');
    expect(html).toContain('Real Firewood Grill');
    expect(html).toContain('Previous testimonial');
    expect(html).toContain('Next testimonial');
    expect(html).toContain('Adaeze O.');

    // Section 6: Coverage Map & Quick Menu
    expect(html).toContain('Yaba Selected');
    expect(html).toContain('Switch to 2D map view');
    expect(html).toContain('Expand map');
    expect(html).toContain('Recenter map');
    expect(html).toContain('Zoom in');
    expect(html).toContain('Zoom out');
    expect(html).toContain('Live Grill Menu');
    expect(html).toContain('Explore Full Menu');
    expect(html).not.toContain('>Full Menu<');
    expect(html).not.toContain('Mainland &amp; Island dispatch');
    expect(html).not.toContain('Search All Areas');
    expect(html).not.toContain('Selected Category');

    // Section 7: Editorial Stories
    expect(html).toContain('Behind the Smoke');

    // Section 8: Slit Type FAQ (Smokeyhut Branding, Cleaned)
    expect(html).toContain('Before you order');
    expect(html).toContain('Search the answers');
    expect(html).toContain('Chat on WhatsApp');
    expect(html).not.toContain('Ordering &amp; Payment');
    expect(html).not.toContain('Delivery &amp; Pickup');
    expect(html).not.toContain('Freshness &amp; Support');
    expect(html).not.toContain('Copy link');
    expect(html).not.toContain('FIREWOOD GRILLED DAILY');

    // Section 9 & Footer (No floating WhatsApp bubble)
    expect(html).toContain('Place your order in seconds');
    expect(html).toContain('13 McNeil Street, Sabo Yaba, Lagos State');
    expect(html).not.toContain('wa-bubble');

    // Ensure zero Chowdeck branding or multi-vendor filler leaked in
    expect(html).not.toContain('Chowdeck');
    expect(html).not.toContain('Pharmacies');
    expect(html).not.toContain('Become a Rider');
  });

  it('renders all 12 real Smokeyhut FAQs in the master-detail section', () => {
    const html = renderToString(<FaqMasterDetailSection />);
    expect(html).toContain(faqs[0].q);
    expect(html).toContain(faqs[0].a);
    expect(html).toContain(faqs[faqs.length - 1].q);
  });

  it('renders the overlapping 3-step showcase controls', () => {
    const html = renderToString(<StepsShowcaseSection />);
    expect(html).toContain('How to Order from Smokeyhut');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('Start');
    expect(html).toContain('Step 1');
    expect(html).toContain('Step 2');
    expect(html).toContain('Step 3');
    expect(html).toContain('Previous step');
    expect(html).toContain('Next step');
    expect(html).toContain('/HERO.png');
    expect(html).toContain('/figma-home/asset-rice.png');
    expect(html).not.toContain('Get started in 3');
    expect(html).not.toContain('cult-ui.com');
    expect(html).not.toContain('Feature 1');
    expect(html).not.toMatch(/<p[\s>]/);

    const tabButtons = html.match(/<button[^>]*role="tab"[^>]*>/g) || [];
    expect(tabButtons).toHaveLength(4);
    for (const tabTag of tabButtons) {
      expect(tabTag).not.toContain('pointer-events-none');
    }
  });

  it('resolves live Supabase delivery zone pricing for Lagos map pins', () => {
    const mockZones = [
      {
        id: 1,
        name: 'Mainland Core',
        slug: 'mainland-core',
        price: 2500,
        delivery_areas: [
          { id: 10, name: 'Yaba', aliases: ['Sabo Yaba', 'Unilag'] },
          { id: 11, name: 'Surulere', aliases: [] },
        ],
      },
      {
        id: 2,
        name: 'Island',
        slug: 'island',
        price: 4500,
        delivery_areas: [{ id: 20, name: 'Lekki Phase 1', aliases: ['Lekki'] }],
      },
    ];

    const yaba = resolvePinZoneInfo('Yaba', mockZones);
    expect(yaba.found).toBe(true);
    expect(yaba.price).toBe(2500);
    expect(yaba.zoneName).toBe('Mainland Core');

    const lekki = resolvePinZoneInfo('Lekki', mockZones);
    expect(lekki.found).toBe(true);
    expect(lekki.price).toBe(4500);
    expect(lekki.areaName).toBe('Lekki Phase 1');

    const unknown = resolvePinZoneInfo('Epe', mockZones);
    expect(unknown.found).toBe(false);
    expect(unknown.price).toBeNull();
  });

  it('harmonizes Shop, editorial, legal, FAQ, FlowFrame, and InstallModal with landing design tokens', () => {
    const pagesHtml = renderToString(
      wrapDesktop(
        <>
          <DesktopShop isMenuRoute />
          <About />
          <Contact />
          <StoreRules />
          <Privacy />
          <Refund />
          <FAQ />
          <DesktopFlowFrame>
            <div>Order Flow Content</div>
          </DesktopFlowFrame>
          <DesktopAppInstallModal isOpen onClose={vi.fn()} />
        </>
      )
    );

    expect(pagesHtml).toContain('/figma-hero/location-pin.svg');
    expect(pagesHtml).toContain('Good Mood');
    expect(pagesHtml).toContain('Send Us a Message');
    expect(pagesHtml).toContain('Regulations');
    expect(pagesHtml).toContain('Privacy');
    expect(pagesHtml).toContain('Refund');
    expect(pagesHtml).toContain('Back to Menu');
    expect(pagesHtml).toContain('Get Smokeyhut on your phone');
    expect(pagesHtml).toContain('#25D366');
    expect(pagesHtml).not.toContain('#141b34');
    expect(pagesHtml).not.toContain('Mona Sans');
  });

  it('shows the starting price pill on Smokey Rice for nested child categories and fallback catalog prices', () => {
    const categories = [
      { id: 'foods', label: 'Rice', parent_id: null },
      { id: 'buka-rice', label: 'Buka Rice', parent_id: 'foods' },
      { id: 'drinks', label: 'Drinks', parent_id: null },
    ];
    const activeProducts = [
      { id: 72, name: 'Buka Rice Combo', category_id: 'buka-rice', price: 7500 },
    ];
    const fallbackProducts = [
      { category_id: 'buka-rice', price: 15000 },
      { category_id: 'drinks', price: 2000 },
    ];

    const withActive = computeCategoryStartPrices(
      activeProducts,
      categories,
      ['guineafowl', 'foods', 'drinks'],
      fallbackProducts
    );
    expect(withActive.foods).toBe(7500);
    expect(withActive.drinks).toBe(2000);

    const html = renderToString(
      wrapDesktop(
        <WhatsOnGrillSection
          products={[]}
          categories={categories}
          fallbackProducts={fallbackProducts}
        />
      )
    );
    const normalizedHtml = html.replace(/<!--\s*-->/g, '');
    expect(normalizedHtml).toContain('Smokey Rice');
    expect(normalizedHtml).toContain('From ₦15,000');
    expect(normalizedHtml).toContain('From ₦2,000');
  });
});
