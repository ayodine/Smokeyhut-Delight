import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Bell, Check, Search } from 'lucide-react';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('../context/CartContext', () => ({
  useCart: () => ({
    items: [],
    total: 0,
    itemCount: 2,
    addItem: vi.fn(),
  }),
}));

vi.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    settings: { delivery_cutoff_enabled: false },
  }),
}));

vi.mock('../context/CustomerAuthContext', () => ({
  useCustomerAuth: () => ({
    customer: null,
  }),
}));
import {
  DSAvatar,
  DSAvatarGroup,
  DSBadge,
  DSBreadcrumb,
  DSButton,
  DSCheckbox,
  DSDatePicker,
  DSDropdown,
  DSIconButton,
  DSPagination,
  DSRadio,
  DSSlider,
  DSSteps,
  DSTabs,
  DSTag,
  DSTextArea,
  DSTextField,
  DSToggle,
  DSTooltip,
  ToastNotification,
} from '../components/ui';
import DesignSystemShowcase from '../pages/storefront/DesignSystemShowcase';
import OnboardingSignUp from '../pages/storefront/OnboardingSignUp';
import OnboardingLogin from '../pages/storefront/OnboardingLogin';
import OnboardingAddressDetails from '../pages/storefront/OnboardingAddressDetails';
import Home from '../pages/storefront/Home';
import Shop from '../pages/storefront/Shop';
import Cart from '../pages/storefront/Cart';
import AddressInfo from '../pages/storefront/AddressInfo';
import Orders from '../pages/storefront/Orders';
import OrderDetail from '../pages/storefront/OrderDetail';
import ProductDetailSheet from '../components/ProductDetailSheet';
import Navbar from '../components/Navbar';
import { ToastProvider } from '../context/ToastContext';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

