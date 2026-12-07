import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  trackPageView,
  trackViewContent,
  trackAddToCart,
  trackInitiateCheckout,
  trackAddPaymentInfo,
  trackPurchase,
  normalizeEmail,
  normalizePhone,
  normalizeName,
  splitFullName,
  normalizePostalCode,
  sha256,
  hasSnapPurchaseFired,
  markSnapPurchaseFired,
  PRIMARY_META_PIXEL_ID,
  BUKA_RICE_META_PIXEL_ID,
  SNAP_PIXEL_ID,
  BUKA_RICE_SNAP_PIXEL_ID,
  SNAP_BUKA_EVENTS_ENDPOINT,
} from './analytics';

describe('analytics helper - normalization & hashing', () => {
  it('normalizes email properly', () => {
    expect(normalizeEmail('  Customer@Example.Com ')).toBe('customer@example.com');
    expect(normalizeEmail('')).toBe('');
    expect(normalizeEmail(null)).toBe('');
  });

  it('normalizes Nigerian phone numbers to E.164 without plus sign', () => {
    expect(normalizePhone('08141748281')).toBe('2348141748281');
    expect(normalizePhone('+234 814 174 8281')).toBe('2348141748281');
    expect(normalizePhone('2348141748281')).toBe('2348141748281');
    expect(normalizePhone('8141748281')).toBe('2348141748281');
    expect(normalizePhone('')).toBe('');
    expect(normalizePhone(null)).toBe('');
  });

  it('normalizes names and splits full names', () => {
    expect(normalizeName('  Ayobami, Olowookere! ')).toBe('ayobami olowookere');
    expect(splitFullName('Ayobami Olowookere')).toEqual({
      firstName: 'Ayobami',
      lastName: 'Olowookere',
    });
    expect(splitFullName('SingleName')).toEqual({
      firstName: 'SingleName',
      lastName: '',
    });
  });

  it('normalizes postal codes with Lagos fallback', () => {
    expect(normalizePostalCode(' 101233 ')).toBe('101233');
    expect(normalizePostalCode('')).toBe('100001');
    expect(normalizePostalCode(null)).toBe('100001');
  });

  it('computes sha256 hash matching known vectors', async () => {
    const hash = await sha256('test@example.com');
    expect(hash).toBe('973dfe463ec85785f5f95af5ba3906eedb2d931c24e69824a89ea65dba4e813b');
    const phoneHash = await sha256('2348141748281');
    expect(phoneHash).toBe('086fea32e9601f7f567c1a7a73ecd04acf8c4aeb013bd4fd1aab6ef6922fb2a9');
  });
});

