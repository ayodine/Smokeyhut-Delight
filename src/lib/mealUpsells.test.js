import { describe, expect, it } from 'vitest';
import {
  getBukaRiceUpsellSuggestions,
  getCartUpsellSuggestions,
  isBukaRiceComboProduct,
  isBukaRiceProduct,
  isGuineaFowlProduct,
  shouldTriggerPostAddUpsell,
} from './mealUpsells';

const SAMPLE_CATALOG = [
  {
    id: 72,
    name: 'BUKA RICE',
    category_id: 'buka-rice',
    price: 15000,
    stock: 9000,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: 'https://example.com/buka.jpg',
    free_shipping: true,
    free_shipping_allow_mixed_cart: true,
  },
  {
    id: 73,
    name: 'BUKA RICE & 1 GUINEAFOWL COMBO',
    category_id: 'buka-rice',
    price: 27500,
    stock: 9000,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: 'https://example.com/buka-combo.jpg',
    free_shipping: true,
    free_shipping_allow_mixed_cart: true,
  },
  {
    id: 7,
    name: 'Full Smokey Guineafowl',
    category_id: 'guineafowl',
    price: 12500,
    stock: 600,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: 'https://example.com/gf-whole.jpg',
  },
  {
    id: 10,
    name: 'Full Smokey Guineafowl (chopped)',
    category_id: 'guineafowl',
    price: 12500,
    stock: 400,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: 'https://example.com/gf-chopped.jpg',
  },
  {
    id: 24,
    name: 'KING SIZE SMOKEY GUINEAFOWL + GIZZARD',
    category_id: 'guineafowl',
    price: 17000,
    stock: 150,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: 'https://example.com/gf-king.jpg',
  },
  {
    id: 20,
    name: 'GUINEAFOWL',
    category_id: 'guineafowl',
    price: 16000,
    stock: 19,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: null,
  },
  {
    id: 30,
    name: 'KING SIZE EXTRA + GIZZARD',
    category_id: 'guineafowl',
    price: 20000,
    stock: 0,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: 'https://example.com/gf-oos.jpg',
  },
  {
    id: 75,
    name: 'Peppered Snail',
    category_id: 'sides',
    price: 3500,
    stock: 99999,
    is_active: true,
    is_mock: false,
    unit: 'piece',
    image: 'https://example.com/snail.jpg',
  },
  {
    id: 2,
    name: 'Extra Bag',
    category_id: 'sides',
    price: 600,
    stock: 39,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: 'https://example.com/bag.jpg',
  },
  {
    id: 9,
    name: 'Full Smokey Chicken',
    category_id: 'chicken',
    price: 12000,
    stock: 900,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: 'https://example.com/chicken.jpg',
  },
  {
    id: 18,
    name: 'zobo',
    category_id: 'drinks',
    price: 2000,
    stock: 135,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: null,
  },
  {
    id: 32,
    name: 'BUY 10 GET 11 GUINEAFOWL',
    category_id: 'combo',
    price: 125000,
    stock: 39,
    is_active: true,
    is_mock: false,
    unit: 'portion',
    image: 'https://example.com/bulk.jpg',
  },
  {
    id: 99,
    name: 'Mock Preview Dish',
    category_id: 'sides',
    price: 5000,
    stock: 50,
    is_active: true,
    is_mock: true,
    unit: 'portion',
    image: 'https://example.com/mock.jpg',
  },
];

