import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  PARENT_PRODUCT_GROUPS,
  resolveProductVariantMeta,
  groupProductsForStorefront,
  mapCatalogCardToUiProduct,
  formatVariantOrderItemName,
} from '../lib/productVariants';
import { CANONICAL_CATEGORIES } from '../lib/productsCache';
import { getPromoBirdCount } from '../lib/promoOffers';
import {
  INVENTORY_UNITS,
  PRODUCTION_CATEGORIES,
  convertInventoryUnit,
  canConvertInventoryUnit,
} from '../lib/inventoryUnits';
import {
  CHECKOUT_IDEMPOTENCY_STORAGE_KEY,
  buildCheckoutSignature,
  getOrCreateIdempotencyKey,
  clearIdempotencyKey,
  buildQuotePayload,
} from '../lib/checkoutUtils';
import {
  DELIVERY_ZONE_STORAGE_KEY,
  readSavedDeliveryZone,
  writeSavedDeliveryZone,
} from '../components/DeliveryAreaSheet';
import {
  normalizeNigerianPhone,
  isValidNigerianPhone,
  readSavedAddress,
  writeSavedAddress,
  readCustomerProfile,
  writeCustomerProfile,
  hasCompletedOnboarding,
  markOnboardingSeen,
} from '../lib/onboardingProfile';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe('Redesign V2 Storefront Catalogue & Grouping', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('defines the canonical categories including foods and combo', () => {
    const ids = CANONICAL_CATEGORIES.map((c) => c.id);
    expect(ids).toEqual(['guineafowl', 'foods', 'combo', 'chicken', 'drinks', 'sides']);
  });

  it('displays Zobo Drink variants individually on storefront while attaching sibling variants SKUs 33, 14 (never ID 12)', () => {
    const zoboConfig = PARENT_PRODUCT_GROUPS.find((g) => g.slug === 'zobo-drink');
    expect(zoboConfig).toBeDefined();
    expect(zoboConfig.variants.map((v) => v.product_id)).toEqual([19, 33, 14]);

    const raw = [
      { id: 19, name: 'Zobo Drink (Single Pcs)', category_id: 'drinks', price: 1200, stock: 0, is_active: false },
      { id: 33, name: 'Zobo Drink(6bottle)', category_id: 'drinks', price: 7000, stock: 5, is_active: true },
      { id: 14, name: 'Zobo Drink (pack of 10 bottle)', category_id: 'drinks', price: 11000, stock: 5, is_active: true },
      { id: 12, name: 'Smokey Gizzard', category_id: 'sides', price: 3500, stock: 10, is_active: true },
    ];

    const expanded = groupProductsForStorefront(raw);
    const zoboCards = expanded.filter((p) => p.parent_id === 'parent-zobo-drink');
    const gizzard = expanded.find((p) => p.id === 12);

    expect(zoboCards.map((c) => c.id)).toEqual([33, 14]);
    expect(zoboCards[0].variants.map((v) => v.id)).toEqual([33, 14]);
    expect(gizzard).toBeDefined();
    expect(gizzard.name).toBe('Smokey Gizzard');
    expect(resolveProductVariantMeta({ id: 12, name: 'Smokey Gizzard' })).toBeNull();
  });

  it('preserves backend category assignment without category slip on ID 1', () => {
    const rice = { id: 1, name: '1 Liter Bowl Guineafowl Rice', category_id: 'foods', price: 22000, stock: 5, is_active: true };
    const riceMovedToCombo = { id: 1, name: '1 Liter Bowl Guineafowl Rice', category_id: 'combo', price: 22000, stock: 5, is_active: true };
    expect(groupProductsForStorefront([rice])[0].category_id).toBe('foods');
    expect(groupProductsForStorefront([riceMovedToCombo])[0].category_id).toBe('combo');
    expect(getPromoBirdCount(rice)).toBe(0);
  });

  it('tags ID 6 Full Grill Rabbit under grill-specials without counting as a guinea fowl bird', () => {
    const rabbit = { id: 6, name: 'Full Grill Rabbit', category_id: 'sides', price: 18000, stock: 4, is_active: true };
    const grouped = groupProductsForStorefront([rabbit]);
    expect(grouped[0].collection_tags).toContain('grill-specials');
    expect(getPromoBirdCount(rabbit)).toBe(0);
  });

  it('gates mock rice dish groups behind VITE_REDESIGN_MODE=true and preserves is_mock badge', () => {
    const mockCard = {
      card_id: 'mock-smokey-jollof-rice',
      group_id: 'mock-smokey-jollof-rice',
      name: 'Smokey Firewood Jollof Rice',
      category_id: 'foods',
      is_mock: true,
      badge: 'Preview • Coming Soon',
      variants: [
        { id: 9001, variant_label: '1L Bowl', price: 14500, stock: 0, is_active: true, is_mock: true },
        { id: 9002, variant_label: '2L Bowl', price: 27000, stock: 0, is_active: true, is_mock: true },
      ],
    };

    vi.stubEnv('VITE_REDESIGN_MODE', 'false');
    expect(mapCatalogCardToUiProduct(mockCard)).toBeNull();

    vi.stubEnv('VITE_REDESIGN_MODE', 'true');
    const enabled = mapCatalogCardToUiProduct(mockCard);
    expect(enabled).not.toBeNull();
    expect(enabled.is_mock).toBe(true);
    expect(enabled.badge).toBe('Preview • Coming Soon');
    expect(enabled.variants.map((v) => v.id)).toEqual([9001, 9002]);
  });
});

