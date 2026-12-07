import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../context/ToastContext';

const mockCartState = {
  items: [],
  total: 15000,
  itemCount: 1,
  addItem: vi.fn(),
  updateQty: vi.fn(),
  upsellPrompt: null,
  dismissUpsellPrompt: vi.fn(),
};

vi.mock('../context/CartContext', () => ({
  useCart: () => mockCartState,
}));

vi.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    settings: { delivery_cutoff_enabled: false },
  }),
}));

import ProductDetailSheet from './ProductDetailSheet';
import CartUpsellRail from './CartUpsellRail';
import MealUpsellSheet from './MealUpsellSheet';

const CATALOG_FIXTURE = [
  {
    id: 72,
    name: 'BUKA RICE',
    category_id: 'buka-rice',
    price: 15000,
    stock: 100,
    is_active: true,
    free_shipping: true,
    free_shipping_allow_mixed_cart: true,
    image: 'https://example.com/buka.jpg',
  },
  {
    id: 73,
    name: 'BUKA RICE & 1 GUINEAFOWL COMBO',
    category_id: 'buka-rice',
    price: 27500,
    stock: 100,
    is_active: true,
    free_shipping: true,
    free_shipping_allow_mixed_cart: true,
    image: 'https://example.com/buka-combo.jpg',
  },
  {
    id: 7,
    name: 'Full Smokey Guineafowl',
    category_id: 'guineafowl',
    price: 12500,
    stock: 100,
    is_active: true,
    image: 'https://example.com/gf.jpg',
  },
  {
    id: 75,
    name: 'Peppered Snail',
    category_id: 'sides',
    price: 3500,
    stock: 100,
    is_active: true,
    image: 'https://example.com/snail.jpg',
  },
  {
    id: 2,
    name: 'Extra Bag',
    category_id: 'sides',
    price: 600,
    stock: 100,
    is_active: true,
    image: 'https://example.com/bag.jpg',
  },
  {
    id: 18,
    name: 'zobo',
    category_id: 'drinks',
    price: 2000,
    stock: 50,
    is_active: true,
    image: null,
  },
];

describe('Buka Rice Upsell UI Components', () => {
  it('renders inline Guinea Fowl and Peppered Snail add-ons inside ProductDetailSheet for Buka Rice and hides Extra Bag', () => {
    mockCartState.items = [];
    const html = renderToString(
      <ToastProvider>
        <ProductDetailSheet
          isOpen
          onClose={() => {}}
          product={CATALOG_FIXTURE[0]}
          catalogProducts={CATALOG_FIXTURE}
        />
      </ToastProvider>,
    );

    expect(html).toContain('data-testid="buka-rice-detail-upsell"');
    expect(html).toContain('Complete your Buka Rice');
    expect(html).toContain('Free delivery applies');
    expect(html).toContain('Full Smokey Guineafowl');
    expect(html).toContain('Peppered Snail');
    expect(html).not.toContain('Extra Bag');
  });

  it('does not render Buka Rice add-on panel for non-Buka Rice products', () => {
    mockCartState.items = [];
    const html = renderToString(
      <ToastProvider>
        <ProductDetailSheet
          isOpen
          onClose={() => {}}
          product={CATALOG_FIXTURE[2]}
          catalogProducts={CATALOG_FIXTURE}
        />
      </ToastProvider>,
    );

    expect(html).not.toContain('data-testid="buka-rice-detail-upsell"');
  });

  it('renders CartUpsellRail when Buka Rice Combo is in cart and hides when cart has no Buka Rice', () => {
    mockCartState.items = [{ ...CATALOG_FIXTURE[1], qty: 1 }];
    const withBuka = renderToString(
      <ToastProvider>
        <CartUpsellRail variant="cart" catalogProducts={CATALOG_FIXTURE} />
      </ToastProvider>,
    );
    expect(withBuka).toContain('data-testid="cart-upsell-rail-cart"');
    expect(withBuka).toContain('Add a side');
    expect(withBuka).toContain('Peppered Snail');

    mockCartState.items = [{ ...CATALOG_FIXTURE[5], qty: 1 }];
    const withoutBuka = renderToString(
      <ToastProvider>
        <CartUpsellRail variant="cart" catalogProducts={CATALOG_FIXTURE} />
      </ToastProvider>,
    );
    expect(withoutBuka).toBe('');
  });

  it('renders MealUpsellSheet on /menu when upsellPrompt is active and suppresses it on /checkout', () => {
    mockCartState.items = [{ ...CATALOG_FIXTURE[0], qty: 1 }];
    mockCartState.upsellPrompt = {
      triggerProduct: CATALOG_FIXTURE[0],
      openedAt: 123456,
    };

    const menuHtml = renderToString(
      <MemoryRouter initialEntries={['/menu']}>
        <ToastProvider>
          <MealUpsellSheet isDesktop={false} catalogProducts={CATALOG_FIXTURE} />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(menuHtml).toContain('data-testid="meal-upsell-sheet"');
    expect(menuHtml).toContain('Complete your Buka Rice');
    expect(menuHtml).toContain('Full Smokey Guineafowl');
    expect(menuHtml).toContain('Peppered Snail');

    const checkoutHtml = renderToString(
      <MemoryRouter initialEntries={['/checkout']}>
        <ToastProvider>
          <MealUpsellSheet isDesktop={false} catalogProducts={CATALOG_FIXTURE} />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(checkoutHtml).not.toContain('Complete your Buka Rice');
  });
});
