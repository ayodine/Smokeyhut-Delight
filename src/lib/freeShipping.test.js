import { describe, it, expect } from 'vitest';
import {
  doesProductQualifyForFreeShipping,
  evaluateCartFreeShipping,
  resolveProductDeliveryPromo,
} from './freeShipping';

const unrestrictedRice = {
  id: 72,
  name: 'BUKA RICE COMBO',
  free_shipping: true,
  free_shipping_allow_mixed_cart: false,
  free_shipping_zone_mode: 'all',
  free_shipping_areas: [],
  free_shipping_zone_ids: [],
  free_shipping_fee_overrides: [],
};

const excludedLocationsRice = {
  id: 72,
  name: 'BUKA RICE COMBO',
  free_shipping: true,
  free_shipping_allow_mixed_cart: false,
  free_shipping_zone_mode: 'exclude',
  free_shipping_areas: ['ibeju lekki', 'alakuko'],
  free_shipping_zone_ids: [16],
  free_shipping_fee_overrides: [],
};

const includeOnlyRice = {
  id: 72,
  name: 'BUKA RICE COMBO',
  free_shipping: true,
  free_shipping_allow_mixed_cart: false,
  free_shipping_zone_mode: 'include',
  free_shipping_areas: ['yaba', 'ikeja'],
  free_shipping_zone_ids: [1],
  free_shipping_fee_overrides: [],
};

const customOverrideRice = {
  id: 72,
  name: 'BUKA RICE COMBO',
  free_shipping: true,
  free_shipping_allow_mixed_cart: false,
  free_shipping_zone_mode: 'exclude',
  free_shipping_areas: ['ibeju lekki', 'alakuko', 'sangotedo'],
  free_shipping_zone_ids: [16],
  free_shipping_fee_overrides: [
    { fee: 500, zone_ids: [12, 7], areas: ['sangotedo'] },
    { fee: 1000, zone_ids: [14], areas: [] },
  ],
};

const mixedSponsorRice = {
  ...customOverrideRice,
  free_shipping_allow_mixed_cart: true,
};

const paidGuineaFowl = {
  id: 7,
  name: 'Full Smokey Guineafowl',
  free_shipping: false,
};

