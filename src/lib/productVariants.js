// Canonical storefront grouping & variant metadata (Redesign V2)
// Preserves sellable child SKU IDs, prices, stocks and active states while
// unifying variant selection, Grill Specials (ID 6), and Foods / Rice categories.

export const shouldIncludeMockProducts = (env = import.meta.env) => {
  if (env?.VITE_ENABLE_MOCK_PRODUCTS === 'true') return true;
  return Boolean(env?.DEV && env?.VITE_REDESIGN_MODE === 'true');
};

export const PARENT_PRODUCT_GROUPS = [
  {
    parent_id: 'parent-smokey-guinea-fowl',
    slug: 'smokey-guineafowl',
    name: 'Full Smokey Guineafowl',
    category_id: 'guineafowl',
    collection_tags: ['bestseller'],
    short_desc: 'Signature firewood-smoked guinea fowl — choose Whole, Chopped, or Travel Standard Dry.',
    variants: [
      {
        product_id: 7,
        variant_label: 'Whole',
        short_label: 'Whole',
        pattern: /^full smokey guineafowl$/i,
        sort_order: 1,
      },
      {
        product_id: 10,
        variant_label: 'Chopped',
        short_label: 'Chopped',
        pattern: /^full smokey guineafowl \(chopped\)$/i,
        sort_order: 2,
      },
      {
        product_id: 5,
        variant_label: 'Travel Standard Dry',
        short_label: 'Travel Dry',
        pattern: /^travel standard dry guineafowl$/i,
        sort_order: 3,
      },
    ],
  },
  {
    parent_id: 'parent-king-size-smokey-guinea-fowl',
    slug: 'king-guineafowl-gizzard',
    name: 'King Size Smokey Guineafowl + Gizzard',
    category_id: 'guineafowl',
    collection_tags: [],
    short_desc: 'Extra-large firewood-grilled guinea fowl paired with peppered gizzard.',
    variants: [
      {
        product_id: 24,
        variant_label: 'Standard King + Gizzard',
        short_label: 'Standard King',
        pattern: /^king size smokey guineafowl \+ gizzard$/i,
        sort_order: 1,
      },
      {
        product_id: 30,
        variant_label: 'King Size Extra + Gizzard',
        short_label: 'King Extra',
        pattern: /^king size extra \+ gizzard$/i,
        sort_order: 2,
      },
      {
        product_id: 28,
        variant_label: 'Extra Dry King + Gizzard',
        short_label: 'Extra Dry King',
        pattern: /^extra dry king size guineafowl \+ gizzard$/i,
        sort_order: 3,
      },
    ],
  },
  {
    parent_id: 'parent-smokey-chicken',
    slug: 'full-smokey-chicken',
    name: 'Full Smokey Chicken',
    category_id: 'chicken',
    collection_tags: [],
    short_desc: 'Whole firewood-grilled chicken — select Whole or Chopped.',
    variants: [
      {
        product_id: 9,
        variant_label: 'Whole',
        short_label: 'Whole',
        pattern: /^full smokey chicken$/i,
        sort_order: 1,
      },
      {
        product_id: 8,
        variant_label: 'Chopped',
        short_label: 'Chopped',
        pattern: /^full smokey chicken \(chopped\)$/i,
        sort_order: 2,
      },
    ],
  },
  {
    parent_id: 'parent-zobo-drink',
    slug: 'zobo-drink',
    name: 'Zobo Drink',
    category_id: 'drinks',
    collection_tags: [],
    short_desc: 'Naturally brewed spiced hibiscus refresher — Single Bottle, Pack of 6, or Pack of 10.',
    variants: [
      {
        product_id: 19,
        variant_label: 'Single Bottle',
        short_label: 'Single',
        pattern: /zobo drink \(single pcs\)/i,
        sort_order: 1,
      },
      {
        product_id: 33,
        variant_label: 'Pack of 6',
        short_label: '6-Pack',
        pattern: /zobo drink\(6bottle\)/i,
        sort_order: 2,
      },
      {
        product_id: 14,
        variant_label: 'Pack of 10',
        short_label: '10-Pack',
        pattern: /zobo drink \(pack of 10 bottle\)/i,
        sort_order: 3,
      },
    ],
  },
  {
    parent_id: 'parent-mock-smokey-jollof-rice',
    slug: 'mock-smokey-jollof-rice',
    name: 'Smokey Firewood Jollof Rice',
    category_id: 'foods',
    collection_tags: ['foods-preview'],
    is_mock: true,
    badge: 'Preview • Coming Soon',
    short_desc: 'Placeholder preview for upcoming Foods menu — smokey firewood jollof rice.',
    variants: [
      {
        product_id: 9001,
        variant_label: '1L Bowl',
        short_label: '1L Bowl',
        pattern: /mock smokey firewood jollof rice \(1l/i,
        sort_order: 1,
      },
      {
        product_id: 9002,
        variant_label: '2L Bowl',
        short_label: '2L Bowl',
        pattern: /mock smokey firewood jollof rice \(2l/i,
        sort_order: 2,
      },
    ],
  },
  {
    parent_id: 'parent-mock-native-rice',
    slug: 'mock-native-rice',
    name: 'Firewood Native Rice',
    category_id: 'foods',
    collection_tags: ['foods-preview'],
    is_mock: true,
    badge: 'Preview • Coming Soon',
    short_desc: 'Placeholder preview for upcoming Foods menu — palm oil & iru native rice.',
    variants: [
      {
        product_id: 9003,
        variant_label: '1L Bowl',
        short_label: '1L Bowl',
        pattern: /mock firewood native rice \(1l/i,
        sort_order: 1,
      },
      {
        product_id: 9004,
        variant_label: '2L Bowl',
        short_label: '2L Bowl',
        pattern: /mock firewood native rice \(2l/i,
        sort_order: 2,
      },
    ],
  },
  {
    parent_id: 'parent-mock-smokey-fried-rice',
    slug: 'mock-smokey-fried-rice',
    name: 'Smokey Fried Rice',
    category_id: 'foods',
    collection_tags: ['foods-preview'],
    is_mock: true,
    badge: 'Preview • Coming Soon',
    short_desc: 'Placeholder preview for upcoming Foods menu — aromatic herb fried rice.',
    variants: [
      {
        product_id: 9005,
        variant_label: '1L Bowl',
        short_label: '1L Bowl',
        pattern: /mock smokey fried rice \(1l/i,
        sort_order: 1,
      },
      {
        product_id: 9006,
        variant_label: '2L Bowl',
        short_label: '2L Bowl',
        pattern: /mock smokey fried rice \(2l/i,
        sort_order: 2,
      },
    ],
  },
];

function normalizeSpecialOverrides(raw) {
  const numId = Number(raw?.id);
  // Backend public.products.category_id is always the single source of truth (never override/slip category_id).
  const categoryId = raw?.category_id ?? null;
  const tags = Array.isArray(raw?.collection_tags) ? [...raw.collection_tags] : [];

  if (numId === 6 && !tags.includes('grill-specials')) {
    tags.push('grill-specials');
  }

  return { category_id: categoryId, collection_tags: tags };
}

export function resolveProductVariantMeta(product) {
  if (!product) return null;
  const numId = Number(product.id);
  const rawName = String(product.name || '').trim();
  const overrides = normalizeSpecialOverrides(product);

  const explicitGroup = product.parent_product_id
    ? PARENT_PRODUCT_GROUPS.find((g) => g.parent_id === product.parent_product_id)
    : null;

  if (product.parent_product_id && product.variant_label) {
    return {
      parent_id: product.parent_product_id,
      parent_name: explicitGroup?.name || product.parent_name || rawName,
      category_id: overrides.category_id,
      variant_label: product.variant_label,
      short_label: product.variant_label,
      sort_order: 99,
      short_desc: explicitGroup?.short_desc || product.short_desc || product.desc || '',
    };
  }

  for (const group of PARENT_PRODUCT_GROUPS) {
    if (group.is_mock && !shouldIncludeMockProducts() && !product.is_mock) continue;
    for (const v of group.variants) {
      if (v.product_id === numId || v.pattern.test(rawName)) {
        return {
          parent_id: group.parent_id,
          parent_name: group.name,
          category_id: overrides.category_id ?? group.category_id,
          variant_label: v.variant_label,
          short_label: v.short_label,
          sort_order: v.sort_order,
          short_desc: group.short_desc,
        };
      }
    }
  }

  return null;
}

export function formatVariantOrderItemName(parentName, variantLabel, fallbackName = '') {
  const safeParent = typeof parentName === 'string' ? parentName.trim() : '';
  const safeVariant = typeof variantLabel === 'string' ? variantLabel.trim() : '';
  const safeFallback = typeof fallbackName === 'string' ? fallbackName.trim() : '';

  if (safeParent && safeVariant) {
    return `${safeParent} - ${safeVariant}`;
  }
  return safeFallback || safeParent || '';
}

export function groupProductsForStorefront(rawProducts = [], options = {}) {
  const includeMock = options.includeMock ?? shouldIncludeMockProducts();
  const groupBuckets = new Map();
  const resolvedEntries = [];

  for (const raw of rawProducts) {
    if (raw?.is_mock && !includeMock) continue;
    const overrides = normalizeSpecialOverrides(raw);
    const meta = resolveProductVariantMeta(raw);

    if (!meta) {
      if (raw?.is_active !== false) {
        resolvedEntries.push({
          ...raw,
          default_sku_id: raw.id,
          category_id: overrides.category_id,
          category: overrides.category_id,
          collection_tags: overrides.collection_tags,
          desc: raw.short_desc || raw.description || '',
          variants: [],
        });
      }
      continue;
    }

    const variantRecord = {
      id: raw.id,
      variant_id: raw.id,
      sku: raw.sku || `SKU-${raw.id}`,
      name: formatVariantOrderItemName(meta.parent_name, meta.variant_label, raw.name),
      original_name: raw.name,
      parent_name: meta.parent_name,
      variant_label: meta.variant_label,
      short_label: meta.short_label,
      price: raw.price,
      compare_price: raw.compare_price,
      category_id: overrides.category_id,
      image: raw.image,
      badge: raw.badge,
      badge_config: raw.badge_config && typeof raw.badge_config === 'object' ? raw.badge_config : {},
      short_desc: raw.short_desc || meta.short_desc,
      desc: raw.short_desc || meta.short_desc || raw.description || '',
      stock: Number(raw.stock ?? 0),
      is_active: raw.is_active !== false,
      is_mock: Boolean(raw.is_mock),
      free_shipping: Boolean(raw.free_shipping),
      free_shipping_zone_mode: raw.free_shipping_zone_mode || 'all',
      free_shipping_areas: Array.isArray(raw.free_shipping_areas) ? raw.free_shipping_areas : [],
      free_shipping_zone_ids: Array.isArray(raw.free_shipping_zone_ids) ? raw.free_shipping_zone_ids : [],
      free_shipping_fee_overrides: Array.isArray(raw.free_shipping_fee_overrides) ? raw.free_shipping_fee_overrides : [],
      free_shipping_allow_mixed_cart: Boolean(raw.free_shipping_allow_mixed_cart),
      preorder_enabled: raw.preorder_enabled,
      preorder_open_at: raw.preorder_open_at,
      preorder_release_date: raw.preorder_release_date,
      preorder_close_at: raw.preorder_close_at,
      preorder_status: raw.preorder_status,
      preorder_scheduling_mode: raw.preorder_scheduling_mode,
      preorder_max_capacity: raw.preorder_max_capacity,
      preorder_reserved_qty: raw.preorder_reserved_qty,
      preorder_message: raw.preorder_message,
      same_day_cutoff: raw.same_day_cutoff,
      dispatch_surcharge_enabled: raw.dispatch_surcharge_enabled,
      dispatch_threshold_qty: raw.dispatch_threshold_qty,
      dispatch_threshold_unit: raw.dispatch_threshold_unit,
      dispatch_threshold_operator: raw.dispatch_threshold_operator,
      dispatch_fee_multiplier: raw.dispatch_fee_multiplier,
      dispatch_fixed_surcharge: raw.dispatch_fixed_surcharge,
      dispatch_aggregation_mode: raw.dispatch_aggregation_mode,
      dispatch_customer_message: raw.dispatch_customer_message,
      collection_tags: overrides.collection_tags,
      sort_order: meta.sort_order,
    };

    if (!groupBuckets.has(meta.parent_id)) {
      const cfg = PARENT_PRODUCT_GROUPS.find((g) => g.parent_id === meta.parent_id);
      groupBuckets.set(meta.parent_id, {
        groupConfig: {
          parent_id: meta.parent_id,
          name: meta.parent_name,
          collection_tags: cfg?.collection_tags || overrides.collection_tags,
          badge: cfg?.badge || raw.badge,
          is_mock: Boolean(cfg?.is_mock || raw.is_mock),
          short_desc: meta.short_desc || raw.short_desc || '',
        },
        variants: [],
      });
    }
    groupBuckets.get(meta.parent_id).variants.push(variantRecord);

    if (raw.is_active !== false) {
      resolvedEntries.push({
        type: 'variant_member',
        parent_id: meta.parent_id,
        raw,
        variantRecord,
      });
    }
  }

  // Sort each group's variants cleanly so every individual storefront card gets the full picker list
  const sortedVariantsByGroup = new Map();
  for (const [parentId, { variants }] of groupBuckets.entries()) {
    const activeSorted = [...variants]
      .filter((v) => v.is_active !== false)
      .sort((a, b) => a.sort_order - b.sort_order);
    sortedVariantsByGroup.set(parentId, activeSorted);
  }

  // Expand variant families into individual storefront product cards while keeping sibling variants for the detail picker
  return resolvedEntries.map((entry) => {
    if (entry.type !== 'variant_member') return entry;
    const { parent_id: parentId, raw, variantRecord } = entry;
    const groupMeta = groupBuckets.get(parentId)?.groupConfig;
    const siblingVariants = sortedVariantsByGroup.get(parentId) || [variantRecord];
    return {
      ...variantRecord,
      id: raw.id,
      default_sku_id: raw.id,
      parent_id: parentId,
      parent_name: groupMeta?.name || variantRecord.parent_name,
      is_parent_group: siblingVariants.length > 1,
      name: raw.name || variantRecord.original_name || variantRecord.name,
      category_id: variantRecord.category_id,
      category: variantRecord.category_id,
      collection_tags: variantRecord.collection_tags,
      variants: siblingVariants,
    };
  });
}

/**
 * Expands a raw feed card (grouped parent or standalone product) into individual storefront cards
 * so every variant renders separately on Home & Category pages while preserving sibling variants for selection.
 */
export function expandCatalogCardForStorefront(card, options = {}) {
  const includeMock = options.includeMock ?? shouldIncludeMockProducts();
  if (!card) return [];
  if (card.is_mock && !includeMock) return [];

  const rawVariants = Array.isArray(card.variants) ? card.variants : [];
  const activeVariants = rawVariants
    .filter((v) => v.is_active !== false)
    .map((v, idx) => ({
      ...v,
      parent_name: card.name,
      short_label: v.variant_label || v.short_label || v.name,
      original_name: v.original_name || v.name,
      name: formatVariantOrderItemName(card.name, v.variant_label, v.name),
      category_id: 'category_id' in v ? v.category_id : card.category_id,
      desc: v.short_desc || card.short_desc || card.description || '',
      stock: Number(v.stock ?? 0),
      sort_order: idx + 1,
    }));

  if (activeVariants.length > 1) {
    return activeVariants.map((v) => ({
      ...v,
      id: v.id,
      default_sku_id: v.id,
      card_id: `prod-${v.id}`,
      group_id: card.group_id || null,
      parent_id: card.group_id || card.card_id,
      parent_name: card.name,
      is_parent_group: true,
      name: v.original_name || v.name,
      category_id: v.category_id,
      category: v.category_id,
      short_desc: v.short_desc || card.short_desc || card.description || '',
      desc: v.short_desc || card.short_desc || card.description || '',
      description: v.description || card.description || card.short_desc || '',
      image: v.image || card.image,
      badge: v.badge || card.badge || (card.is_mock ? 'Preview • Coming Soon' : null),
      badge_config:
        (v.badge_config && typeof v.badge_config === 'object' && Object.keys(v.badge_config).length > 0
          ? v.badge_config
          : card.badge_config) || {},
      collection_tags: Array.isArray(v.collection_tags) ? v.collection_tags : (Array.isArray(card.collection_tags) ? card.collection_tags : []),
      is_mock: Boolean(card.is_mock || v.is_mock),
      price: Number(v.price ?? 0),
      min_price: Number(v.price ?? 0),
      max_price: Number(v.price ?? 0),
      stock: Number(v.stock ?? 0),
      variants: activeVariants,
    }));
  }

  const single = mapCatalogCardToUiProduct(card, options);
  return single ? [single] : [];
}

export function mapCatalogCardToUiProduct(card, options = {}) {
  const includeMock = options.includeMock ?? shouldIncludeMockProducts();
  if (!card) return null;
  if (card.is_mock && !includeMock) return null;

  const rawVariants = Array.isArray(card.variants) ? card.variants : [];
  const activeVariants = rawVariants.filter((v) => v.is_active !== false).map((v, idx) => ({
    ...v,
    parent_name: card.name,
    short_label: v.variant_label || v.short_label || v.name,
    name: formatVariantOrderItemName(card.name, v.variant_label, v.name),
    original_name: v.name,
    category_id: v.category_id || card.category_id,
    desc: v.short_desc || card.short_desc || card.description || '',
    stock: Number(v.stock ?? 0),
    sort_order: idx + 1,
  }));

  const primary = activeVariants[0] || card;
  const hasMultiple = activeVariants.length > 1;
  const totalStock = activeVariants.length
    ? activeVariants.reduce((sum, v) => sum + Math.max(0, Number(v.stock || 0)), 0)
    : Number(card.stock ?? 0);

  return {
    ...primary,
    id: hasMultiple ? (card.group_id || card.card_id) : (primary.id ?? card.card_id),
    default_sku_id: primary.id,
    card_id: card.card_id,
    group_id: card.group_id || null,
    parent_id: card.group_id || card.card_id,
    is_parent_group: hasMultiple,
    name: card.name,
    category_id: card.category_id,
    category: card.category_id,
    short_desc: card.short_desc || card.description || '',
    desc: card.short_desc || card.description || '',
    description: card.description || card.short_desc || '',
    image: card.image || primary.image,
    badge: card.badge || (card.is_mock ? 'Preview • Coming Soon' : primary.badge),
    badge_config:
      (primary.badge_config && typeof primary.badge_config === 'object' && Object.keys(primary.badge_config).length > 0
        ? primary.badge_config
        : card.badge_config) || {},
    collection_tags: Array.isArray(card.collection_tags) ? card.collection_tags : [],
    is_mock: Boolean(card.is_mock),
    price: Number(card.min_price ?? primary.price ?? 0),
    min_price: Number(card.min_price ?? primary.price ?? 0),
    max_price: Number(card.max_price ?? primary.price ?? 0),
    stock: totalStock,
    variants: activeVariants,
  };
}
