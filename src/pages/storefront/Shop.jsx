import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Minus, Plus, Search, Utensils, X } from 'lucide-react';
import ProductDetailSheet from '../../components/ProductDetailSheet';
import SameDayCutoffModal from '../../components/SameDayCutoffModal';
import CutoffClosedSheet from '../../components/CutoffClosedSheet';
import HeadingAdBanner from '../../components/HeadingAdBanner';
import InlineProductAdCard from '../../components/InlineProductAdCard';
import { getEligibleBannersForPlacement, interleaveInlineBanners } from '../../lib/adBannerEngine';
import { usePopupBanners } from '../../hooks/usePopupBanners';
import { CANONICAL_CATEGORIES, getStorefrontFeed } from '../../lib/productsCache';
import { queryKeys } from '../../lib/queryClient';
import { getPreorderState } from '../../lib/preorderUtils';
import { getCutoffState } from '../../lib/deliveryCutoff';
import { getDiscountPercent, ProductImageBadges } from '../../lib/productBadges';
import { formatVariantOrderItemName } from '../../lib/productVariants';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { useSEO } from '../../hooks/useSEO';
import { trackViewContent } from '../../lib/analytics';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

const TAG_LABEL_OVERRIDES = {
  'grill-specials': 'Grill Specials',
  bestseller: 'Bestsellers',
  'foods-preview': 'Rice Bowls',
};