describe('per-product location-restricted free shipping, custom fees, and mixed-cart sponsorship', () => {
  it('allows free delivery everywhere when mode is all and no overrides exist', () => {
    expect(doesProductQualifyForFreeShipping(unrestrictedRice, { areaName: 'Ibeju Lekki', zoneId: 25 })).toBe(true);
    expect(evaluateCartFreeShipping([unrestrictedRice], { hasValidDeliveryZone: false })).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: false,
      qualifies: true,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    });
  });

  it('excludes specific areas and entire pricing zones in exclude mode', () => {
    expect(doesProductQualifyForFreeShipping(excludedLocationsRice, { areaName: 'Yaba', zoneId: 2 })).toBe(true);
    expect(doesProductQualifyForFreeShipping(excludedLocationsRice, { areaName: 'Ibeju Lekki', zoneId: 25 })).toBe(false);
    expect(doesProductQualifyForFreeShipping(excludedLocationsRice, { areaName: 'ALAKUKO', zoneId: 8 })).toBe(false);
    expect(doesProductQualifyForFreeShipping(excludedLocationsRice, { areaName: 'Ojo', zoneId: 16 })).toBe(false);

    expect(
      evaluateCartFreeShipping([excludedLocationsRice], {
        areaName: 'Alakuko',
        zoneId: 8,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: true,
    });

    expect(
      evaluateCartFreeShipping([excludedLocationsRice], {
        areaName: 'Yaba',
        zoneId: 2,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: true,
      qualifies: true,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    });
  });

  it('defers Free status until customer selects a zone when location restrictions or fee overrides exist', () => {
    expect(
      evaluateCartFreeShipping([excludedLocationsRice], {
        areaName: '',
        zoneId: null,
        hasValidDeliveryZone: false,
      })
    ).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    });

    const overrideOnlyAll = {
      ...unrestrictedRice,
      free_shipping_fee_overrides: [{ fee: 500, zone_ids: [12], areas: [] }],
    };
    expect(
      evaluateCartFreeShipping([overrideOnlyAll], {
        areaName: '',
        zoneId: null,
        hasValidDeliveryZone: false,
      })
    ).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    });
  });

  it('supports include-only mode for selected areas and zones', () => {
    expect(doesProductQualifyForFreeShipping(includeOnlyRice, { areaName: 'Yaba', zoneId: 2 })).toBe(true);
    expect(doesProductQualifyForFreeShipping(includeOnlyRice, { areaName: 'Sabo', zoneId: 1 })).toBe(true);
    expect(doesProductQualifyForFreeShipping(includeOnlyRice, { areaName: 'Lekki', zoneId: 4 })).toBe(false);

    expect(
      evaluateCartFreeShipping([includeOnlyRice], {
        areaName: 'Lekki',
        zoneId: 4,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: true,
    });
  });

  it('applies custom delivery fee overrides alongside exclusions with area > zone > exclude priority', () => {
    expect(resolveProductDeliveryPromo(customOverrideRice, { areaName: 'Abraham Adesanya', zoneId: 12 })).toEqual({
      enabled: true,
      hasLocationRules: true,
      qualifiesFree: false,
      customFee: 500,
      excludedByLocation: false,
    });

    expect(
      evaluateCartFreeShipping([customOverrideRice], {
        areaName: 'Abraham Adesanya',
        zoneId: 12,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: 500,
      hasCustomFeeOverride: true,
      excludedByLocation: false,
    });

    expect(
      evaluateCartFreeShipping([customOverrideRice], {
        areaName: 'Sangotedo',
        zoneId: 14,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: 500,
      hasCustomFeeOverride: true,
      excludedByLocation: false,
    });

    expect(
      evaluateCartFreeShipping([customOverrideRice], {
        areaName: 'Abijo',
        zoneId: 14,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: 1000,
      hasCustomFeeOverride: true,
      excludedByLocation: false,
    });

    expect(
      evaluateCartFreeShipping([customOverrideRice], {
        areaName: 'Ibeju Lekki',
        zoneId: 25,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: true,
    });

    expect(
      evaluateCartFreeShipping([customOverrideRice], {
        areaName: 'Yaba',
        zoneId: 2,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: true,
      qualifies: true,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    });
  });

  it('blocks free/custom delivery on mixed cart when allow_mixed_cart is false', () => {
    expect(
      evaluateCartFreeShipping([customOverrideRice, paidGuineaFowl], {
        areaName: 'Abraham Adesanya',
        zoneId: 12,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: false,
      hasFreeShippingCoverage: false,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: false,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    });
  });

  it('honors free & custom-fee delivery on mixed cart when allow_mixed_cart is enabled while keeping exclusions', () => {
    // 1. Before zone selected -> defers Free so Select zone renders
    expect(
      evaluateCartFreeShipping([mixedSponsorRice, paidGuineaFowl], {
        areaName: '',
        zoneId: null,
        hasValidDeliveryZone: false,
      })
    ).toEqual({
      allItemsHaveFreeShipping: false,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: true,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    });

    // 2. Eligible area (Yaba) -> Free for entire mixed cart
    expect(
      evaluateCartFreeShipping([mixedSponsorRice, paidGuineaFowl], {
        areaName: 'Yaba',
        zoneId: 2,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: false,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: true,
      hasLocationRestrictions: true,
      qualifies: true,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    });

    // 3. Custom fee zone (Location 13 / Abraham Adesanya) -> ₦500 for mixed cart
    expect(
      evaluateCartFreeShipping([mixedSponsorRice, paidGuineaFowl], {
        areaName: 'Abraham Adesanya',
        zoneId: 12,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: false,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: true,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: 500,
      hasCustomFeeOverride: true,
      excludedByLocation: false,
    });

    // 4. Excluded area (Ibeju Lekki) -> still excluded (standard zone fee applies)
    expect(
      evaluateCartFreeShipping([mixedSponsorRice, paidGuineaFowl], {
        areaName: 'Ibeju Lekki',
        zoneId: 25,
        hasValidDeliveryZone: true,
      })
    ).toEqual({
      allItemsHaveFreeShipping: false,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: true,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: true,
    });
  });

  it('produces exact customer fee vs base zone fee across Amuwo Odofin, Ago Palace, Sangotedo/Ijaiye, and synced Product 73 exclusions', () => {
    const EXCLUDED_AREAS = [
      'ibeju lekki',
      'akute',
      'ikorodu',
      'ojo',
      'ayobo bustop',
      'ijegun',
      'abule ado',
      'satellite town',
      'igando',
      'ikotun abaranje',
      'alimosho',
      'badore',
      'awoyaya',
    ];
    const sharedConfig = {
      free_shipping: true,
      free_shipping_allow_mixed_cart: true,
      free_shipping_zone_mode: 'exclude',
      free_shipping_zone_ids: [8, 9, 13, 14, 16, 25],
      free_shipping_areas: EXCLUDED_AREAS,
      free_shipping_fee_overrides: [{ fee: 500, zone_ids: [12, 7], areas: [] }],
    };
    const bukaRice72 = { id: 72, name: 'BUKA RICE', ...sharedConfig };
    const bukaCombo73 = { id: 73, name: 'BUKA RICE & 1 GUINEAFOWL COMBO', ...sharedConfig };

    const computeCheckoutFees = (cartItems, zone) => {
      const fs = evaluateCartFreeShipping(cartItems, {
        areaName: zone.name,
        zoneId: zone.id,
        hasValidDeliveryZone: true,
      });
      const customerFee = fs.qualifies
        ? 0
        : fs.hasCustomFeeOverride && fs.customDeliveryFee != null
          ? fs.customDeliveryFee
          : zone.price;
      return { customerFee, baseDeliveryFee: zone.price, freeShippingState: fs };
    };

    // Amuwo Odofin (zone 5, ₦4,000) & ago palace (zone 6, ₦4,000) -> Customer pays ₦0, base zone fee is ₦4,000
    for (const zone of [
      { id: 5, name: 'Amuwo Odofin', price: 4000 },
      { id: 6, name: 'ago palace', price: 4000 },
    ]) {
      expect(computeCheckoutFees([bukaRice72], zone)).toMatchObject({
        customerFee: 0,
        baseDeliveryFee: 4000,
      });
      expect(computeCheckoutFees([bukaCombo73], zone)).toMatchObject({
        customerFee: 0,
        baseDeliveryFee: 4000,
      });
      expect(computeCheckoutFees([bukaRice72, paidGuineaFowl], zone)).toMatchObject({
        customerFee: 0,
        baseDeliveryFee: 4000,
      });
    }

    // Sangotedo (zone 12, ₦4,500) & Ijaiye (zone 7, ₦4,500) -> Customer pays ₦500, base zone fee is ₦4,500
    for (const zone of [
      { id: 12, name: 'Sangotedo', price: 4500 },
      { id: 7, name: 'Ijaiye', price: 4500 },
    ]) {
      expect(computeCheckoutFees([bukaRice72], zone)).toMatchObject({
        customerFee: 500,
        baseDeliveryFee: 4500,
      });
      expect(computeCheckoutFees([bukaCombo73], zone)).toMatchObject({
        customerFee: 500,
        baseDeliveryFee: 4500,
      });
    }

    // Excluded areas -> Full zone fee applies for BOTH Product 72 and synced Product 73
    for (const excludedZone of [
      { id: 16, name: 'Igando', price: 6000 },
      { id: 25, name: 'Ikorodu', price: 6000 },
      { id: 12, name: 'Badore', price: 4500 },
    ]) {
      // Note: zone 12 has a ₦500 zone_id override which takes priority before area exclude if zone_id matches,
      // while Igando (zone 16) and Ikorodu (zone 25) are excluded at zone/area level -> ₦6,000.
      const res72 = computeCheckoutFees([bukaRice72], excludedZone);
      const res73 = computeCheckoutFees([bukaCombo73], excludedZone);
      expect(res72).toEqual(res73);
      if (excludedZone.name !== 'Badore') {
        expect(res72.customerFee).toBe(excludedZone.price);
        expect(res72.freeShippingState.excludedByLocation).toBe(true);
      }
    }
  });
});
