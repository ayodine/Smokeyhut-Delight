import { publicSupabase } from './supabase';
import {
  expandCatalogCardForStorefront,
  groupProductsForStorefront,
  mapCatalogCardToUiProduct,
} from './productVariants';
import { queryClient, queryKeys } from './queryClient';

// Bundled static product images mirrored in /public/product-images/ to eliminate Supabase Storage Egress
const BUNDLED_PRODUCT_IMAGES = new Set([
  '1776179169236-n5mzd2qbl3a.jpeg',
  '1793710190069-b3d7qocw5zk.png',
  '1793709912557-poyfvhvpg1a.png',
  '1793709577264-9yz6bfhfsbf.png',
  '1776179186814-74j0lul2jqq.jpeg',
  '1792674740893-y8h30rjsfb.jpeg',
  'HERO.png',
  '1783775498509-smgx4cr1gq8.jpeg',
  '1785772776809-fwjiszyldib.jpeg',
  '1783775472605-mafzo2vvcg.jpeg',
  '1789003617877-fsu59hbev4.jpeg',
  '1793703569570-uclhoxju81a.jpeg',
  '1793709791869-hwuawe7ywz9.png',
  '1776179480835-vp65c5qf5k8.jpeg',
  '1783706122484-t85ywa5lf9.jpeg',
  '1776179295381-ov70sr60tpk.jpeg',
  '1776179277782-m3d223y3j9e.jpeg',
  '1776179408096-oeblpqytno.jpeg',
  '1776179352839-qzfl1hxj0i.jpeg',
  '1776179222910-ycs79bt29dq.jpeg',
  '1776849201672-wtly7fumegc.jpeg',
  '1776179540812-duw4kpyaumj.jpeg',
  '1776179322086-c8l19fpxx8a.jpeg',
  '1776179447534-xqph6alu9d.jpeg',
  '1776179462811-j7zclyamixl.jpeg',
  '1776179512877-ns4jwu6jy8b.jpeg',
  '1776179239912-i0skelo3eg.jpeg',
  '1776179257366-cw5ki72ou6k.jpeg',
  '1787592873199-fjqwyu0koef.jpeg',
  '1789004058190-uy10sqthlzh.jpeg',
  '1793708837623-14gatrss0rpg.jpeg',
  '1787438667355-r18hgzn7ge.jpeg',
]);

export function resolveProductImageUrl(url) {
  if (!url || typeof url !== 'string') return url;
  const marker = '/storage/v1/object/public/product-images/';
  const idx = url.indexOf(marker);
  if (idx !== -1) {
    const filename = url.slice(idx + marker.length).split('?')[0];
    if (BUNDLED_PRODUCT_IMAGES.has(filename)) {
      return `/product-images/${filename}`;
    }
  }
  return url;
}

const PUBLIC_PRODUCT_COLUMNS = [
  'id', 'sku', 'name', 'description', 'short_desc', 'price', 'compare_price',
  'category_id', 'image', 'badge', 'badge_config', 'stock', 'rating', 'reviews', 'is_active',
  'free_shipping', 'free_shipping_zone_mode', 'free_shipping_areas', 'free_shipping_zone_ids', 'free_shipping_fee_overrides', 'free_shipping_allow_mixed_cart',
  'same_day_cutoff', 'preorder_enabled', 'preorder_open_at', 'preorder_release_date',
  'preorder_close_at', 'preorder_status', 'preorder_scheduling_mode',
  'preorder_max_capacity', 'preorder_reserved_qty', 'preorder_message',
  'homepage_promo_enabled', 'homepage_promo_headline', 'homepage_promo_description',
  'homepage_promo_cta_label', 'homepage_promo_start_at', 'homepage_promo_end_at',
  'homepage_promo_priority', 'dispatch_surcharge_enabled', 'dispatch_threshold_qty',
  'dispatch_threshold_unit', 'dispatch_threshold_operator', 'dispatch_fee_multiplier',
  'dispatch_fixed_surcharge', 'dispatch_aggregation_mode', 'dispatch_customer_message',
  'collection_tags', 'is_mock',
].join(', ');