function formatTagLabel(tag) {
  const key = String(tag || '').trim().toLowerCase();
  if (TAG_LABEL_OVERRIDES[key]) return TAG_LABEL_OVERRIDES[key];
  return key
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getUnitSuffix(product) {
  const unit = String(product?.unit || '').trim();
  if (unit) return unit;
  const cat = String(product?.category_id || '').toLowerCase();
  if (cat === 'combo') return 'Pack';
  if (cat === 'foods' || cat === 'rice') return 'Bowl';
  return 'Pcs';
}

export function resolveCategorySelection(rawCatParam, rawSubParam, catsList) {
  const rawCat = String(rawCatParam || 'all').trim();
  const normalizedLower = rawCat.toLowerCase();
  const hasExplicitRice = catsList.some((c) => String(c.id || '').toLowerCase() === 'rice');
  const effectiveCatId = normalizedLower === 'rice' && !hasExplicitRice ? 'foods' : rawCat || 'all';
  const cleanSub = String(rawSubParam || '').replace(/^subcat:/i, '').trim();

  if (effectiveCatId === 'all' || effectiveCatId === 'grill-specials') {
    return {
      categoryId: effectiveCatId,
      subFilter: cleanSub ? `subcat:${cleanSub}` : 'all',
    };
  }

  const matchedCat = catsList.find(
    (c) => String(c.id || '').toLowerCase() === effectiveCatId.toLowerCase()
  );

  if (matchedCat?.parent_id) {
    let root = matchedCat;
    const seen = new Set([String(matchedCat.id).toLowerCase()]);
    while (root?.parent_id && !seen.has(String(root.parent_id).toLowerCase())) {
      seen.add(String(root.parent_id).toLowerCase());
      const parent = catsList.find(
        (c) => String(c.id || '').toLowerCase() === String(root.parent_id).toLowerCase()
      );
      if (!parent) break;
      root = parent;
    }
    return {
      categoryId: root.id,
      subFilter: `subcat:${matchedCat.id}`,
    };
  }

  return {
    categoryId: matchedCat?.id || effectiveCatId,
    subFilter: cleanSub ? `subcat:${cleanSub}` : 'all',
  };
}

export function groupTopLevelCategories(rawCats) {
  const cleanCats = rawCats.filter((c) => c.id !== 'all' && c.id !== 'grill-specials');
  const byId = new Map(cleanCats.map((c) => [c.id, c]));
  const roots = cleanCats.filter((c) => !c.parent_id || !byId.has(c.parent_id));

  return [
    { id: 'all', label: 'All Items', children: [] },
    ...roots.map((root) => ({
      ...root,
      label: root.label || root.id,
      children: cleanCats
        .filter((child) => child.parent_id === root.id)
        .map((child) => ({
          ...child,
          label: child.label || child.id,
        })),
    })),
  ];
}

function getCartQtyForProduct(product, activeItem, cartItems = []) {
  if (!Array.isArray(cartItems) || cartItems.length === 0) return 0;
  if (Array.isArray(product?.variants) && product.variants.length > 1) {
    const variantIds = new Set(product.variants.map((v) => String(v.id)));
    return cartItems.reduce(
      (sum, ci) => (variantIds.has(String(ci.id)) ? sum + Math.max(1, Number(ci.qty || 1)) : sum),
      0
    );
  }
  const match = cartItems.find((ci) => String(ci.id) === String(activeItem?.id));
  return match ? Math.max(1, Number(match.qty || 1)) : 0;
}

function triggerHaptic() {
  try {
    navigator.vibrate?.(10);
  } catch {
    // Ignore vibration errors
  }
}

function CategoryGridCard({ product, onOpenDetail, onQuickAdd, cartQty = 0, onUpdateQty }) {
  const [imgErr, setImgErr] = useState(false);
  const hasVariants = Array.isArray(product?.variants) && product.variants.length > 1;

  const activeVariant = useMemo(() => {
    if (Array.isArray(product?.variants) && product.variants.length > 0) {
      const targetId = product?.default_sku_id ?? product?.id;
      const exact = targetId != null
        ? product.variants.find((v) => String(v.id) === String(targetId))
        : null;
      return exact || product.variants.find((v) => v.is_active !== false) || product.variants[0];
    }
    return product;
  }, [product]);

  const activeItem = activeVariant || product;
  const preorder = getPreorderState(activeItem);
  const cutoffState = getCutoffState(activeItem);
  const isPastCutoff = Boolean(cutoffState.isPastCutoff);
  const stock = Number(activeItem?.stock ?? product?.stock ?? 0);
  const isPreorderClosed = ['closed', 'completed', 'capacity_reached'].includes(preorder.windowState);
  const isOutOfStock =
    (preorder.isPreorderEnabled && isPreorderClosed)
    || (!preorder.isPreorderEnabled && stock <= 0)
    || activeItem?.is_active === false;

  const displayPrice = activeItem?.price ?? product?.price ?? 0;
  const suffix = getUnitSuffix(product);

  const handleAction = (e) => {
    e.stopPropagation();
    if (hasVariants || isOutOfStock) {
      onOpenDetail(product);
      return;
    }
    onQuickAdd(product, activeItem);
  };

  return (
    <article className="fig57-card flex flex-col gap-[8px]">
      <div
        className="relative h-[126px] rounded-[10px] overflow-hidden bg-[#f5f5f4] cursor-pointer"
        role="button"
        tabIndex={0}
        aria-label={`View options for ${product.name}`}
        onClick={() => onOpenDetail(product)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenDetail(product);
          }
        }}
      >
        {product.image && !imgErr ? (
          <img
            src={product.image}
            alt={product.name}
            decoding="async"
            className={`w-full h-full object-cover block transition-opacity ${
              isOutOfStock ? 'opacity-60 grayscale-[35%]' : ''
            }`}
            onError={() => setImgErr(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Utensils size={24} color="#A8A29E" aria-hidden="true" />
          </div>
        )}

        {isOutOfStock ? (
          <span className="absolute top-2 left-2 z-[4] px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-semibold">
            Sold out
          </span>
        ) : (
          <ProductImageBadges product={product} activeItem={activeItem} />
        )}

        {!hasVariants && !isOutOfStock && cartQty > 0 ? (
          <div
            className="absolute right-[7px] bottom-[7px] h-[30px] rounded-full bg-[var(--ds-red-600)] text-white shadow-[0_4px_12px_rgba(195,28,26,0.28)] px-1 inline-flex items-center gap-0.5 z-[4]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic();
                onUpdateQty?.(activeItem.id, cartQty - 1);
              }}
              aria-label={`Decrease quantity for ${product.name}`}
              className="w-[22px] h-[22px] rounded-full border-0 bg-transparent text-white inline-flex items-center justify-center cursor-pointer p-0"
            >
              <Minus size={12} strokeWidth={2.4} />
            </button>
            <span className="min-w-[14px] text-center text-[11px] font-bold tabular-nums leading-none">
              {cartQty}
            </span>
            <button
              type="button"
              onClick={handleAction}
              aria-label={`Increase quantity for ${product.name}`}
              className="w-[22px] h-[22px] rounded-full border-0 bg-transparent text-white inline-flex items-center justify-center cursor-pointer p-0"
            >
              <Plus size={12} strokeWidth={2.4} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="absolute right-[7px] bottom-[7px] w-[30px] h-[30px] rounded-full border-0 bg-white shadow-[0_4px_12px_rgba(28,25,23,0.14)] inline-flex items-center justify-center cursor-pointer z-[4]"
            onClick={handleAction}
            aria-label={hasVariants ? `Choose options for ${product.name}` : `Add ${product.name} to cart`}
          >
            <img src="/figma-home/cat-add.svg" width="14" height="14" alt="" aria-hidden="true" />
            {cartQty > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[var(--ds-red-600)] text-white text-[10px] font-bold inline-flex items-center justify-center leading-none border border-white">
                {cartQty}
              </span>
            )}
          </button>
        )}
      </div>

      <div className="flex flex-col gap-[4px] cursor-pointer" onClick={() => onOpenDetail(product)}>
        <h3 className="font-[family-name:var(--font-body)] font-medium text-[13px] leading-[1.25] tracking-[-0.02em] text-[#57534e] m-0 line-clamp-2">
          {product.name}
        </h3>
        <p className="font-[family-name:var(--font-body)] font-semibold text-[14px] tracking-[-0.03em] text-[#1c1917] m-0">
          {fmt(displayPrice)} <span className="font-medium text-[#57534e]">/ {suffix}</span>
        </p>
      </div>
    </article>
  );
}

