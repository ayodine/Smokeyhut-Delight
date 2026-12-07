import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { shouldUseMockOrderFallbacks } from '../lib/orderDisplay';
import { shouldIncludeMockProducts, groupProductsForStorefront, mapCatalogCardToUiProduct } from '../lib/productVariants';
import { EDGE_CACHE_CONTROL, buildEdgeHeaders } from '../../functions/api/_cache';
import { onRequestGet as storefrontFeedGet } from '../../functions/api/storefront-feed';
import { onRequestGet as catalogGet } from '../../functions/api/catalog';

describe('Stage 2 Production Readiness Verification', () => {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  });

  it('TC-012: gates mock orders and mock catalog items off in production mode', () => {
    expect(shouldUseMockOrderFallbacks({ DEV: false })).toBe(false);
    expect(shouldUseMockOrderFallbacks({ DEV: false, VITE_ENABLE_MOCK_ORDERS: 'true' })).toBe(true);
    expect(shouldUseMockOrderFallbacks({ DEV: true })).toBe(true);

    expect(shouldIncludeMockProducts({ DEV: false, VITE_REDESIGN_MODE: 'true' })).toBe(false);
    expect(shouldIncludeMockProducts({ DEV: false, VITE_ENABLE_MOCK_PRODUCTS: 'true' })).toBe(true);
    expect(shouldIncludeMockProducts({ DEV: true, VITE_REDESIGN_MODE: 'true' })).toBe(true);
    expect(shouldIncludeMockProducts({ DEV: true, VITE_REDESIGN_MODE: 'false' })).toBe(false);

    const sampleRaw = [
      { id: 101, name: 'Real Smokey Chicken', price: 15000, stock: 5, is_active: true, is_mock: false },
      { id: 999, name: 'Mock Preview Platter', price: 25000, stock: 5, is_active: true, is_mock: true },
    ];
    const prodGrouped = groupProductsForStorefront(sampleRaw, { includeMock: false });
    expect(prodGrouped.map((p) => p.id)).toEqual([101]);

    const mockCard = { card_id: 999, name: 'Mock Preview Platter', is_mock: true, variants: [] };
    expect(mapCatalogCardToUiProduct(mockCard, { includeMock: false })).toBeNull();
  });

  it('TC-013: offline guard helper detects navigator.onLine === false', () => {
    const isOffline = (nav) => typeof nav !== 'undefined' && nav?.onLine === false;
    expect(isOffline({ onLine: false })).toBe(true);
    expect(isOffline({ onLine: true })).toBe(false);
    expect(isOffline(undefined)).toBe(false);
  });

  it('TC-014: Cloudflare Pages Functions return Cache-Control and HIT/MISS headers', async () => {
    const headers = buildEdgeHeaders('MISS');
    expect(headers['Cache-Control']).toBe(EDGE_CACHE_CONTROL);
    expect(headers['X-Cache-Status']).toBe('MISS');

    const cacheStore = new Map();
    globalThis.caches = {
      default: {
        match: vi.fn(async (req) => cacheStore.get(req.url) || null),
        put: vi.fn(async (req, res) => {
          cacheStore.set(req.url, res);
        }),
      },
    };

    const mockFeedPayload = { catalog_groups: [{ card_id: 7, name: 'Full Smokey Guineafowl' }] };
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify(mockFeedPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const pending = [];
    const waitUntil = (p) => pending.push(p);
    const env = {
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'anon-test-key',
    };

    const missRes = await storefrontFeedGet({
      request: new Request('https://www.smokeyhutdelight.com/api/storefront-feed'),
      env,
      waitUntil,
    });
    await Promise.all(pending);

    expect(missRes.status).toBe(200);
    expect(missRes.headers.get('X-Cache-Status')).toBe('MISS');
    expect(missRes.headers.get('Cache-Control')).toBe(EDGE_CACHE_CONTROL);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    const hitRes = await storefrontFeedGet({
      request: new Request('https://www.smokeyhutdelight.com/api/storefront-feed'),
      env,
      waitUntil,
    });
    expect(hitRes.status).toBe(200);
    expect(hitRes.headers.get('X-Cache-Status')).toBe('HIT');
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    const catRes = await catalogGet({
      request: new Request('https://www.smokeyhutdelight.com/api/catalog?category=foods&limit=12&offset=0'),
      env,
      waitUntil,
    });
    expect(catRes.status).toBe(200);
    expect(catRes.headers.get('X-Cache-Status')).toBe('MISS');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    const [, init] = globalThis.fetch.mock.calls[1];
    expect(JSON.parse(init.body)).toEqual({
      p_category: 'foods',
      p_search: null,
      p_limit: 12,
      p_offset: 0,
    });
  });
});