describe('mealUpsells engine', () => {
  it('identifies standalone Buka Rice vs Buka Rice Combo and Guinea Fowl products', () => {
    expect(isBukaRiceProduct(SAMPLE_CATALOG[0])).toBe(true);
    expect(isBukaRiceComboProduct(SAMPLE_CATALOG[0])).toBe(false);
    expect(isBukaRiceProduct(SAMPLE_CATALOG[1])).toBe(true);
    expect(isBukaRiceComboProduct(SAMPLE_CATALOG[1])).toBe(true);
    expect(isBukaRiceProduct(SAMPLE_CATALOG[2])).toBe(false);

    expect(isGuineaFowlProduct(SAMPLE_CATALOG[2])).toBe(true);
    expect(isGuineaFowlProduct(SAMPLE_CATALOG[1])).toBe(false); // Buka Rice Combo isn't standalone GF add-on
    expect(isGuineaFowlProduct(SAMPLE_CATALOG[11])).toBe(false); // Bulk pack excluded
  });

  it('prioritizes Guinea Fowl and Peppered Snail for standalone Buka Rice and filters Extra Bag, OOS, mock, and imageless duplicates', () => {
    const result = getBukaRiceUpsellSuggestions({
      triggerProduct: SAMPLE_CATALOG[0],
      cartItems: [SAMPLE_CATALOG[0]],
      catalogProducts: SAMPLE_CATALOG,
      limit: 6,
      excludeInCart: true,
    });

    expect(result.shouldShow).toBe(true);
    expect(result.keepsFreeDelivery).toBe(true);
    expect(result.prioritizeSidesFirst).toBe(false);

    const ids = result.suggestions.map((s) => s.id);
    expect(ids[0]).toBe(7); // Full Smokey Guineafowl
    expect(ids[1]).toBe(75); // Peppered Snail
    expect(ids).toContain(10);
    expect(ids).toContain(24);
    expect(ids).toContain(18); // Zobo (imageless drink allowed because no drinks have images)
    expect(ids).not.toContain(2); // Extra Bag excluded
    expect(ids).not.toContain(20); // Imageless duplicate GUINEAFOWL excluded
    expect(ids).not.toContain(30); // Out of stock excluded
    expect(ids).not.toContain(99); // Mock excluded
    expect(ids).not.toContain(32); // Bulk combo pack excluded
  });

  it('prioritizes Peppered Snail and Drinks first when ordering Buka Rice & 1 Guineafowl Combo or when Guinea Fowl is already in cart', () => {
    const comboResult = getBukaRiceUpsellSuggestions({
      triggerProduct: SAMPLE_CATALOG[1],
      cartItems: [SAMPLE_CATALOG[1]],
      catalogProducts: SAMPLE_CATALOG,
      limit: 6,
      excludeInCart: true,
    });

    expect(comboResult.shouldShow).toBe(true);
    expect(comboResult.prioritizeSidesFirst).toBe(true);
    expect(comboResult.heading).toBe('Add a side');
    expect(comboResult.suggestions[0].id).toBe(75); // Peppered Snail first
    expect(comboResult.suggestions[1].id).toBe(18); // Zobo second
    expect(comboResult.suggestions[0].isHeroPick).toBe(true);
    expect(comboResult.suggestions[1].isHeroPick).toBe(false);
    expect(comboResult.suggestions[1].displayTitle).toBe('Zobo');
    expect(comboResult.suggestions[1].variantNote).toBe('Chilled');
  });

  it('dynamically includes newly added sides from catalog without code changes', () => {
    const catalogWithNewSide = [
      ...SAMPLE_CATALOG,
      {
        id: 105,
        name: 'Peppered Gizzard Cup',
        category_id: 'sides',
        price: 4000,
        stock: 25,
        is_active: true,
        is_mock: false,
        unit: 'cup',
        image: 'https://example.com/gizzard.jpg',
      },
    ];

    const cartResult = getCartUpsellSuggestions({
      cartItems: [SAMPLE_CATALOG[1], SAMPLE_CATALOG[7]], // Buka combo + Peppered Snail already in cart
      catalogProducts: catalogWithNewSide,
      limit: 6,
    });

    expect(cartResult.shouldShow).toBe(true);
    expect(cartResult.suggestions.map((s) => s.id)).not.toContain(75);
    expect(cartResult.suggestions[0].id).toBe(105);
  });

  it('returns shouldShow=false for non-Buka Rice carts and gates post-add popup cleanly', () => {
    const nonBukaCart = getCartUpsellSuggestions({
      cartItems: [SAMPLE_CATALOG[2], SAMPLE_CATALOG[10]],
      catalogProducts: SAMPLE_CATALOG,
    });
    expect(nonBukaCart.shouldShow).toBe(false);

    expect(
      shouldTriggerPostAddUpsell({
        addedProduct: SAMPLE_CATALOG[0],
        nextCartItems: [SAMPLE_CATALOG[0]],
        catalogProducts: SAMPLE_CATALOG,
        pathname: '/menu',
        dismissedSession: false,
      }),
    ).toBe(true);

    expect(
      shouldTriggerPostAddUpsell({
        addedProduct: SAMPLE_CATALOG[0],
        nextCartItems: [SAMPLE_CATALOG[0]],
        catalogProducts: SAMPLE_CATALOG,
        pathname: '/checkout',
        dismissedSession: false,
      }),
    ).toBe(false);

    expect(
      shouldTriggerPostAddUpsell({
        addedProduct: SAMPLE_CATALOG[0],
        nextCartItems: [SAMPLE_CATALOG[0]],
        catalogProducts: SAMPLE_CATALOG,
        pathname: '/menu',
        dismissedSession: true,
      }),
    ).toBe(false);
  });

  it('ranks grouped Travel Standard Dry variants below Peppered Snail and Chopped for standalone Buka Rice', () => {
    const groupedCatalog = [
      SAMPLE_CATALOG[0], // BUKA RICE #72
      {
        id: 7,
        parent_id: 'parent-smokey-guinea-fowl',
        name: 'Full Smokey Guineafowl',
        category_id: 'guineafowl',
        image: 'https://example.com/gf-whole.jpg',
        variants: [
          {
            id: 7,
            parent_name: 'Full Smokey Guineafowl',
            name: 'Full Smokey Guineafowl',
            variant_label: 'Whole',
            price: 12500,
            stock: 600,
            is_active: true,
            category_id: 'guineafowl',
          },
          {
            id: 10,
            parent_name: 'Full Smokey Guineafowl',
            name: 'Full Smokey Guineafowl (chopped)',
            variant_label: 'Chopped',
            price: 12500,
            stock: 400,
            is_active: true,
            category_id: 'guineafowl',
          },
          {
            id: 5,
            parent_name: 'Full Smokey Guineafowl',
            name: 'Travel standard Dry Guineafowl',
            variant_label: 'Travel Standard Dry',
            price: 13000,
            stock: 300,
            is_active: true,
            category_id: 'guineafowl',
          },
        ],
      },
      SAMPLE_CATALOG[7], // Peppered Snail #75
    ];

    const result = getBukaRiceUpsellSuggestions({
      triggerProduct: SAMPLE_CATALOG[0],
      cartItems: [],
      catalogProducts: groupedCatalog,
      limit: 6,
      excludeInCart: false,
    });

    expect(result.suggestions.map((s) => s.id)).toEqual([7, 75, 10, 5]);
    expect(result.suggestions[0].badgeText).toBe('Best Pair');
    expect(result.suggestions[0].isHeroPick).toBe(true);
    expect(result.suggestions[0].displayTitle).toBe('Full Smokey Guineafowl');
    expect(result.suggestions[0].variantNote).toBe('Whole');
    expect(result.suggestions[1].badgeText).toBe('Popular Side');
    expect(result.suggestions[1].variantNote).toBe('Per piece');
    expect(result.suggestions[3].badgeText).toBe('Travel Dry');
    expect(result.suggestions[3].variantNote).toBe('Travel Dry');
    expect(result.subtitle).not.toContain('chilled drinks');
  });
});