export const CANONICAL_CATEGORIES = [
  { id: 'guineafowl', label: 'Guinea Fowl' },
  { id: 'foods', label: 'Rice' },
  { id: 'combo', label: 'Combos & Packs' },
  { id: 'chicken', label: 'Chicken' },
  { id: 'drinks', label: 'Drinks' },
  { id: 'sides', label: 'Sides & Extras' },
];

// Module-level cache — fetched once, shared across all pages + React Query
let cache = null;
let promise = null;

function mapCardImages(c) {
  const mapped = mapCatalogCardToUiProduct(c);
  if (!mapped) return null;
  return {
    ...mapped,
    image: resolveProductImageUrl(mapped.image),
    variants: (mapped.variants || []).map((v) => ({
      ...v,
      image: resolveProductImageUrl(v.image),
    })),
  };
}

function normalizeFeedResponse(feed) {
  const hasServerGroups = (feed.catalog_groups || []).some((c) => c && c.is_group);
  const rawMappedCards = (feed.catalog_groups || []).map(mapCardImages).filter(Boolean);
  const rawProducts = rawMappedCards.flatMap((p) => (
    Array.isArray(p.variants) && p.variants.length > 0 ? p.variants : [p]
  ));
  // Expand every variant into its own individual storefront card while keeping sibling variants for modal selection
  const products = hasServerGroups
    ? (feed.catalog_groups || [])
        .flatMap((c) => expandCatalogCardForStorefront(c))
        .map((c) => ({
          ...c,
          image: resolveProductImageUrl(c.image),
          variants: (c.variants || []).map((v) => ({
            ...v,
            image: resolveProductImageUrl(v.image),
          })),
        }))
    : groupProductsForStorefront(rawProducts);
  const categories = Array.isArray(feed.categories) && feed.categories.length > 0
    ? feed.categories
    : CANONICAL_CATEGORIES;

  const isUnderCategory = (itemCategoryId, rootId) => {
    const target = String(itemCategoryId || '').toLowerCase();
    if (!target) return false;
    if (target === rootId) return true;
    return categories.some(
      (c) => String(c.id || '').toLowerCase() === target && String(c.parent_id || '').toLowerCase() === rootId
    );
  };

  const normalizedFeed = {
    categories,
    banners: (feed.banners || []).map((b) => ({
      ...b,
      image_url: resolveProductImageUrl(b.image_url),
    })),
    promo_offers: feed.promo_offers || [],
    preorder_spotlights: (feed.preorder_spotlights || []).map((p) => ({
      ...p,
      image: resolveProductImageUrl(p.image),
    })),
    popular_items: products.slice(0, 8),
    foods_spotlight: products.filter((p) => isUnderCategory(p.category_id, 'foods')),
    combos_spotlight: products.filter((p) => isUnderCategory(p.category_id, 'combo')),
    grill_specials: products.filter((p) => (p.collection_tags || []).includes('grill-specials')),
  };

  return { products, rawProducts, categories, feed: normalizedFeed };
}