export default function Shop({ isMenuRoute = false, initialCatMenuOpen = false }) {
  useSEO({
    title: isMenuRoute ? 'Digital Menu – Smokeyhut Delight' : 'Order Online – Guineafowl, Rice & Combos',
    description: 'Browse our complete menu — firewood-grilled guineafowl, rice dishes, combos, drinks & sides. Same-day Lagos delivery or Yaba pickup.',
    path: isMenuRoute ? '/menu' : '/shop',
  });

  const navigate = useNavigate();
  const { items: cartItems, total: cartTotal, itemCount, addItem, updateQty } = useCart();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.storefrontFeed,
    queryFn: getStorefrontFeed,
  });

  const products = data?.products || [];
  const rawCats = useMemo(() => {
    const serverCats = data?.categories || [];
    return serverCats.length > 0 ? serverCats : CANONICAL_CATEGORIES;
  }, [data?.categories]);

  const initialCat = searchParams.get('category') || 'all';
  const initialSub = searchParams.get('sub') || '';
  const initialQuery = searchParams.get('q') || '';
  const initialSelection = resolveCategorySelection(initialCat, initialSub, rawCats);

  const [activeFilter, setActiveFilter] = useState(initialSelection.categoryId);
  const [activeSubFilter, setActiveSubFilter] = useState(initialSelection.subFilter);
  const [search, setSearch] = useState(initialQuery);
  const [debouncedSearch, setDebouncedSearch] = useState(initialQuery);
  const [searchOpen, setSearchOpen] = useState(Boolean(initialQuery));
  const [catMenuOpen, setCatMenuOpen] = useState(initialCatMenuOpen);
  const [pendingCatFilter, setPendingCatFilter] = useState(initialSelection.categoryId);
  const [pendingSubFilter, setPendingSubFilter] = useState(
    initialSelection.subFilter.startsWith('subcat:') ? initialSelection.subFilter : 'all'
  );
  const [detailProduct, setDetailProduct] = useState(null);
  const [cutoffProduct, setCutoffProduct] = useState(null);
  const [checkoutClosedSheetOpen, setCheckoutClosedSheetOpen] = useState(false);
  const searchInputRef = useRef(null);
  const lastSyncedUrlRef = useRef(null);
  const lastResolvedSigRef = useRef(null);

  const topLevelCategories = useMemo(
    () => groupTopLevelCategories(rawCats),
    [rawCats]
  );

  const getCategoryScopeIds = useMemo(() => {
    return (rootId) => {
      const normalizedRoot = String(rootId || '').toLowerCase();
      if (!normalizedRoot) return new Set();
      const scope = new Set([normalizedRoot]);
      let added = true;
      while (added) {
        added = false;
        for (const cat of rawCats) {
          const id = String(cat.id || '').toLowerCase();
          const pid = String(cat.parent_id || '').toLowerCase();
          if (pid && scope.has(pid) && !scope.has(id)) {
            scope.add(id);
            added = true;
          }
        }
      }
      return scope;
    };
  }, [rawCats]);

  useEffect(() => {
    const paramCat = searchParams.get('category') || 'all';
    const paramSub = searchParams.get('sub') || '';
    const paramQ = searchParams.get('q') || '';
    const urlKey = `${paramCat}|${paramSub}`;
    const resolved = resolveCategorySelection(paramCat, paramSub, rawCats);
    const sig = `${urlKey}|${resolved.categoryId}|${resolved.subFilter}`;

    if (lastSyncedUrlRef.current === urlKey && lastResolvedSigRef.current === sig) {
      return;
    }

    lastSyncedUrlRef.current = urlKey;
    lastResolvedSigRef.current = sig;
    setActiveFilter(resolved.categoryId);
    setActiveSubFilter(resolved.subFilter);

    if (paramQ) {
      setSearch(paramQ);
      setDebouncedSearch(paramQ);
      setSearchOpen(true);
    }
  }, [searchParams, rawCats]);

  useEffect(() => {
    const subCatId = activeSubFilter.startsWith('subcat:') ? activeSubFilter.slice(7) : '';
    const effectiveCategory = subCatId || (activeFilter !== 'all' ? activeFilter : 'Shop Catalog');
    const matchedCat = rawCats.find((c) => String(c.id || '').toLowerCase() === String(effectiveCategory).toLowerCase());
    const effectiveName = matchedCat?.label || (isMenuRoute ? 'Digital Menu' : 'Shop Catalog');
    trackViewContent({ category: effectiveCategory, name: effectiveName });
  }, [isMenuRoute, activeFilter, activeSubFilter, rawCats]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 180);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  const handleFilterChange = (catId, subFilter = 'all') => {
    const cleanSub = subFilter.startsWith('subcat:') ? subFilter.slice(7) : '';
    const next = new URLSearchParams(searchParams);
    if (catId === 'all') {
      next.delete('category');
    } else {
      next.set('category', catId);
    }
    if (cleanSub && catId !== 'all') {
      next.set('sub', cleanSub);
    } else {
      next.delete('sub');
    }

    const effectiveSub = cleanSub && catId !== 'all' ? `subcat:${cleanSub}` : 'all';
    const nextCat = next.get('category') || 'all';
    const nextSub = next.get('sub') || '';
    const resolved = resolveCategorySelection(nextCat, nextSub, rawCats);
    lastSyncedUrlRef.current = `${nextCat}|${nextSub}`;
    lastResolvedSigRef.current = `${nextCat}|${nextSub}|${resolved.categoryId}|${resolved.subFilter}`;

    setActiveFilter(catId);
    setActiveSubFilter(effectiveSub);
    setCatMenuOpen(false);
    setSearchParams(next, { replace: true });
  };

  const handleSubFilterSelect = (subId) => {
    setActiveSubFilter(subId);
    const hasSubParam = Boolean(searchParams.get('sub'));
    const catParam = searchParams.get('category') || 'all';
    const isCatChild = rawCats.some(
      (c) => String(c.id || '').toLowerCase() === catParam.toLowerCase() && Boolean(c.parent_id)
    );

    if (subId.startsWith('subcat:')) {
      const targetSub = subId.slice(7);
      const next = new URLSearchParams(searchParams);
      if (activeFilter !== 'all') {
        next.set('category', activeFilter);
      }
      next.set('sub', targetSub);
      const nextCat = next.get('category') || 'all';
      const resolved = resolveCategorySelection(nextCat, targetSub, rawCats);
      lastSyncedUrlRef.current = `${nextCat}|${targetSub}`;
      lastResolvedSigRef.current = `${nextCat}|${targetSub}|${resolved.categoryId}|${resolved.subFilter}`;
      setSearchParams(next, { replace: true });
    } else if (hasSubParam || isCatChild) {
      const next = new URLSearchParams(searchParams);
      if (activeFilter !== 'all') {
        next.set('category', activeFilter);
      }
      next.delete('sub');
      const nextCat = next.get('category') || 'all';
      const resolved = resolveCategorySelection(nextCat, '', rawCats);
      lastSyncedUrlRef.current = `${nextCat}|`;
      lastResolvedSigRef.current = `${nextCat}||${resolved.categoryId}|${resolved.subFilter}`;
      setSearchParams(next, { replace: true });
    }
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const commitAdd = (product, activeItem) => {
    const preorder = getPreorderState(activeItem);
    const displayName = activeItem.variant_label
      ? formatVariantOrderItemName(
          product.parent_name || product.name,
          activeItem.variant_label,
          activeItem.original_name || activeItem.name || product.name
        )
      : activeItem.original_name || activeItem.name || product.name;
    triggerHaptic();
    addItem({
      ...activeItem,
      id: activeItem.id,
      parent_id: product.parent_id || product.id,
      name: displayName,
      price: activeItem.price,
      image: activeItem.image || product.image,
      category: product.category_id,
      category_id: activeItem.category_id ?? product.category_id,
      same_day_cutoff: activeItem.same_day_cutoff ?? product.same_day_cutoff ?? null,
      unit: product.unit || getUnitSuffix(product),
      is_preorder: preorder.isPreorderActive,
      preorder_release_date: preorder.releaseDate || null,
      preorder_note: preorder.customerMessage || null,
    });
    const cutoff = getCutoffState(activeItem);
    if (cutoff.hasCutoff && cutoff.isPastCutoff) {
      showToast(
        'Added for Next-Day Delivery',
        `${displayName} added — ships next day (cutoff ${cutoff.cutoffLabel}).`,
        'info'
      );
    } else if (cutoff.hasCutoff) {
      showToast(
        'Added to Bag',
        `${displayName} added (cutoff ${cutoff.cutoffLabel}).`,
        'success'
      );
    } else {
      showToast('Added to Bag', `${displayName} added to your cart.`, 'success');
    }
  };

  const handleQuickAdd = (product, activeItem) => {
    commitAdd(product, activeItem);
  };

  const mainFilteredProducts = useMemo(() => {
    const scope = activeFilter !== 'all' && activeFilter !== 'grill-specials'
      ? getCategoryScopeIds(activeFilter)
      : null;

    return products.filter((p) => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'grill-specials') {
        return (p.collection_tags || []).includes('grill-specials');
      }
      return scope ? scope.has(String(p.category_id || '').toLowerCase()) : false;
    });
  }, [products, activeFilter, getCategoryScopeIds]);

  const subCategories = useMemo(() => {
    const list = [{ id: 'all', label: 'All' }];
    const seenIds = new Set(['all']);

    // Include child subcategories under the currently selected category (e.g. Rice -> Buka Rice)
    if (activeFilter !== 'all' && activeFilter !== 'grill-specials') {
      rawCats
        .filter((c) => String(c.parent_id || '').toLowerCase() === String(activeFilter).toLowerCase())
        .forEach((child) => {
          const id = `subcat:${child.id}`;
          if (!seenIds.has(id)) {
            seenIds.add(id);
            list.push({ id, label: child.label });
          }
        });
    }

    mainFilteredProducts.forEach((p) => {
      (p.collection_tags || []).forEach((tag) => {
        const id = `tag:${tag}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          list.push({ id, label: formatTagLabel(tag) });
        }
      });
    });

    const hasDeals = mainFilteredProducts.some(
      (p) =>
        getDiscountPercent(p) > 0
        || (Array.isArray(p.variants) && p.variants.some((v) => getDiscountPercent(v) > 0))
    );
    if (hasDeals) {
      list.push({ id: 'deals', label: 'Discount Deals' });
    }

    const hasPreorder = mainFilteredProducts.some(
      (p) =>
        Boolean(p.preorder_enabled)
        || (Array.isArray(p.variants) && p.variants.some((v) => Boolean(v.preorder_enabled)))
    );
    if (hasPreorder) {
      list.push({ id: 'preorder', label: 'Pre-Order' });
    }

    return list;
  }, [mainFilteredProducts, activeFilter, rawCats]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return mainFilteredProducts.filter((p) => {
      let matchSub = true;
      if (activeSubFilter.startsWith('subcat:')) {
        const subId = activeSubFilter.slice(7);
        const subScope = getCategoryScopeIds(subId);
        matchSub = subScope.has(String(p.category_id || '').toLowerCase());
      } else if (activeSubFilter.startsWith('tag:')) {
        const tag = activeSubFilter.slice(4);
        matchSub = (p.collection_tags || []).includes(tag);
      } else if (activeSubFilter === 'deals') {
        matchSub =
          getDiscountPercent(p) > 0
          || (Array.isArray(p.variants) && p.variants.some((v) => getDiscountPercent(v) > 0));
      } else if (activeSubFilter === 'preorder') {
        matchSub =
          Boolean(p.preorder_enabled)
          || (Array.isArray(p.variants) && p.variants.some((v) => Boolean(v.preorder_enabled)));
      }

      const matchVariant = Array.isArray(p.variants) && p.variants.some(
        (v) =>
          String(v.variant_label || '').toLowerCase().includes(q)
          || String(v.original_name || '').toLowerCase().includes(q)
          || String(v.name || '').toLowerCase().includes(q)
      );
      const matchSearch = !q
        || String(p.name || '').toLowerCase().includes(q)
        || String(p.short_desc || '').toLowerCase().includes(q)
        || matchVariant;
      return matchSub && matchSearch;
    });
  }, [mainFilteredProducts, debouncedSearch, activeSubFilter, getCategoryScopeIds]);

  const activeLabel = topLevelCategories.find((c) => c.id === activeFilter)?.label || 'All Items';
  const popupBanners = usePopupBanners();
  const inlineProductAds = useMemo(
    () =>
      getEligibleBannersForPlacement(popupBanners, {
        placement: 'inline_product',
        pathname: isMenuRoute ? '/menu' : '/shop',
        isDesktop: false,
      }),
    [popupBanners, isMenuRoute]
  );
  const gridEntries = useMemo(
    () => interleaveInlineBanners(filtered, inlineProductAds, 3),
    [filtered, inlineProductAds]
  );

  return (
    <div
      className={`fig57-category-page smh-sticky-parent bg-white min-h-dvh mx-[20px] pt-0 ${
        cartItems.length > 0
          ? 'pb-[calc(168px+env(safe-area-inset-bottom))]'
          : 'pb-[calc(104px+env(safe-area-inset-bottom))]'
      } px-0 flex flex-col gap-[24px] font-[family-name:var(--font-body)]`}
    >
      {/* Sticky Top Chrome: Back Button + Category Heading + Search + Horizontal Filter Pills */}
      <div className="smh-sticky-header">
        <div className="smh-sticky-header-inner flex flex-col gap-[12px]">
          <header className="flex flex-col gap-[12px]">
            <button
              type="button"
              onClick={handleBack}
              className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer"
              aria-label="Go back"
            >
              <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
            </button>

            <div className="relative flex items-center justify-between w-full">
              <button
                type="button"
                onClick={() => {
                  setPendingCatFilter(activeFilter);
                  setPendingSubFilter(activeSubFilter.startsWith('subcat:') ? activeSubFilter : 'all');
                  setCatMenuOpen(true);
                }}
                className="inline-flex items-center gap-[2px] border-0 bg-transparent p-0 cursor-pointer text-left"
                aria-expanded={catMenuOpen}
                aria-haspopup="dialog"
              >
                <h1 className="font-[family-name:var(--font-heading)] font-bold text-[20px] leading-[34px] tracking-[-0.05em] text-black m-0">
                  {activeLabel}
                </h1>
                <img
                  src="/figma-home/cat-circle-chevron.svg"
                  width="32"
                  height="32"
                  alt=""
                  aria-hidden="true"
                  className={`transition-transform duration-150 ${catMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen((prev) => !prev)}
                className="w-[42px] h-[42px] rounded-full bg-[#f5f5f4] p-[12.31px] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
                aria-label={searchOpen ? 'Close search' : 'Search menu items'}
                aria-expanded={searchOpen}
              >
                <img src="/figma-home/cat-search.svg" width="17.38" height="17.38" alt="" aria-hidden="true" />
              </button>
            </div>

            {searchOpen && (
              <div className="h-[48px] rounded-full bg-[#f5f5f4] px-4 flex items-center gap-2 border-[1.5px] border-transparent focus-within:border-[var(--ds-red-600)] transition-colors">
                <label htmlFor="shop-search" className="sr-only">
                  Search menu items
                </label>
                <Search size={18} color="#57534E" strokeWidth={1.9} aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  id="shop-search"
                  type="search"
                  placeholder="Search guineafowl, rice, combos, drinks…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  enterKeyHint="search"
                  className="flex-1 min-w-0 border-0 bg-transparent font-[family-name:var(--font-body)] text-[15px] text-[#1c1917] placeholder:text-[#a8a29e] !outline-none focus:!outline-none focus:!shadow-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="w-6 h-6 rounded-full bg-[#e7e5e4] text-[#44403c] border-0 inline-flex items-center justify-center cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            )}
          </header>

          {/* Horizontal Sub-Category Filter Pills (Figma 57:8477) */}
          <section className="p-0 m-0" aria-label="Sub-category filters">
            <div className="flex items-center gap-[3px] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden -mr-[20px] pr-[20px]">
              {subCategories.map((sub) => {
                const active = activeSubFilter === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => handleSubFilterSelect(sub.id)}
                    className={`rounded-full py-[16.5px] px-[22.5px] font-[family-name:var(--font-body)] text-[14px] font-medium leading-none tracking-[-0.06em] whitespace-nowrap border-0 cursor-pointer shrink-0 transition-colors ${
                      active
                        ? 'bg-[var(--ds-red-600)] text-white'
                        : 'bg-[#e8e8e8] text-[#505050]'
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {catMenuOpen && (
            <div
              className="fixed inset-0 z-[340] bg-black/50 flex items-end justify-center"
              onClick={() => setCatMenuOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Filter categories"
                className="smh-tab-panel w-full max-w-[440px] bg-white rounded-t-[24px] px-[20px] pt-[18px] pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.18)] flex flex-col gap-[16px]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-[family-name:var(--font-heading)] font-bold text-[20px] leading-[1.2] tracking-[-0.03em] text-[#1c1917] m-0">
                    Filter categories
                  </h2>
                  <button
                    type="button"
                    onClick={() => setCatMenuOpen(false)}
                    aria-label="Close category filter"
                    className="w-[30px] h-[30px] rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center cursor-pointer text-[#313131]"
                  >
                    <X size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>

                <div className="flex flex-col max-h-[56dvh] overflow-y-auto">
                  {topLevelCategories.map((c, idx) => {
                    const isLast = idx === topLevelCategories.length - 1;
                    const isParentSelected = c.id === pendingCatFilter;
                    const hasChildren = c.children.length > 0;
                    const isAllChildrenSelected =
                      isParentSelected && (!hasChildren || pendingSubFilter === 'all');

                    return (
                      <div
                        key={c.id}
                        className={isLast ? '' : 'border-b border-[#e7e5e4]'}
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={isParentSelected}
                          onClick={() => {
                            setPendingCatFilter(c.id);
                            setPendingSubFilter('all');
                          }}
                          className={`w-full bg-transparent border-0 px-0 flex items-center justify-between text-left cursor-pointer ${
                            hasChildren ? 'pt-[14px] pb-[10px]' : 'py-[14px]'
                          }`}
                        >
                          <span className="font-[family-name:var(--font-body)] font-medium text-[17px] leading-[1.3] tracking-[-0.02em] text-[#313131]">
                            {c.label}
                          </span>
                          <span
                            className={`w-[18px] h-[18px] rounded-[5px] border-[1.2px] inline-flex items-center justify-center shrink-0 transition-colors ${
                              isParentSelected
                                ? 'border-[#c31c1a] bg-[#c31c1a] text-white'
                                : 'border-[#78716c] bg-white'
                            }`}
                            aria-hidden="true"
                          >
                            {isParentSelected && <Check size={12} strokeWidth={2.5} />}
                          </span>
                        </button>

                        {hasChildren && (
                          <div
                            className="pb-[14px] pl-[12px] flex flex-wrap gap-[6px]"
                            role="group"
                            aria-label={`${c.label} subcategories`}
                          >
                            <button
                              type="button"
                              aria-pressed={isAllChildrenSelected}
                              onClick={() => {
                                setPendingCatFilter(c.id);
                                setPendingSubFilter('all');
                              }}
                              className={`h-[30px] px-[12px] rounded-full border-0 font-[family-name:var(--font-body)] text-[13px] font-medium leading-none cursor-pointer transition-colors ${
                                isAllChildrenSelected
                                  ? 'bg-[#c31c1a] text-white'
                                  : 'bg-[#f5f5f4] text-[#57534e]'
                              }`}
                            >
                              All {c.label}
                            </button>
                            {c.children.map((child) => {
                              const subKey = `subcat:${child.id}`;
                              const isChildSelected = isParentSelected && pendingSubFilter === subKey;
                              return (
                                <button
                                  key={child.id}
                                  type="button"
                                  aria-pressed={isChildSelected}
                                  onClick={() => {
                                    setPendingCatFilter(c.id);
                                    setPendingSubFilter(subKey);
                                  }}
                                  className={`h-[30px] px-[12px] rounded-full border-0 font-[family-name:var(--font-body)] text-[13px] font-medium leading-none cursor-pointer transition-colors ${
                                    isChildSelected
                                      ? 'bg-[#c31c1a] text-white'
                                      : 'bg-[#f5f5f4] text-[#57534e]'
                                  }`}
                                >
                                  {child.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-[8px] h-[48px] pt-1">
                  <button
                    type="button"
                    onClick={() => handleFilterChange('all', 'all')}
                    className="w-[124px] h-[48px] rounded-[8px] border-[0.85px] border-[#c31c1a] bg-white text-[#313131] font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.03em] cursor-pointer shrink-0"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFilterChange(pendingCatFilter, pendingSubFilter)}
                    className="flex-1 h-[48px] rounded-[8px] bg-[#c31c1a] text-white border-0 font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.03em] cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </div>
      )}

      {/* Heading Ad Banners (from Smokey Ops Dashboard Ad Manager) */}
      <HeadingAdBanner isDesktop={false} pathnameOverride={isMenuRoute ? '/menu' : '/shop'} />

      {/* 3-Column Product Grid */}
      <section className="p-0 m-0" aria-label={`${activeLabel} products`}>
        {isLoading ? (
          <div className="grid grid-cols-3 gap-x-[10px] gap-y-[18px]">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-[8px]">
                <div className="h-[126px] rounded-[10px] bg-[#f5f5f4] animate-pulse" />
                <div className="flex flex-col gap-[6px]">
                  <div className="h-3.5 w-4/5 rounded bg-[#f5f5f4] animate-pulse" />
                  <div className="h-3.5 w-1/2 rounded bg-[#f5f5f4] animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length > 0 ? (
          <div className="grid grid-cols-3 gap-x-[10px] gap-y-[18px]">
            {gridEntries.map((entry) => {
              if (entry.type === 'banner') {
                return (
                  <InlineProductAdCard
                    key={`ad-${entry.banner.id}`}
                    banner={entry.banner}
                    isDesktop={false}
                    gridSpanClass="col-span-3"
                  />
                );
              }
              const p = entry.product;
              const variants = Array.isArray(p?.variants) ? p.variants : [];
              const targetId = p?.default_sku_id ?? p?.id;
              const activeItem =
                variants.find((v) => String(v.id) === String(targetId)) ||
                variants.find((v) => v.is_active !== false) ||
                variants[0] ||
                p;
              return (
                <CategoryGridCard
                  key={p.id}
                  product={p}
                  onOpenDetail={setDetailProduct}
                  onQuickAdd={handleQuickAdd}
                  cartQty={getCartQtyForProduct(p, activeItem, cartItems)}
                  onUpdateQty={updateQty}
                />
              );
            })}
          </div>
        ) : (
          <div className="py-12 px-4 text-center flex flex-col items-center gap-3">
            {debouncedSearch.trim() ? (
              <>
                <Search size={40} color="#A8A29E" aria-hidden="true" />
                <h2 className="font-[family-name:var(--font-heading)] font-bold text-[18px] text-[#1c1917] m-0">
                  No results for &ldquo;{debouncedSearch.trim()}&rdquo;
                </h2>
                <p className="text-[14px] text-[#57534e] m-0">
                  Try a different keyword or clear your search.
                </p>
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="mt-1 py-2.5 px-5 rounded-[12px] border-0 bg-[var(--ds-red-600)] text-white text-[14px] font-semibold cursor-pointer"
                >
                  Clear search
                </button>
              </>
            ) : (
              <>
                <Utensils size={40} color="#A8A29E" aria-hidden="true" />
                <h2 className="font-[family-name:var(--font-heading)] font-bold text-[18px] text-[#1c1917] m-0">
                  No items in {activeLabel} yet
                </h2>
                <p className="text-[14px] text-[#57534e] m-0">
                  Items added to this category will appear here automatically.
                </p>
                <button
                  type="button"
                  onClick={() => handleFilterChange('all')}
                  className="mt-1 py-2.5 px-5 rounded-[12px] border-0 bg-[var(--ds-red-600)] text-white text-[14px] font-semibold cursor-pointer"
                >
                  View all menu items
                </button>
              </>
            )}
          </div>
        )}
      </section>

      <ProductDetailSheet
        product={detailProduct}
        isOpen={Boolean(detailProduct)}
        onClose={() => setDetailProduct(null)}
      />

      <SameDayCutoffModal
        isOpen={Boolean(cutoffProduct)}
        onClose={() => setCutoffProduct(null)}
        product={cutoffProduct?.activeItem}
        onConfirm={() => {
          if (cutoffProduct) {
            commitAdd(cutoffProduct.product, cutoffProduct.activeItem);
          }
          setCutoffProduct(null);
        }}
      />

      {cartItems.length > 0 && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-[calc(76px+env(safe-area-inset-bottom))] w-[min(356px,calc(100vw-32px))] z-[295]">
          <button
            type="button"
            onClick={() => navigate('/checkout')}
            className="w-full h-[54px] rounded-[12px] bg-[var(--ds-red-600)] text-white px-[18px] flex items-center justify-between font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.03em] border-0 cursor-pointer shadow-[0_8px_20px_rgba(195,28,26,0.28)] active:scale-[0.99] transition-transform"
          >
            <span>Proceed to Checkout ({itemCount})</span>
            <span>{fmt(cartTotal)}</span>
          </button>
        </div>
      )}

      <CutoffClosedSheet
        isOpen={checkoutClosedSheetOpen}
        items={cartItems}
        onClose={() => setCheckoutClosedSheetOpen(false)}
        onProceedNextDay={() => {
          setCheckoutClosedSheetOpen(false);
          navigate('/checkout');
        }}
        onBrowseMenu={() => {
          setCheckoutClosedSheetOpen(false);
          handleFilterChange('all');
        }}
      />
    </div>
  );
}