describe('analytics helper - Snapchat Purchase & deduplication', () => {
  let localStorageMock;

  beforeEach(() => {
    let store = {};
    localStorageMock = {
      getItem: vi.fn((key) => store[key] || null),
      setItem: vi.fn((key, val) => { store[key] = String(val); }),
      removeItem: vi.fn((key) => { delete store[key]; }),
      clear: vi.fn(() => { store = {}; }),
    };

    globalThis.window = {
      fbq: vi.fn(),
      snaptr: vi.fn(),
      localStorage: localStorageMock,
      sessionStorage: {
        getItem: vi.fn(),
        setItem: vi.fn(),
        removeItem: vi.fn(),
      },
    };
  });

  afterEach(() => {
    delete globalThis.window;
  });

  it('trackPurchase passes hashed customer identifiers, deduplication ID and order parameters', async () => {
    const customer = {
      email: 'Daniel@Gmail.com',
      phone: '09168652077',
      firstName: 'Daniel',
      lastName: 'Alimi',
      postalCode: '100001',
    };

    await trackPurchase({
      orderId: 'SHD-06595',
      total: 18500,
      itemsCount: 2,
      currency: 'NGN',
      customer,
    });

    // Check Meta Pixel (Primary store pixel)
    expect(globalThis.window.fbq).toHaveBeenCalledWith(
      'trackSingle',
      PRIMARY_META_PIXEL_ID,
      'Purchase',
      {
        content_type: 'product',
        currency: 'NGN',
        value: 18500,
        num_items: 2,
        order_id: 'SHD-06595',
      }
    );

    // Check Snap Pixel init called with user parameters
    expect(globalThis.window.snaptr).toHaveBeenCalledWith(
      'init',
      SNAP_PIXEL_ID,
      expect.objectContaining({
        user_email: 'daniel@gmail.com',
        user_hashed_email: expect.stringMatching(/^[a-f0-9]{64}$/),
        user_phone_number: '2349168652077',
        user_hashed_phone_number: expect.stringMatching(/^[a-f0-9]{64}$/),
        firstname: 'daniel',
        user_hashed_first_name: expect.stringMatching(/^[a-f0-9]{64}$/),
        lastname: 'alimi',
        user_hashed_last_name: expect.stringMatching(/^[a-f0-9]{64}$/),
        geo_postal_code: '100001',
        user_hashed_postal_code: expect.stringMatching(/^[a-f0-9]{64}$/),
      })
    );

    // Check Snap Pixel track PURCHASE called with deduplication ID and transaction ID
    expect(globalThis.window.snaptr).toHaveBeenCalledWith(
      'track',
      'PURCHASE',
      expect.objectContaining({
        currency: 'NGN',
        price: 18500,
        transaction_id: 'SHD-06595',
        client_dedup_id: 'SHD-06595',
        client_deduplication_id: 'SHD-06595',
        number_items: 2,
        user_hashed_email: expect.stringMatching(/^[a-f0-9]{64}$/),
        user_hashed_phone_number: expect.stringMatching(/^[a-f0-9]{64}$/),
      })
    );
  });

  it('ensures Snapchat Purchase event fires ONLY ONCE per completed order', async () => {
    const customer = {
      email: 'test@example.com',
      phone: '08012345678',
    };

    // First call
    await trackPurchase({
      orderId: 'SHD-UNIQUE-1',
      total: 10000,
      customer,
    });

    expect(globalThis.window.snaptr).toHaveBeenCalledWith('track', 'PURCHASE', expect.anything());
    const snapCallsCountFirst = globalThis.window.snaptr.mock.calls.filter(c => c[1] === 'PURCHASE').length;
    expect(snapCallsCountFirst).toBe(1);

    // Second call with same orderId (e.g. user refreshed /payment/success or polling re-triggered)
    await trackPurchase({
      orderId: 'SHD-UNIQUE-1',
      total: 10000,
      customer,
    });

    const snapCallsCountSecond = globalThis.window.snaptr.mock.calls.filter(c => c[1] === 'PURCHASE').length;
    // Must NOT have fired again!
    expect(snapCallsCountSecond).toBe(1);

    // Different orderId DOES fire
    await trackPurchase({
      orderId: 'SHD-UNIQUE-2',
      total: 12000,
      customer,
    });
    const snapCallsCountThird = globalThis.window.snaptr.mock.calls.filter(c => c[1] === 'PURCHASE').length;
    expect(snapCallsCountThird).toBe(2);
  });
});

