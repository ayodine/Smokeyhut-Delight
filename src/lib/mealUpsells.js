import { getCutoffState } from './deliveryCutoff';
import { getPreorderState } from './preorderUtils';
import { formatVariantOrderItemName } from './productVariants';

const NON_FOOD_UTILITY_REGEX = /extra\s*bag|carrier\s*bag|takeaway\s*bag|packaging|delivery\s*fee/i;
const BUKA_RICE_REGEX = /buka\s*rice/i;
const BUKA_COMBO_REGEX = /guinea\s*fowl|combo|chicken/i;
const GUINEA_FOWL_REGEX = /guinea\s*fowl/i;
const BULK_PACK_REGEX = /buy\s*\d+|pack|party/i;

function toEditorialTitleCase(str) {
  const clean = String(str || '').trim();
  if (!clean) return '';
  // Normalize ALL-CAPS or all-lowercase names cleanly while preserving '+' & hyphens
  if (clean === clean.toUpperCase() || clean === clean.toLowerCase()) {
    return clean.replace(/\b([a-zA-Z])([a-zA-Z']*)\b/g, (_, first, rest) =>
      first.toUpperCase() + rest.toLowerCase(),
    );
  }
  return clean;
}

function mapVariantLabelToNote(rawLabel) {
  const clean = String(rawLabel || '').trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();
  if (lower.includes('standard king')) return 'Standard';
  if (lower.includes('extra dry king')) return 'Extra Dry';
  if (lower.includes('travel standard dry')) return 'Travel Dry';
  if (lower.includes('king size extra')) return 'King Extra';
  if (lower === 'whole' || lower === 'chopped') {
    return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
  }
  return clean;
}

export function formatSuggestionDisplay(item, canonicalName) {
  const cat = String(item?.category_id || '').toLowerCase().trim();
  const rawBase = String(item?.parent_name || item?.original_name || item?.name || canonicalName || '').trim();
  const stripped = rawBase
    .replace(/\s*\(chopped\)\s*/i, ' ')
    .replace(/\s*travel\s+standard\s+dry\s*/i, 'Full Smokey ')
    .replace(/\s+/g, ' ')
    .trim();

  let displayTitle = toEditorialTitleCase(stripped || canonicalName);
  if (/^king size smokey guineafowl \+ gizzard$/i.test(displayTitle)) {
    displayTitle = 'King Size Guineafowl + Gizzard';
  } else if (/^extra dry king size guineafowl \+ gizzard$/i.test(displayTitle)) {
    displayTitle = 'Extra Dry King Guineafowl';
  }

  let variantNote = mapVariantLabelToNote(item?.variant_label);
  const lowerCanon = String(canonicalName || '').toLowerCase();
  if (!variantNote) {
    if (lowerCanon.includes('chopped')) {
      variantNote = 'Chopped';
    } else if (lowerCanon.includes('travel') || lowerCanon.includes('extra dry')) {
      variantNote = 'Travel Dry';
    } else if (lowerCanon.includes('snail')) {
      variantNote = 'Per piece';
    } else if (cat === 'drinks') {
      variantNote = 'Chilled';
    }
  }

  return { displayTitle, variantNote };
}

function buildTruthfulUpsellCopy(suggestions, prioritizeSidesFirst) {
  const hasSides = suggestions.some((s) => String(s.category_id || '').toLowerCase() === 'sides');
  const hasDrinks = suggestions.some((s) => String(s.category_id || '').toLowerCase() === 'drinks');
  const hasProteins = suggestions.some((s) => {
    const c = String(s.category_id || '').toLowerCase();
    return c === 'guineafowl' || c === 'chicken';
  });

  if (prioritizeSidesFirst) {
    let subtitle = 'Add an extra firewood-grilled cut to share.';
    if (hasSides && hasDrinks && hasProteins) {
      subtitle = 'Pair with peppered snail, chilled drinks, or extra grill cuts.';
    } else if (hasSides && hasDrinks) {
      subtitle = 'Pair your meal with peppered snail and chilled drinks.';
    } else if (hasSides && hasProteins) {
      subtitle = 'Pair with peppered snail or extra smokey grill cuts.';
    } else if (hasSides) {
      subtitle = 'Add freshly prepared sides to your meal.';
    }
    return {
      heading: 'Add a side',
      subtitle,
    };
  }

  let subtitle = 'Add firewood-grilled proteins or sides to your order.';
  if (hasSides && hasProteins && hasDrinks) {
    subtitle = 'Pair with firewood-grilled guinea fowl, peppered snail, or chilled drinks.';
  } else if (hasSides && hasProteins) {
    subtitle = 'Pair with firewood-grilled guinea fowl or peppered snail.';
  } else if (hasSides) {
    subtitle = 'Pair your Buka Rice with freshly made sides.';
  }
  return {
    heading: 'Complete your Buka Rice',
    subtitle,
  };
}

function getDisplayName(product) {
  if (!product) return '';
  if (product.variant_label) {
    return formatVariantOrderItemName(
      product.parent_name || product.name,
      product.variant_label,
      product.original_name || product.name,
    );
  }
  return String(product.original_name || product.name || product.parent_name || '').trim();
}

export function isBukaRiceProduct(product) {
  if (!product) return false;
  const cat = String(product.category_id || product.category || '').toLowerCase().trim();
  if (cat === 'buka-rice') return true;
  const name = `${product.parent_name || ''} ${product.original_name || ''} ${product.name || ''}`;
  return BUKA_RICE_REGEX.test(name);
}

export function isBukaRiceComboProduct(product) {
  if (!isBukaRiceProduct(product)) return false;
  const name = `${product.parent_name || ''} ${product.original_name || ''} ${product.name || ''}`;
  return BUKA_COMBO_REGEX.test(name);
}

export function isGuineaFowlProduct(product) {
  if (!product) return false;
  const name = `${product.parent_name || ''} ${product.original_name || ''} ${product.name || ''}`;
  if (BUKA_RICE_REGEX.test(name) || BULK_PACK_REGEX.test(name)) {
    return false;
  }
  const cat = String(product.category_id || product.category || '').toLowerCase().trim();
  if (cat === 'guineafowl') return true;
  return GUINEA_FOWL_REGEX.test(name);
}

export function isExcludedUtilityItem(product) {
  if (!product) return true;
  const name = `${product.parent_name || ''} ${product.original_name || ''} ${product.name || ''}`;
  return NON_FOOD_UTILITY_REGEX.test(name);
}

export function flattenCatalogProducts(catalogProducts = []) {
  if (!Array.isArray(catalogProducts)) return [];
  const byId = new Map();

  for (const entry of catalogProducts) {
    if (!entry) continue;
    const children =
      Array.isArray(entry.variants) && entry.variants.length > 0 ? entry.variants : [entry];

    for (const sku of children) {
      if (!sku || sku.id == null) continue;
      const key = String(sku.id);
      const merged = {
        ...entry,
        ...sku,
        id: sku.id,
        category_id: sku.category_id ?? entry.category_id ?? entry.category ?? '',
        image: sku.image || entry.image || null,
        unit: sku.unit || entry.unit || 'portion',
        is_mock: Boolean(sku.is_mock || entry.is_mock),
        parent_name: sku.parent_name || entry.parent_name || (sku.variant_label ? entry.name : undefined),
      };
      if (!byId.has(key)) {
        byId.set(key, merged);
      }
    }
  }

  return Array.from(byId.values());
}

function isSellableBaseItem(item, now = new Date()) {
  if (!item || item.is_active === false || item.is_mock) return false;
  if (isExcludedUtilityItem(item) || isBukaRiceProduct(item)) return false;

  const cat = String(item.category_id || '').toLowerCase().trim();
  if (cat === 'combo' || cat === 'combo-packs') return false;

  const preorder = getPreorderState(item, now);
  if (
    preorder?.isPreorderEnabled &&
    ['closed', 'completed', 'capacity_reached'].includes(preorder.windowState)
  ) {
    return false;
  }

  if (preorder?.isPreorderEnabled) {
    return Boolean(preorder.isPreorderActive);
  }

  return Number(item.stock ?? 0) > 0;
}

export function isSellableUpsellCandidate(item, categoriesWithImages = new Set(), now = new Date()) {
  if (!isSellableBaseItem(item, now)) return false;
  const cat = String(item.category_id || '').toLowerCase().trim();
  if (!item.image && categoriesWithImages.has(cat)) {
    return false;
  }
  return true;
}

function scoreCandidate(item, prioritizeSidesFirst) {
  const cat = String(item.category_id || '').toLowerCase().trim();
  const name = getDisplayName(item).toLowerCase();
  const isDry = name.includes('travel') || name.includes('dry');

  if (!prioritizeSidesFirst) {
    if (cat === 'guineafowl' && name.includes('full smokey guineafowl') && !name.includes('chopped') && !isDry) {
      return { rank: 10, badgeText: 'Best Pair' };
    }
    if (name.includes('snail') || cat === 'sides') {
      return name.includes('snail')
        ? { rank: 20, badgeText: 'Popular Side' }
        : { rank: 50, badgeText: 'Tasty Side' };
    }
    if (cat === 'guineafowl' && name.includes('chopped')) {
      return { rank: 30, badgeText: 'Chopped' };
    }
    if (cat === 'guineafowl' && name.includes('king size') && !isDry) {
      return { rank: 40, badgeText: 'King Size' };
    }
    if (cat === 'drinks') {
      return { rank: 60, badgeText: 'Chilled Drink' };
    }
    if (cat === 'chicken') {
      return { rank: 70, badgeText: 'Grill Pick' };
    }
    if (cat === 'guineafowl') {
      return { rank: 80, badgeText: isDry ? 'Travel Dry' : 'Smokey Grill' };
    }
    return { rank: 100, badgeText: 'Add-on' };
  }

  // Combo / cart already has Guinea Fowl -> prioritize sides & drinks first
  if (name.includes('snail')) {
    return { rank: 10, badgeText: 'Popular Side' };
  }
  if (cat === 'sides') {
    return { rank: 20, badgeText: 'Tasty Side' };
  }
  if (cat === 'drinks') {
    return { rank: 30, badgeText: 'Chilled Drink' };
  }
  if (cat === 'guineafowl' && name.includes('full smokey guineafowl') && !name.includes('chopped') && !isDry) {
    return { rank: 40, badgeText: 'Add Extra' };
  }
  if (cat === 'guineafowl' && name.includes('king size') && !isDry) {
    return { rank: 45, badgeText: 'Add Extra' };
  }
  if (cat === 'guineafowl') {
    return { rank: 55, badgeText: 'Add Extra' };
  }
  if (cat === 'chicken') {
    return { rank: 65, badgeText: 'Add Extra' };
  }
  return { rank: 100, badgeText: 'Add-on' };
}

export function getBukaRiceUpsellSuggestions({
  triggerProduct,
  cartItems = [],
  catalogProducts = [],
  limit = 6,
  excludeInCart = true,
  now = new Date(),
} = {}) {
  if (!isBukaRiceProduct(triggerProduct)) {
    return {
      shouldShow: false,
      heading: '',
      subtitle: '',
      keepsFreeDelivery: false,
      prioritizeSidesFirst: false,
      suggestions: [],
    };
  }

  const flattened = flattenCatalogProducts(catalogProducts);
  const categoriesWithImages = new Set();

  for (const item of flattened) {
    if (isSellableBaseItem(item, now) && item.image) {
      categoriesWithImages.add(String(item.category_id || '').toLowerCase().trim());
    }
  }

  const cartIdSet = new Set((cartItems || []).map((i) => String(i.id)));
  const isCombo = isBukaRiceComboProduct(triggerProduct);
  const cartHasGuineaFowl =
    (cartItems || []).some(isGuineaFowlProduct) || (cartItems || []).some(isBukaRiceComboProduct);
  const prioritizeSidesFirst = isCombo || cartHasGuineaFowl;

  const seenNames = new Set();
  const candidates = [];

  for (const item of flattened) {
    if (!isSellableUpsellCandidate(item, categoriesWithImages, now)) continue;
    if (excludeInCart && cartIdSet.has(String(item.id))) continue;

    const displayName = getDisplayName(item);
    const nameKey = displayName.toLowerCase();
    if (!nameKey || seenNames.has(nameKey)) continue;
    seenNames.add(nameKey);

    const cutoff = getCutoffState(item, now);
    const isPastCutoff = Boolean(cutoff?.hasCutoff && cutoff?.isPastCutoff);
    const { rank, badgeText } = scoreCandidate(item, prioritizeSidesFirst);

    const { displayTitle, variantNote } = formatSuggestionDisplay(item, displayName);

    candidates.push({
      id: item.id,
      name: displayName,
      displayTitle,
      variantNote,
      shortName: item.short_label || displayName,
      price: Number(item.price || 0),
      unit: item.unit || 'portion',
      image: item.image || null,
      category_id: item.category_id,
      badgeText,
      isPastCutoff,
      rank,
      rawProduct: item,
    });
  }

  candidates.sort((a, b) => {
    if (a.isPastCutoff !== b.isPastCutoff) return a.isPastCutoff ? 1 : -1;
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.price - b.price;
  });

  const sliced = candidates.slice(0, Math.max(0, limit)).map((item, idx) => ({
    ...item,
    isHeroPick: idx === 0,
  }));
  const keepsFreeDelivery = Boolean(
    triggerProduct?.free_shipping && triggerProduct?.free_shipping_allow_mixed_cart,
  );
  const { heading, subtitle } = buildTruthfulUpsellCopy(sliced, prioritizeSidesFirst);

  return {
    shouldShow: sliced.length > 0,
    heading,
    subtitle,
    keepsFreeDelivery,
    prioritizeSidesFirst,
    suggestions: sliced,
  };
}

export function getCartUpsellSuggestions({
  cartItems = [],
  catalogProducts = [],
  limit = 6,
  now = new Date(),
} = {}) {
  const bukaItems = (cartItems || []).filter(isBukaRiceProduct);
  if (bukaItems.length === 0) {
    return {
      shouldShow: false,
      heading: '',
      subtitle: '',
      keepsFreeDelivery: false,
      prioritizeSidesFirst: false,
      suggestions: [],
    };
  }

  const standaloneTrigger = bukaItems.find((item) => !isBukaRiceComboProduct(item)) || bukaItems[0];
  return getBukaRiceUpsellSuggestions({
    triggerProduct: standaloneTrigger,
    cartItems,
    catalogProducts,
    limit,
    excludeInCart: true,
    now,
  });
}

export function shouldTriggerPostAddUpsell({
  addedProduct,
  nextCartItems = [],
  catalogProducts = [],
  pathname = '/',
  dismissedSession = false,
  now = new Date(),
} = {}) {
  if (!isBukaRiceProduct(addedProduct)) return false;
  if (dismissedSession) return false;
  const path = String(pathname || '');
  if (path.startsWith('/cart') || path.startsWith('/checkout')) return false;

  const evalResult = getBukaRiceUpsellSuggestions({
    triggerProduct: addedProduct,
    cartItems: nextCartItems,
    catalogProducts,
    limit: 6,
    excludeInCart: true,
    now,
  });
  return evalResult.suggestions.length > 0;
}