describe('Smokeyhut Red Design System tokens & primitives', () => {
  it('enforces Smokeyhut Red (#c31c1a) tokens in design-system.css with zero reference blue (#2f66f6)', () => {
    const cssPath = path.resolve(process.cwd(), 'src/styles/design-system.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    expect(css).toContain('--ds-red-600: #c31c1a');
    expect(css).toContain('--radius-btn: 12px');
    expect(css).toContain('--radius-bg-1: 8px');
    expect(css).toContain('--radius-bg-2: 16px');
    expect(css).toContain('--elev-12:');
    expect(css.toLowerCase()).not.toContain('#2f66f6');
  });

  it('renders Buttons and Circular Icon Buttons across variants and scales', () => {
    const html = renderToString(
      <>
        <DSButton variant="solid" size="sm">Small</DSButton>
        <DSButton variant="outline" size="md">Medium</DSButton>
        <DSButton variant="text" size="lg" fullWidth>Large Text</DSButton>
        <DSIconButton variant="solid" size="lg" icon={<Bell size={18} />} label="Alerts" />
        <DSIconButton variant="outline" size="md" icon={<Bell size={16} />} label="Outline Alert" />
      </>
    );

    expect(html).toContain('ds-btn-solid');
    expect(html).toContain('ds-btn-sm');
    expect(html).toContain('ds-btn-outline');
    expect(html).toContain('ds-btn-text');
    expect(html).toContain('ds-btn-full');
    expect(html).toContain('ds-icon-btn-solid');
    expect(html).toContain('ds-icon-btn-lg');
  });

  it('renders Text Fields, Status variants, TextArea, and Dropdowns', () => {
    const html = renderToString(
      <>
        <DSTextField
          label="Phone"
          required
          prefixText="+234"
          status="error"
          helperText="Invalid phone"
          actionIcon={<Search size={16} />}
        />
        <DSTextArea label="Notes" helperText="Optional delivery notes" />
        <DSDropdown
          label="Zone"
          options={['Sabo Yaba', 'Surulere']}
          value="Sabo Yaba"
        />
      </>
    );

    expect(html).toContain('Phone');
    expect(html).toContain('+234');
    expect(html).toContain('is-status-error');
    expect(html).toContain('Invalid phone');
    expect(html).toContain('ds-textarea-el');
    expect(html).toContain('Sabo Yaba');
  });

  it('renders Selection controls (Toggle, Checkbox, Radio, Slider, DatePicker)', () => {
    const html = renderToString(
      <>
        <DSToggle label="Marketing" checked disabled />
        <DSCheckbox label="Accept terms" checked />
        <DSRadio name="delivery" value="pickup" label="Pickup" checked />
        <DSSlider range value={[20, 70]} />
        <DSDatePicker label="Birthday" value="2026-11-18" defaultOpen />
      </>
    );

    expect(html).toContain('role="switch"');
    expect(html).toContain('ds-checkbox-box is-checked');
    expect(html).toContain('ds-radio-dot');
    expect(html).toContain('ds-slider-fill');
    expect(html).toContain('ds-datepicker-card');
  });

  it('renders Navigations, Avatars, Group Overflow, SnackBars, and Tooltips', () => {
    const html = renderToString(
      <>
        <DSTabs
          activeId="a"
          items={[{ id: 'a', label: 'Menu' }, { id: 'b', label: 'Orders', disabled: true }]}
        />
        <DSPagination currentPage={2} totalPages={4} />
        <DSBreadcrumb items={[{ label: 'Home' }, { label: 'Cart' }]} />
        <DSBadge variant="info">New</DSBadge>
        <DSTag icon={<Check size={12} />}>Tag</DSTag>
        <DSSteps activeStep={2} steps={[{ label: 'Address' }, { label: 'Pay' }, { label: 'Done' }]} />
        <DSAvatar size="lg" initials="SH" presence="online" />
        <DSAvatarGroup
          users={[
            { name: 'Nolan Carder' },
            { name: 'Lydia Baptista' },
            { name: 'Tunde Adeyemi' },
            { name: 'Amaka Okafor' },
          ]}
          max={2}
          defaultExpanded
        />
        <ToastNotification type="info" title="Information" message="Pickup is free" onClose={() => {}} />
        <ToastNotification type="success" title="Payment processed" message="Order confirmed" />
        <ToastNotification type="caution" title="Caution" message="Check connection" />
        <ToastNotification type="failed" title="Failed" message="Please try again" />
        <DSTooltip position="left" title="Tip" description="Fast Yaba dispatch" />
      </>
    );

    expect(html).toContain('ds-tabs-primary');
    expect(html).toContain('ds-page-btn is-active');
    expect(html).toContain('ds-breadcrumb');
    expect(html).toContain('ds-tag');
    expect(html).toContain('ds-steps');
    expect(html).toContain('Tunde Adeyemi');
    expect(html).toContain('smh-toast-info');
    expect(html).toContain('smh-toast-success');
    expect(html).toContain('smh-toast-warning');
    expect(html).toContain('smh-toast-error');
    expect(html).toContain('ds-tooltip-left');
  });

  it('renders Showcase and updated Onboarding screens cleanly without runtime errors', () => {
    const html = renderToString(
      <MemoryRouter>
        <ToastProvider>
          <DesignSystemShowcase />
          <OnboardingAddressDetails />
          <OnboardingSignUp />
          <OnboardingLogin />
        </ToastProvider>
      </MemoryRouter>
    );

    expect(html).toContain('Smokeyhut Red Design System');
    expect(html).toContain('Address info');
    expect(html).toContain('Let&#x27;s get started');
    expect(html).toContain('Welcome back');
    expect(html).toContain('form="onb-signup-form"');
    expect(html).toContain('form="onb-login-form"');
    expect(html).toContain('>Login<');
    expect(html).toContain('bg-[#f5f5f4]');
    expect(html).toContain('disabled=""');
    expect(html).toContain('cat-back-arrow.svg');
  });

  it('renders refactored Home Screen and floating white capsule Navbar using Smokeyhut Red Design System', () => {
    const qc = new QueryClient();
    qc.setQueryData(['storefront', 'homepage-banners'], [
      {
        id: 'b1',
        title: 'Christmas Special',
        image_url: 'https://example.com/banner.png',
        link_to: '/menu',
        is_active: true,
      },
    ]);
    const html = renderToString(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <ToastProvider>
            <Navbar />
            <Home onCartOpen={() => {}} />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(html).toContain('fig56-bottom-nav');
    expect(html).toContain('>Orders<');
    expect(html).not.toContain('>Account<');

    for (const visibleRoute of ['/', '/menu', '/cart', '/orders', '/account', '/about']) {
      const routeHtml = renderToString(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={[visibleRoute]}>
            <Navbar />
          </MemoryRouter>
        </QueryClientProvider>
      );
      expect(routeHtml).toContain('fig56-bottom-nav');
      expect(routeHtml).not.toContain('>Account<');
    }

    for (const hiddenRoute of ['/checkout', '/onboarding', '/onboarding/address-details']) {
      const hiddenHtml = renderToString(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={[hiddenRoute]}>
            <Navbar />
          </MemoryRouter>
        </QueryClientProvider>
      );
      expect(hiddenHtml).toBe('');
    }
    expect(html).toContain('fig56-home');
    expect(html).toContain('Push notifications, offers and live order updates');
    expect(html).toContain('Filter categories on home screen');
    expect(html).toContain('Guinea Fowl');
    expect(html).toContain('Rice');
    expect(html).toContain('Sides');
    expect(html).toContain('More...');
    expect(html).toContain('fig56-promo-card');
  });

  it('renders Category / Menu Page (Figma 57:8409) in Tailwind CSS with Smokeyhut Red Design System', () => {
    const qc = new QueryClient();
    const html = renderToString(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/menu?category=guineafowl']}>
          <ToastProvider>
            <Shop isMenuRoute />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(html).toContain('fig57-category-page');
    expect(html).toContain('grid-cols-3');
    expect(html).toContain('Guinea Fowl');
    expect(html).toContain('Sub-category filters');
    expect(html).toContain('cat-back-arrow.svg');
    expect(html).toContain('cat-circle-chevron.svg');
  });

  it('renders ProductDetailSheet (Figma 67:8549 / 67:8630) with quantity stepper and Add CTA', () => {
    const html = renderToString(
      <ToastProvider>
        <ProductDetailSheet
          isOpen
          onClose={() => {}}
          product={{
            id: 'gf-1',
            name: 'Standard Smokey Guinea fowl',
            price: 12000,
            category_id: 'guineafowl',
            stock: 10,
            image: '/figma-home/cat-guinea-fowl-new.png',
          }}
        />
      </ToastProvider>
    );

    expect(html).toContain('fig67-detail-sheet');
    expect(html).toContain('Standard Smokey Guinea fowl');
    expect(html).toContain('Add note or preference');
    expect(html).toContain('Add ₦12,000.00');
  });

  it('renders ProductDetailSheet thumbnail Selection Options (Figma 85:9657) for multi-variant products', () => {
    const html = renderToString(
      <ToastProvider>
        <ProductDetailSheet
          isOpen
          onClose={() => {}}
          product={{
            id: 'gf-group',
            name: 'Full Smokey Guineafowl',
            price: 12000,
            category_id: 'guineafowl',
            stock: 10,
            image: '/figma-home/cat-guinea-fowl-new.png',
            variants: [
              { id: 'gf-w', name: 'Full Smokey Guineafowl', variant_label: 'Whole', price: 12000, stock: 10 },
              { id: 'gf-c', name: 'Full Smokey Guineafowl', variant_label: 'Chopped', price: 12000, stock: 5 },
            ],
          }}
        />
      </ToastProvider>
    );

    expect(html).toContain('Selection Options');
    expect(html).toContain('Whole');
    expect(html).toContain('Add note or preference');
  });

  it('renders Cart Page (Figma 57:8313) and AddressInfo Page (Figma 67:8923/67:9005)', () => {
    const cartHtml = renderToString(
      <MemoryRouter initialEntries={['/cart']}>
        <ToastProvider>
          <Cart />
        </ToastProvider>
      </MemoryRouter>
    );
    expect(cartHtml).toContain('fig57-cart-page');

    const addrHtml = renderToString(
      <MemoryRouter initialEntries={['/address']}>
        <ToastProvider>
          <AddressInfo />
        </ToastProvider>
      </MemoryRouter>
    );
    expect(addrHtml).toContain('fig67-address-page');
    expect(addrHtml).toContain('Address info');
  });

  it('renders Orders Page (Figma 86:9752 / 87:9954) and OrderDetail Page (Figma 88:10184)', () => {
    const qc = new QueryClient();
    const cartsHtml = renderToString(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders?tab=carts']}>
          <ToastProvider>
            <Orders />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(cartsHtml).toContain('fig86-orders-page');
    expect(cartsHtml).toContain('My Carts (');
    expect(cartsHtml).not.toContain('Make Payment');
    expect(cartsHtml).toContain('Order History');
    expect(cartsHtml).toContain('<span>Checkout</span>');

    const defaultOrdersHtml = renderToString(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders']}>
          <ToastProvider>
            <Orders />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(defaultOrdersHtml).toContain('Date range');
    expect(defaultOrdersHtml).not.toContain('<span>Checkout</span>');

    const historyHtml = renderToString(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders?tab=history']}>
          <ToastProvider>
            <Orders />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(historyHtml).toContain('Date range');
    expect(historyHtml).toContain('Status');
    expect(historyHtml).toContain('In-Transit');
    expect(historyHtml).toContain('Delivered');
    expect(historyHtml).toMatch(/This Month|November/);
    expect(historyHtml).toContain('October');
    expect(historyHtml).toContain('cat-circle-chevron.svg');
    expect(historyHtml).not.toContain('<span>Checkout</span>');
    expect(historyHtml).not.toContain('Find an order by Order ID');

    const detailHtml = renderToString(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders/SHD-111656']}>
          <ToastProvider>
            <Routes>
              <Route path="/orders/:orderId" element={<OrderDetail />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(detailHtml).toContain('fig88-order-detail');
    expect(detailHtml).toContain('ORDER ID');
    expect(detailHtml).toContain('SHD-111656');
    expect(detailHtml).toContain('Order timeline');
    expect(detailHtml).toContain('Order Summary');
    expect(detailHtml.indexOf('Order timeline')).toBeLessThan(detailHtml.indexOf('Order Summary'));
    expect(detailHtml).toContain('Order Again');
  });
});