describe('analytics helper - dual Meta Pixel (Buka Rice scoping)', () => {
  let localStorageMock;

  beforeEach(() => {
    let store = {};
    localStorageMock = {
      getItem: vi.fn((key) => store[key] || null),
      setItem: vi.fn((key, val) => { store[key] = String(val); }),
      removeItem: vi.fn((key) => { delete store[key]; }),
      clear: vi.fn(() => { store = {}; }),
    };

    globalThis.window = {
      fbq: vi.fn(),
      localStorage: localStorageMock,
      sessionStorage: {
        getItem: vi.fn(),
        setItem: vi.fn(),
        removeItem: vi.fn(),
      },
      location: {
        href: 'https://smokeyhutdelight.com/menu',
        pathname: '/menu',
        search: '',
      },
    };
    globalThis.document = { title: 'Smokeyhut Delight' };
  });

  afterEach(() => {
    delete globalThis.window;
    delete globalThis.document;
  });

  it('tracks AddToCart on primary pixel only for non-Buka Rice items and both pixels for Buka Rice', () => {
    trackAddToCart({
      id: 7,
      name: 'Full Smokey Guineafowl',
      price: 12500,
      qty: 1,
      category: 'guineafowl',
    });

    expect(globalThis.window.fbq).toHaveBeenCalledWith(
      'trackSingle',
      PRIMARY_META_PIXEL_ID,
      'AddToCart',
      expect.objectContaining({ content_name: 'Full Smokey Guineafowl', value: 12500 })
    );
    expect(globalThis.window.fbq).not.toHaveBeenCalledWith(
      'trackSingle',
      BUKA_RICE_META_PIXEL_ID,
      expect.anything(),
      expect.anything()
    );

    globalThis.window.fbq.mockClear();

    trackAddToCart({
      id: 73,
      name: 'BUKA RICE & 1 GUINEAFOWL',
      price: 18500,
      qty: 2,
      category: 'buka-rice',
    });

    expect(globalThis.window.fbq).toHaveBeenCalledWith(
      'trackSingle',
      PRIMARY_META_PIXEL_ID,
      'AddToCart',
      expect.objectContaining({ value: 37000, content_category: 'buka-rice' })
    );
    expect(globalThis.window.fbq).toHaveBeenCalledWith(
      'trackSingle',
      BUKA_RICE_META_PIXEL_ID,
      'AddToCart',
      expect.objectContaining({ value: 37000, content_category: 'buka-rice' })
    );
  });

  it('tracks ViewContent and PageView on Buka Rice pixel only when Buka Rice context is active', () => {
    trackPageView();
    trackViewContent({ category: 'guineafowl', name: 'Guinea Fowl' });

    const bukaCallsNormal = globalThis.window.fbq.mock.calls.filter(
      (c) => c[1] === BUKA_RICE_META_PIXEL_ID
    );
    expect(bukaCallsNormal).toHaveLength(0);

    globalThis.window.location.search = '?category=buka-rice';
    trackPageView();
    trackViewContent({ category: 'buka-rice', name: 'Buka Rice' });

    expect(globalThis.window.fbq).toHaveBeenCalledWith(
      'trackSingle',
      BUKA_RICE_META_PIXEL_ID,
      'PageView'
    );
    expect(globalThis.window.fbq).toHaveBeenCalledWith(
      'trackSingle',
      BUKA_RICE_META_PIXEL_ID,
      'ViewContent',
      expect.objectContaining({ content_category: 'buka-rice', content_name: 'Buka Rice' })
    );
  });

  it('tracks mixed-cart InitiateCheckout, AddPaymentInfo, and Purchase with Buka Rice subtotal on second pixel', async () => {
    const mixedItems = [
      { id: 72, name: 'BUKA RICE COMBO', category_id: 'buka-rice', price: 15000, qty: 1 },
      { id: 7, name: 'Full Smokey Guineafowl', category_id: 'guineafowl', price: 12500, qty: 1 },
    ];

    trackInitiateCheckout({
      total: 27500,
      itemsCount: 2,
      itemIds: ['72', '7'],
      items: mixedItems,
    });

    trackAddPaymentInfo({
      total: 27500,
      itemsCount: 2,
      items: mixedItems,
    });

    await trackPurchase({
      orderId: 'SHD-BUKA-99',
      total: 27500,
      itemsCount: 2,
      items: mixedItems,
    });

    // Duplicate Purchase for same orderId should be skipped for Meta
    await trackPurchase({
      orderId: 'SHD-BUKA-99',
      total: 27500,
      itemsCount: 2,
      items: mixedItems,
    });

    expect(globalThis.window.fbq).toHaveBeenCalledWith(
      'trackSingle',
      PRIMARY_META_PIXEL_ID,
      'InitiateCheckout',
      expect.objectContaining({ value: 27500, num_items: 2 })
    );
    expect(globalThis.window.fbq).toHaveBeenCalledWith(
      'trackSingle',
      BUKA_RICE_META_PIXEL_ID,
      'InitiateCheckout',
      expect.objectContaining({
        value: 15000,
        num_items: 1,
        content_category: 'buka-rice',
        content_ids: ['72'],
      })
    );

    expect(globalThis.window.fbq).toHaveBeenCalledWith(
      'trackSingle',
      BUKA_RICE_META_PIXEL_ID,
      'AddPaymentInfo',
      expect.objectContaining({
        value: 15000,
        num_items: 1,
        content_category: 'buka-rice',
      })
    );

    const primaryPurchaseCalls = globalThis.window.fbq.mock.calls.filter(
      (c) => c[1] === PRIMARY_META_PIXEL_ID && c[2] === 'Purchase'
    );
    const bukaPurchaseCalls = globalThis.window.fbq.mock.calls.filter(
      (c) => c[1] === BUKA_RICE_META_PIXEL_ID && c[2] === 'Purchase'
    );
    expect(primaryPurchaseCalls).toHaveLength(1);
    expect(bukaPurchaseCalls).toHaveLength(1);
    expect(primaryPurchaseCalls[0][3]).toEqual(
      expect.objectContaining({ value: 27500, num_items: 2, order_id: 'SHD-BUKA-99' })
    );
    expect(bukaPurchaseCalls[0][3]).toEqual(
      expect.objectContaining({
        value: 15000,
        num_items: 1,
        content_category: 'buka-rice',
        content_ids: ['72'],
        order_id: 'SHD-BUKA-99',
      })
    );
  });
});