async function fetchStorefrontCatalog({ forceDirectRpc = false } = {}) {
  // Primary: compact single-RPC read model directly from Supabase so dashboard edits
  // reflect live immediately on mobile PWA without stale edge caching.
  const { data: rpcFeed, error: rpcErr } = await publicSupabase.rpc('get_storefront_home_feed');
  if (!rpcErr && rpcFeed && Array.isArray(rpcFeed.catalog_groups)) {
    const normalized = normalizeFeedResponse(rpcFeed);
    queryClient.setQueryData(queryKeys.storefrontFeed, normalized);
    return normalized;
  }

  // Secondary (production browser): Cloudflare Edge cached storefront feed endpoint
  if (!forceDirectRpc && typeof window !== 'undefined' && import.meta.env?.PROD) {
    try {
      const feedVersion = encodeURIComponent(
        typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '3'
      );
      const edgeRes = await fetch(`/api/storefront-feed?v=${feedVersion}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (edgeRes.ok) {
        const edgeFeed = await edgeRes.json();
        if (edgeFeed && Array.isArray(edgeFeed.catalog_groups)) {
          const normalized = normalizeFeedResponse(edgeFeed);
          queryClient.setQueryData(queryKeys.storefrontFeed, normalized);
          return normalized;
        }
      }
    } catch {
      // Fall through to direct table select fallback
    }
  }

  // Fallback for pre-migration environments (strict non-sensitive public columns only)
  const [pRes, cRes, bRes] = await Promise.all([
    publicSupabase
      .from('products')
      .select(PUBLIC_PRODUCT_COLUMNS)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    publicSupabase
      .from('categories')
      .select('id, label, parent_id, sort_order, is_active')
      .order('sort_order', { ascending: true }),
    publicSupabase
      .from('homepage_banners')
      .select('id, title, image_url, link_to, sort_order, is_active')
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
  ]);

  const rawProducts = (pRes.data || []).map((p) => ({
    ...p,
    image: resolveProductImageUrl(p.image),
  }));
  const products = groupProductsForStorefront(rawProducts);
  const categories = (cRes.data || []).filter((c) => c.is_active !== false);
  const banners = (bRes.data || [])
    .filter((b) => b && b.image_url)
    .map((b) => ({
      ...b,
      image_url: resolveProductImageUrl(b.image_url),
    }));
  const res = {
    products,
    rawProducts,
    categories: categories.length ? categories : CANONICAL_CATEGORIES,
    feed: {
      categories: categories.length ? categories : CANONICAL_CATEGORIES,
      banners,
      promo_offers: [],
      preorder_spotlights: [],
      popular_items: products.slice(0, 6),
      foods_spotlight: products.filter((p) => p.category_id === 'foods'),
      combos_spotlight: products.filter((p) => p.category_id === 'combo'),
      grill_specials: products.filter((p) => (p.collection_tags || []).includes('grill-specials')),
    },
  };
  queryClient.setQueryData(queryKeys.storefrontFeed, res);
  return res;
}

let liveSyncInitialized = false;
let liveSyncChannel = null;
let lastFocusRefreshAt = 0;

export async function refreshProductsLive() {
  cache = null;
  promise = null;
  try {
    const fresh = await fetchStorefrontCatalog({ forceDirectRpc: true });
    cache = fresh;
    queryClient.setQueryData(queryKeys.storefrontFeed, fresh);
    queryClient.invalidateQueries({ queryKey: ['storefront', 'homepage-banners'] });
    return fresh;
  } catch {
    return null;
  }
}

export function ensureLiveCatalogSync() {
  if (liveSyncInitialized || typeof window === 'undefined') return;
  liveSyncInitialized = true;

  try {
    liveSyncChannel = publicSupabase
      .channel('storefront_live_catalog_sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        refreshProductsLive();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, () => {
        refreshProductsLive();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'homepage_banners' }, () => {
        refreshProductsLive();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'promo_offers' }, () => {
        refreshProductsLive();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'catalog_groups' }, () => {
        refreshProductsLive();
      })
      .subscribe();
  } catch {
    // Ignore realtime subscription errors
  }

  const handleForegroundRefresh = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const now = Date.now();
    if (now - lastFocusRefreshAt < 5000) return;
    lastFocusRefreshAt = now;
    refreshProductsLive();
  };

  window.addEventListener('focus', handleForegroundRefresh);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleForegroundRefresh);
  }
}

export function prefetchProducts() {
  ensureLiveCatalogSync();
  if (cache || promise) return;
  promise = fetchStorefrontCatalog()
    .then((res) => {
      cache = res;
      promise = null;
      return cache;
    })
    .catch(() => {
      promise = null;
      return { products: [], rawProducts: [], categories: CANONICAL_CATEGORIES, feed: {} };
    });
}

export async function getProducts() {
  ensureLiveCatalogSync();
  if (cache) return cache;
  if (!promise) prefetchProducts();
  return promise;
}

export async function getStorefrontFeed() {
  return getProducts();
}

export function invalidateProducts() {
  cache = null;
  promise = null;
  queryClient.invalidateQueries({ queryKey: ['storefront'] });
  if (typeof window !== 'undefined' && liveSyncChannel) {
    refreshProductsLive();
  }
}
