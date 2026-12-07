import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import Checkout from './Checkout';

let mockItems = [];

// Mock contexts
vi.mock('../../context/CartContext', () => ({
  useCart: () => ({
    items: mockItems,
    total: mockItems.reduce((sum, i) => sum + i.price * i.qty, 0),
    itemCount: mockItems.reduce((sum, i) => sum + i.qty, 0),
    clearCart: vi.fn(),
    removeItem: vi.fn(),
    updateQty: vi.fn(),
    syncCartWithDbProducts: vi.fn(),
    promoRewardItem: null,
    promoProgress: null,
    cartSessionId: 'test-session',
    captureContact: vi.fn(),
    markConverted: vi.fn(),
    checkStock: vi.fn().mockResolvedValue([]),
  }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({
    showToast: vi.fn(),
  }),
}));

vi.mock('../../context/SettingsContext', () => ({
  useSettings: () => ({
    settings: {
      delivery_cutoff_enabled: false,
    },
  }),
}));

vi.mock('../../context/CustomerAuthContext', () => ({
  useCustomerAuth: () => ({
    customer: null,
  }),
}));

vi.mock('../../lib/supabase', () => ({
  publicSupabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
      insert: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  },
  customerSupabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
    })),
  },
}));

vi.mock('../../lib/deliveryMatcher', () => ({
  fetchDeliveryZones: vi.fn().mockResolvedValue([]),
  matchDeliveryZone: vi.fn().mockReturnValue([]),
  resolveSavedDeliveryZone: vi.fn().mockReturnValue(null),
}));

vi.mock('../../lib/deliveryPromo', () => ({
  fetchDeliveryPromo: vi.fn().mockResolvedValue(null),
  getPromoDeliveryFee: vi.fn().mockReturnValue(null),
}));

vi.mock('../../lib/analytics', () => ({
  trackInitiateCheckout: vi.fn(),
  trackAddPaymentInfo: vi.fn(),
  trackPurchase: vi.fn(),
  splitFullName: vi.fn().mockReturnValue({ firstName: '', lastName: '' }),
}));

vi.mock('../../lib/attribution', () => ({
  getAttribution: vi.fn().mockReturnValue({}),
  formatAttributionForNotes: vi.fn().mockReturnValue(''),
}));