describe('analytics helper - Buka Rice Snapchat CAPI v3 scoping', () => {
  let localStorageMock;
  let sessionStorageMock;
  let originalFetch;

  beforeEach(() => {
    let store = {};
    let sessionStore = {};
    localStorageMock = {
      getItem: vi.fn((key) => store[key] || null),
      setItem: vi.fn((key, val) => { store[key] = String(val); }),
      removeItem: vi.fn((key) => { delete store[key]; }),
      clear: vi.fn(() => { store = {}; }),
    };
    sessionStorageMock = {
      getItem: vi.fn((key) => sessionStore[key] || null),
      setItem: vi.fn((key, val) => { sessionStore[key] = String(val); }),
      removeItem: vi.fn((key) => { delete sessionStore[key]; }),
      clear: vi.fn(() => { sessionStore = {}; }),
    };

    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true }));

    globalThis.window = {
      fbq: vi.fn(),
      snaptr: vi.fn(),
      fetch: globalThis.fetch,
      localStorage: localStorageMock,
      sessionStorage: sessionStorageMock,
      location: {
        href: 'https://smokeyhutdelight.com/menu',
        pathname: '/menu',
        search: '',
      },
    };
    globalThis.document = {
      title: 'Smokeyhut Delight',
      cookie: '_scid=scid-cookie-12345; _fbp=fb.1.123',
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.document;
  });

  it('sends zero CAPI requests for non-Buka traffic and items while keeping primary snaptr active', async () => {
    const nonBukaItems = [
      { id: 7, name: 'Full Smokey Guineafowl', category_id: 'guineafowl', price: 12500, qty: 1 },
    ];

    trackPageView();
    trackViewContent({ category: 'guineafowl', name: 'Guinea Fowl' });
    trackAddToCart({ id: 7, name: 'Full Smokey Guineafowl', price: 12500, qty: 1, category: 'guineafowl' });
    trackInitiateCheckout({ total: 12500, itemsCount: 1, itemIds: ['7'], items: nonBukaItems });
    trackAddPaymentInfo({ total: 12500, itemsCount: 1, items: nonBukaItems });
    await trackPurchase({ orderId: 'SHD-NON-BUKA-1', total: 12500, itemsCount: 1, items: nonBukaItems });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(globalThis.window.snaptr).toHaveBeenCalledWith('track', 'PAGE_VIEW');
    expect(globalThis.window.snaptr).toHaveBeenCalledWith('track', 'VIEW_CONTENT', expect.anything());
    expect(globalThis.window.snaptr).toHaveBeenCalledWith('track', 'ADD_CART', expect.anything());
    expect(globalThis.window.snaptr).toHaveBeenCalledWith('track', 'START_CHECKOUT', expect.anything());
    expect(globalThis.window.snaptr).toHaveBeenCalledWith('track', 'ADD_BILLING', expect.anything());
    expect(globalThis.window.snaptr).toHaveBeenCalledWith('track', 'PURCHASE', expect.anything());
  });

  it('sends Buka Rice PAGE_VIEW, VIEW_CONTENT, ADD_CART, and mixed-cart CAPI events with scid/ScCid and dedup', async () => {
    expect(BUKA_RICE_SNAP_PIXEL_ID).toBe('45d1f695-91b8-47a5-85d6-e24a59207ac9');

    globalThis.window.location.href = 'https://smokeyhutdelight.com/menu?category=buka-rice&ScCid=snap-click-abc';
    globalThis.window.location.search = '?category=buka-rice&ScCid=snap-click-abc';

    trackPageView();
    trackViewContent({ category: 'buka-rice', name: 'Buka Rice' });
    trackAddToCart({ id: 72, name: 'BUKA RICE COMBO', price: 15000, qty: 1, category: 'buka-rice' });

    const mixedItems = [
      { id: 72, name: 'BUKA RICE COMBO', category_id: 'buka-rice', price: 15000, qty: 1 },
      { id: 7, name: 'Full Smokey Guineafowl', category_id: 'guineafowl', price: 12500, qty: 1 },
    ];

    trackInitiateCheckout({ total: 27500, itemsCount: 2, itemIds: ['72', '7'], items: mixedItems });
    trackAddPaymentInfo({ total: 27500, itemsCount: 2, items: mixedItems });

    const customer = {
      email: 'Buyer@Example.com',
      phone: '08141748281',
      firstName: 'Ada',
      lastName: 'Obi',
      postalCode: '100001',
    };

    await trackPurchase({ orderId: 'SHD-BUKA-SNAP-1', total: 27500, itemsCount: 2, items: mixedItems, customer });
    // Second call for same orderId must be deduped
    await trackPurchase({ orderId: 'SHD-BUKA-SNAP-1', total: 27500, itemsCount: 2, items: mixedItems, customer });

    const capiCalls = globalThis.fetch.mock.calls.filter(([url]) => url === SNAP_BUKA_EVENTS_ENDPOINT);
    expect(capiCalls).toHaveLength(6);

    const payloads = capiCalls.map(([, opts]) => JSON.parse(opts.body));
    expect(payloads.map((p) => p.event_name)).toEqual([
      'PAGE_VIEW',
      'VIEW_CONTENT',
      'ADD_CART',
      'START_CHECKOUT',
      'ADD_BILLING',
      'PURCHASE',
    ]);

    expect(payloads[0].user_data).toEqual(
      expect.objectContaining({
        sc_cookie1: 'scid-cookie-12345',
        sc_click_id: 'snap-click-abc',
      })
    );

    expect(payloads[3].custom_data).toEqual({
      value: 15000,
      currency: 'NGN',
      content_ids: ['72'],
      content_category: 'buka-rice',
      num_items: 1,
    });

    expect(payloads[5].event_id).toBe('buka_purchase_SHD-BUKA-SNAP-1');
    expect(payloads[5].custom_data).toEqual({
      value: 15000,
      currency: 'NGN',
      content_ids: ['72'],
      content_category: 'buka-rice',
      num_items: 1,
      order_id: 'SHD-BUKA-SNAP-1',
    });
    expect(payloads[5].user_data).toEqual(
      expect.objectContaining({
        sc_cookie1: 'scid-cookie-12345',
        sc_click_id: 'snap-click-abc',
        em: [expect.stringMatching(/^[a-f0-9]{64}$/)],
        ph: [expect.stringMatching(/^[a-f0-9]{64}$/)],
      })
    );
  });

  it('still fires Buka Rice CAPI events when window.snaptr is undefined (e.g. ad-blocked)', async () => {
    delete globalThis.window.snaptr;
    const mixedItems = [
      { id: 72, name: 'BUKA RICE COMBO', category_id: 'buka-rice', price: 15000, qty: 1 },
      { id: 7, name: 'Full Smokey Guineafowl', category_id: 'guineafowl', price: 12500, qty: 1 },
    ];

    await trackPurchase({
      orderId: 'SHD-BUKA-NOBLOCK-1',
      total: 27500,
      itemsCount: 2,
      items: mixedItems,
      customer: { email: 'user@example.com' },
    });

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(body.event_name).toBe('PURCHASE');
    expect(body.custom_data.value).toBe(15000);
  });
});