describe('Inventory Unit Conversions & Production Categories', () => {
  it('supports canonical mass, volume, and discrete count conversions matching SQL helper', () => {
    expect(convertInventoryUnit(500, 'g', 'kg')).toBe(0.5);
    expect(convertInventoryUnit(2, 'kg', 'g')).toBe(2000);
    expect(convertInventoryUnit(250, 'ml', 'litres')).toBe(0.25);
    expect(convertInventoryUnit(1.5, 'litres', 'ml')).toBe(1500);
    expect(convertInventoryUnit(50, 'cl', 'litres')).toBe(0.5);
    expect(convertInventoryUnit(50, 'cl', 'ml')).toBe(500);
    expect(convertInventoryUnit(3, 'pcs', 'units')).toBe(3);
  });

  it('rejects incompatible dimensions cleanly', () => {
    expect(canConvertInventoryUnit('g', 'litres')).toBe(false);
    expect(() => convertInventoryUnit(100, 'g', 'litres')).toThrow(/Incompatible inventory unit/i);
  });

  it('includes cl/bowls units and Foods production category', () => {
    expect(INVENTORY_UNITS).toContain('cl');
    expect(INVENTORY_UNITS).toContain('bowls');
    expect(PRODUCTION_CATEGORIES.some((c) => c.id === 'foods')).toBe(true);
  });
});

describe('Idempotent Checkout Utilities & Server Quote Payload', () => {
  it('generates deterministic checkout signatures and rotates idempotency key on basket change', () => {
    const storage = createMemoryStorage();
    const sig1 = buildCheckoutSignature({
      items: [{ id: 7, qty: 2 }, { id: 19, qty: 1 }],
      deliveryType: 'delivery',
      deliveryZone: 'Lekki Phase 1',
      couponCode: 'save10',
    });
    const sig1Reordered = buildCheckoutSignature({
      items: [{ id: 19, qty: 1 }, { id: 7, qty: 2 }],
      deliveryType: 'delivery',
      deliveryZone: 'Lekki Phase 1',
      couponCode: 'SAVE10',
    });
    expect(sig1).toBe(sig1Reordered);

    const key1 = getOrCreateIdempotencyKey(sig1, storage);
    const key1Retry = getOrCreateIdempotencyKey(sig1Reordered, storage);
    expect(key1Retry).toBe(key1);

    const sig2 = buildCheckoutSignature({
      items: [{ id: 7, qty: 3 }],
      deliveryType: 'delivery',
      deliveryZone: 'Lekki Phase 1',
    });
    const key2 = getOrCreateIdempotencyKey(sig2, storage);
    expect(key2).not.toBe(key1);

    clearIdempotencyKey(storage);
    expect(storage.getItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY)).toBeNull();
  });

  it('builds quote_checkout payload preserving promo reward flags for zero-ID rewards', () => {
    const payload = buildQuotePayload({
      items: [
        { id: 7, name: 'Full Smokey Guineafowl', qty: 3 },
        { id: null, name: 'Free Gizzard Promo', qty: 1 },
      ],
      deliveryZone: 'Lekki',
      deliveryArea: 'Lekki Phase 1',
      couponCode: 'WELCOME',
      baseDeliveryFee: 2500,
    });

    expect(payload.delivery_zone).toBe('Lekki');
    expect(payload.delivery_area).toBe('Lekki Phase 1');
    expect(payload.items[0].is_promo_reward).toBe(false);
    expect(payload.items[1].is_promo_reward).toBe(true);
  });
});

