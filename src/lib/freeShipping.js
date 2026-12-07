export function normalizeFeeOverrides(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((rule) => {
      if (!rule || typeof rule !== 'object') return null;
      const fee = Number(rule.fee);
      if (!Number.isFinite(fee) || fee < 0) return null;
      const zone_ids = Array.isArray(rule.zone_ids)
        ? Array.from(new Set(rule.zone_ids.map(Number).filter(Number.isFinite)))
        : [];
      const areas = Array.isArray(rule.areas)
        ? Array.from(new Set(rule.areas.map((a) => String(a || '').toLowerCase().trim()).filter(Boolean)))
        : [];
      if (zone_ids.length === 0 && areas.length === 0) return null;
      return { fee, zone_ids, areas };
    })
    .filter(Boolean);
}

/**
 * Evaluates a single product's delivery promo outcome for a given Lagos area / zone.
 * Priority:
 *   1. Custom fee override (specific area match beats whole pricing zone match)
 *   2. Exclude / Include location rules
 *   3. Eligible for Free Delivery
 */
export function resolveProductDeliveryPromo(product, { areaName = '', zoneId = null } = {}) {
  if (product?.free_shipping !== true) {
    return {
      enabled: false,
      hasLocationRules: false,
      qualifiesFree: false,
      customFee: null,
      excludedByLocation: false,
    };
  }

  const mode = String(product?.free_shipping_zone_mode || 'all').toLowerCase();
  const overrides = normalizeFeeOverrides(product?.free_shipping_fee_overrides);
  const hasLocationRules = mode === 'exclude' || mode === 'include' || overrides.length > 0;

  const areaKey = String(areaName || '').toLowerCase().trim();
  const numericZoneId = zoneId != null && zoneId !== '' ? Number(zoneId) : NaN;
  const hasNumericZoneId = Number.isFinite(numericZoneId);

  // 1. Check custom fee overrides first (area-level match takes priority over zone-level match)
  let matchedCustomFee = null;
  if (overrides.length > 0) {
    if (areaKey) {
      const areaRule = overrides.find((ov) => ov.areas.includes(areaKey));
      if (areaRule) matchedCustomFee = areaRule.fee;
    }
    if (matchedCustomFee === null && hasNumericZoneId) {
      const zoneRule = overrides.find((ov) => ov.zone_ids.includes(numericZoneId));
      if (zoneRule) matchedCustomFee = zoneRule.fee;
    }
  }

  if (matchedCustomFee !== null) {
    if (matchedCustomFee === 0) {
      return {
        enabled: true,
        hasLocationRules,
        qualifiesFree: true,
        customFee: null,
        excludedByLocation: false,
      };
    }
    return {
      enabled: true,
      hasLocationRules,
      qualifiesFree: false,
      customFee: matchedCustomFee,
      excludedByLocation: false,
    };
  }

  // 2. Fallback to exclude / include free-delivery rules
  if (mode !== 'exclude' && mode !== 'include') {
    return {
      enabled: true,
      hasLocationRules,
      qualifiesFree: true,
      customFee: null,
      excludedByLocation: false,
    };
  }

  const areas = Array.isArray(product?.free_shipping_areas)
    ? product.free_shipping_areas.map((a) => String(a || '').toLowerCase().trim()).filter(Boolean)
    : [];
  const zoneIds = Array.isArray(product?.free_shipping_zone_ids)
    ? product.free_shipping_zone_ids.map(Number).filter(Number.isFinite)
    : [];

  const areaMatched = Boolean(areaKey && areas.includes(areaKey));
  const zoneMatched = hasNumericZoneId && zoneIds.includes(numericZoneId);
  const isListed = areaMatched || zoneMatched;
  const qualifiesFree = mode === 'exclude' ? !isListed : isListed;

  return {
    enabled: true,
    hasLocationRules: true,
    qualifiesFree,
    customFee: null,
    excludedByLocation: !qualifiesFree,
  };
}

/**
 * Evaluates whether a single product qualifies for Free (₦0) delivery in the given
 * Lagos area / pricing zone.
 */
export function doesProductQualifyForFreeShipping(product, { areaName = '', zoneId = null } = {}) {
  return resolveProductDeliveryPromo(product, { areaName, zoneId }).qualifiesFree;
}

/**
 * Evaluates free shipping and custom reduced-fee overrides across the entire cart.
 * Supports per-product `free_shipping_allow_mixed_cart`: when at least one item in
 * the cart carries `free_shipping: true && free_shipping_allow_mixed_cart: true`,
 * that item sponsors free/custom-fee delivery for the mixed cart while still
 * honoring its location exclusions and custom delivery fee overrides.
 */