describe('Checkout component rendering', () => {
  it('renders empty cart state cleanly', () => {
    mockItems = [];
    const html = renderToString(
      <MemoryRouter>
        <Checkout />
      </MemoryRouter>
    );

    expect(html).toBeDefined();
    expect(html).toContain('Cart is');
    expect(html).toContain('Empty');
  });

  it('renders full checkout form and order summary cleanly with cart items', () => {
    mockItems = [
      { id: '1', name: 'Full Smokey Guineafowl', price: 12500, qty: 2 }
    ];
    const html = renderToString(
      <MemoryRouter>
        <Checkout />
      </MemoryRouter>
    );

    expect(html).toBeDefined();
    expect(html).toContain('Subtotal');
    expect(html).toContain('Place Order');
  });

  it('renders warning snackbar when cart includes a past-cutoff item', () => {
    mockItems = [
      { id: 'test-cutoff-rice', name: 'Buka Rice Combo', price: 8500, qty: 1, category_id: 'foods', same_day_cutoff: '00:00' },
      { id: 'test-normal-gf', name: 'Full Smokey Guineafowl', price: 12500, qty: 1, category_id: 'guinea-fowl' },
    ];
    const html = renderToString(
      <MemoryRouter>
        <Checkout />
      </MemoryRouter>
    );

    expect(html).toContain('smh-toast-warning');
    expect(html).toContain('Mixed cart: Buka Rice Combo available tomorrow');
    expect(html).toContain('schedules your entire mixed cart for tomorrow');
  });

  it('does not render past-cutoff warning when item cutoff has not passed yet', () => {
    mockItems = [
      { id: 'test-open-rice', name: 'Buka Rice Combo', price: 8500, qty: 1, category_id: 'foods', same_day_cutoff: '23:59' },
    ];
    const html = renderToString(
      <MemoryRouter>
        <Checkout />
      </MemoryRouter>
    );

    expect(html).not.toContain('is not available today');
    expect(html).not.toContain('smh-toast-warning');
  });

  it('requires selecting a delivery zone and street address instead of defaulting to Abule Egba or Free', () => {
    mockItems = [
      { id: 7, name: 'Full Smokey Guineafowl', price: 12500, qty: 8, category_id: 'guineafowl' },
    ];
    const html = renderToString(
      <MemoryRouter>
        <Checkout />
      </MemoryRouter>
    );

    expect(html).toContain('Select delivery zone');
    expect(html).toContain('Add street address');
    expect(html).toContain('Select zone');
    expect(html).not.toContain('Abule Egba');
    expect(html).not.toContain('>Free<');
  });

  it('shows Free delivery when all items in the basket carry free_shipping = true (e.g. Buka Rice Combo)', () => {
    mockItems = [
      { id: 72, name: 'BUKA RICE COMBO', price: 15000, qty: 1, category_id: 'buka-rice', free_shipping: true, free_shipping_zone_mode: 'all', same_day_cutoff: '23:59' },
    ];
    const html = renderToString(
      <MemoryRouter>
        <Checkout />
      </MemoryRouter>
    );

    expect(html).toContain('Delivery Fee');
    expect(html).toContain('>Free<');
  });

  it('defers Free delivery on Checkout until an eligible zone is selected when location rules exist', () => {
    mockItems = [
      {
        id: 72,
        name: 'BUKA RICE COMBO',
        price: 15000,
        qty: 1,
        category_id: 'buka-rice',
        free_shipping: true,
        free_shipping_zone_mode: 'exclude',
        free_shipping_areas: ['ibeju lekki', 'alakuko'],
        free_shipping_zone_ids: [],
        free_shipping_fee_overrides: [],
        same_day_cutoff: '23:59',
      },
    ];
    const html = renderToString(
      <MemoryRouter>
        <Checkout />
      </MemoryRouter>
    );

    expect(html).toContain('Select zone');
    expect(html).toContain('Free delivery applies to eligible Lagos areas');
    expect(html).not.toContain('>Free<');
  });

  it('defers Free delivery when custom fee overrides exist without exclusions', () => {
    mockItems = [
      {
        id: 72,
        name: 'BUKA RICE COMBO',
        price: 15000,
        qty: 1,
        category_id: 'buka-rice',
        free_shipping: true,
        free_shipping_zone_mode: 'all',
        free_shipping_areas: [],
        free_shipping_zone_ids: [],
        free_shipping_fee_overrides: [{ fee: 500, zone_ids: [12], areas: [] }],
        same_day_cutoff: '23:59',
      },
    ];
    const html = renderToString(
      <MemoryRouter>
        <Checkout />
      </MemoryRouter>
    );

    expect(html).toContain('Select zone');
    expect(html).not.toContain('>Free<');
  });

  it('keeps Free delivery for mixed carts when a qualifying item has free_shipping_allow_mixed_cart enabled', () => {
    mockItems = [
      {
        id: 72,
        name: 'BUKA RICE COMBO',
        price: 15000,
        qty: 1,
        category_id: 'buka-rice',
        free_shipping: true,
        free_shipping_allow_mixed_cart: true,
        free_shipping_zone_mode: 'all',
        free_shipping_areas: [],
        free_shipping_zone_ids: [],
        free_shipping_fee_overrides: [],
        same_day_cutoff: '23:59',
      },
      {
        id: 55,
        name: 'Fresh Palmwine',
        price: 3500,
        qty: 1,
        category_id: 'drinks',
        free_shipping: false,
      },
    ];
    const html = renderToString(
      <MemoryRouter>
        <Checkout />
      </MemoryRouter>
    );

    expect(html).toContain('Delivery Fee');
    expect(html).toContain('>Free<');
  });

  it('defers Free delivery for sponsored mixed carts until a zone is chosen when location rules exist', () => {
    mockItems = [
      {
        id: 72,
        name: 'BUKA RICE COMBO',
        price: 15000,
        qty: 1,
        category_id: 'buka-rice',
        free_shipping: true,
        free_shipping_allow_mixed_cart: true,
        free_shipping_zone_mode: 'exclude',
        free_shipping_areas: ['ibeju lekki'],
        free_shipping_zone_ids: [],
        free_shipping_fee_overrides: [{ fee: 500, zone_ids: [12], areas: [] }],
        same_day_cutoff: '23:59',
      },
      {
        id: 56,
        name: 'Firewood Grilled Rabbit',
        price: 22000,
        qty: 1,
        category_id: 'rabbit',
        free_shipping: false,
      },
    ];
    const html = renderToString(
      <MemoryRouter>
        <Checkout />
      </MemoryRouter>
    );

    expect(html).toContain('Select zone');
    expect(html).toContain('Free delivery applies to eligible Lagos areas');
    expect(html).not.toContain('>Free<');
  });
});