describe('Delivery Area Persistence Helper', () => {
  it('persists, reads, and clears the selected Lagos delivery zone safely', () => {
    const storage = createMemoryStorage();
    expect(readSavedDeliveryZone(storage)).toBeNull();

    const saved = writeSavedDeliveryZone(
      { label: 'Abule Egba', zoneName: 'Mainland West', areaName: 'Abule Egba', price: 2500, isPickup: false },
      storage
    );
    expect(saved.label).toBe('Abule Egba');
    expect(saved.price).toBe(2500);
    expect(readSavedDeliveryZone(storage).zoneName).toBe('Mainland West');

    storage.setItem(DELIVERY_ZONE_STORAGE_KEY, '{corrupt-json');
    expect(readSavedDeliveryZone(storage)).toBeNull();

    writeSavedDeliveryZone(null, storage);
    expect(readSavedDeliveryZone(storage)).toBeNull();
  });
});

describe('Mobile PWA Onboarding Address & Profile Persistence', () => {
  it('normalizes +234 and 10-digit Nigerian numbers cleanly for checkout compatibility', () => {
    expect(normalizeNigerianPhone('+234 801 234 5678')).toBe('08012345678');
    expect(normalizeNigerianPhone('8012345678')).toBe('08012345678');
    expect(normalizeNigerianPhone('08012345678')).toBe('08012345678');
    expect(isValidNigerianPhone('+2348012345678')).toBe(true);
    expect(isValidNigerianPhone('12345')).toBe(false);
  });

  it('persists detailed onboarding address and syncs the active delivery zone', () => {
    const storage = createMemoryStorage();
    const saved = writeSavedAddress(
      {
        areaName: 'Abule Egba',
        zoneName: 'Mainland West',
        price: 2500,
        categoryId: 'home',
        label: 'Home',
        buildingType: 'House',
        entryCode: '1125',
        details: 'Flat 2B',
      },
      storage
    );

    expect(saved.label).toBe('Home');
    expect(readSavedAddress(storage).entryCode).toBe('1125');
    expect(readSavedDeliveryZone(storage).areaName).toBe('Abule Egba');
  });

  it('persists signup profile fields and tracks onboarding completion', () => {
    const storage = createMemoryStorage();
    expect(hasCompletedOnboarding(storage)).toBe(false);

    const prof = writeCustomerProfile(
      {
        phone: '+2348099988777',
        email: 'ada@example.com',
        firstName: 'Adaeze',
        lastName: 'Okafor',
        birthday: 'May 14',
        referralCode: 'sh-ada01',
        marketingOptIn: true,
      },
      storage
    );

    expect(prof.phone).toBe('08099988777');
    expect(prof.referralCode).toBe('SH-ADA01');
    expect(readCustomerProfile(storage).birthday).toBe('May 14');

    markOnboardingSeen(storage);
    expect(hasCompletedOnboarding(storage)).toBe(true);
  });

  it('guards formatVariantOrderItemName against accidental object arguments', () => {
    expect(formatVariantOrderItemName('Full Smokey Guineafowl', 'Whole', 'Fallback')).toBe('Full Smokey Guineafowl - Whole');
    expect(formatVariantOrderItemName({ id: 1, name: 'Rice' }, { id: 1 }, '1 Liter Bowl Guineafowl Rice')).toBe('1 Liter Bowl Guineafowl Rice');
    expect(formatVariantOrderItemName({ id: 1 }, { id: 1 })).toBe('');
  });
});