export function evaluateCartFreeShipping(
  items = [],
  { areaName = '', zoneId = null, hasValidDeliveryZone = false } = {}
) {
  const nonRewardItems = Array.isArray(items)
    ? items.filter((i) => i && !i.is_promo_reward)
    : [];

  if (nonRewardItems.length === 0) {
    return {
      allItemsHaveFreeShipping: false,
      hasFreeShippingCoverage: false,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: false,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    };
  }

  const allItemsHaveFreeShipping = nonRewardItems.every((i) => i.free_shipping === true);
  const mixedCartSponsors = nonRewardItems.filter(
    (i) => i.free_shipping === true && i.free_shipping_allow_mixed_cart === true
  );
  const hasMixedCartSponsor = mixedCartSponsors.length > 0;
  const hasFreeShippingCoverage = allItemsHaveFreeShipping || hasMixedCartSponsor;

  const governingItems = hasMixedCartSponsor ? mixedCartSponsors : nonRewardItems;
  const hasLocationRestrictions = governingItems.some((i) => {
    if (i?.free_shipping !== true) return false;
    const mode = String(i?.free_shipping_zone_mode || 'all').toLowerCase();
    const overrides = normalizeFeeOverrides(i?.free_shipping_fee_overrides);
    return mode === 'exclude' || mode === 'include' || overrides.length > 0;
  });

  if (!hasFreeShippingCoverage) {
    return {
      allItemsHaveFreeShipping: false,
      hasFreeShippingCoverage: false,
      hasMixedCartSponsor: false,
      hasLocationRestrictions: false,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    };
  }

  // Defer Free / custom rate until a delivery zone is picked when location rules or fee overrides exist
  if (hasLocationRestrictions && !hasValidDeliveryZone) {
    return {
      allItemsHaveFreeShipping,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor,
      hasLocationRestrictions: true,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    };
  }

  if (hasMixedCartSponsor) {
    const sponsorOutcomes = mixedCartSponsors.map((i) =>
      resolveProductDeliveryPromo(i, { areaName, zoneId })
    );
    const qualifyingSponsorOutcomes = sponsorOutcomes.filter((o) => !o.excludedByLocation);

    if (qualifyingSponsorOutcomes.length === 0) {
      return {
        allItemsHaveFreeShipping,
        hasFreeShippingCoverage: true,
        hasMixedCartSponsor: true,
        hasLocationRestrictions,
        qualifies: false,
        customDeliveryFee: null,
        hasCustomFeeOverride: false,
        excludedByLocation: true,
      };
    }

    const bestFee = qualifyingSponsorOutcomes.reduce(
      (min, o) => Math.min(min, o.customFee != null ? o.customFee : 0),
      Infinity
    );

    if (bestFee > 0) {
      return {
        allItemsHaveFreeShipping,
        hasFreeShippingCoverage: true,
        hasMixedCartSponsor: true,
        hasLocationRestrictions,
        qualifies: false,
        customDeliveryFee: bestFee,
        hasCustomFeeOverride: true,
        excludedByLocation: false,
      };
    }

    return {
      allItemsHaveFreeShipping,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: true,
      hasLocationRestrictions,
      qualifies: true,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: false,
    };
  }

  const outcomes = nonRewardItems.map((i) =>
    resolveProductDeliveryPromo(i, { areaName, zoneId })
  );

  if (outcomes.some((o) => o.excludedByLocation)) {
    return {
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions,
      qualifies: false,
      customDeliveryFee: null,
      hasCustomFeeOverride: false,
      excludedByLocation: true,
    };
  }

  const maxFee = outcomes.reduce(
    (max, o) => Math.max(max, o.customFee != null ? o.customFee : 0),
    0
  );

  if (maxFee > 0) {
    return {
      allItemsHaveFreeShipping: true,
      hasFreeShippingCoverage: true,
      hasMixedCartSponsor: false,
      hasLocationRestrictions,
      qualifies: false,
      customDeliveryFee: maxFee,
      hasCustomFeeOverride: true,
      excludedByLocation: false,
    };
  }

  return {
    allItemsHaveFreeShipping: true,
    hasFreeShippingCoverage: true,
    hasMixedCartSponsor: false,
    hasLocationRestrictions,
    qualifies: true,
    customDeliveryFee: null,
    hasCustomFeeOverride: false,
    excludedByLocation: false,
  };
}
