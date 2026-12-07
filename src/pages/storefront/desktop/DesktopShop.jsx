import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search, ShoppingBag, Utensils, X } from 'lucide-react';
import { CANONICAL_CATEGORIES, getStorefrontFeed } from '../../../lib/productsCache';
import { queryKeys } from '../../../lib/queryClient';
import { getPreorderState } from '../../../lib/preorderUtils';
import { getCutoffState } from '../../../lib/deliveryCutoff';
import { getDiscountPercent, ProductImageBadges } from '../../../lib/productBadges';
import { formatVariantOrderItemName } from '../../../lib/productVariants';
import { trackViewContent } from '../../../lib/analytics';
import { useCart } from '../../../context/CartContext';
import { useToast } from '../../../context/ToastContext';
import { useSEO } from '../../../hooks/useSEO';
import { groupTopLevelCategories, resolveCategorySelection } from '../Shop';
import ProductDetailSheet from '../../../components/ProductDetailSheet';
import SameDayCutoffModal from '../../../components/SameDayCutoffModal';
import PromoProgressBanner from '../../../components/PromoProgressBanner';
import HeadingAdBanner from '../../../components/HeadingAdBanner';
import InlineProductAdCard from '../../../components/InlineProductAdCard';
import { getEligibleBannersForPlacement, interleaveInlineBanners } from '../../../lib/adBannerEngine';
import { usePopupBanners } from '../../../hooks/usePopupBanners';
import { useDesktopShell } from '../../../components/desktop/DesktopShellContext';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

function formatTagLabel(tag) {
  const key = String(tag || '').trim().toLowerCase();
  if (key === 'grill-specials') return 'Grill Specials';
  if (key === 'bestseller') return 'Bestsellers';
  if (key === 'foods-preview') return 'Rice Bowls';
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

function DesktopMenuCard({ product, onOpenDetail, onQuickAdd }) {
  const [imgErr, setImgErr] = useState(false);
  const hasVariants = Array.isArray(product?.variants) && product.variants.length > 1;

  const activeVariant = useMemo(() => {
    if (Array.isArray(product?.variants) && product.variants.length > 0) {
      const targetId = product?.default_sku_id ?? product?.id;
      const exact =
        targetId != null
          ? product.variants.find((v) => String(v.id) === String(targetId))
          : null;
      return exact || product.variants.find((v) => v.is_active !== false) || product.variants[0];
    }
    return product;
  }, [product]);

  const price = Number(activeVariant?.price ?? product?.price ?? 0);
  const comparePrice = Number(activeVariant?.compare_price ?? product?.compare_price ?? 0);
  const hasDiscount = comparePrice > price;
  const isSoldOut =
    activeVariant?.is_active === false || Number(activeVariant?.stock ?? product?.stock ?? 0) <= 0;
  const unitLabel = getUnitSuffix(activeVariant || product);
  const displayName = product.parent_name || product.name;

  return (
    <article
      onClick={() => onOpenDetail(product)}
      className="group smh-card-lift rounded-[20px] bg-white border-2 border-[#e7e5e4] overflow-hidden flex flex-col justify-between cursor-pointer hover:border-[#C31C1A]"
    >
      <div>
        <div className="relative aspect-[4/3] bg-[#fafaf8] overflow-hidden border-b border-[#f5f5f4]">
          {product.image && !imgErr ? (
            <img
              src={product.image}
              alt={displayName}
              onError={() => setImgErr(true)}
              className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ${
                isSoldOut ? 'opacity-50 grayscale-[35%]' : ''
              }`}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[#a8a29e]">
              <Utensils size={30} />
            </div>
          )}

          <ProductImageBadges product={activeVariant || product} size="md" />

          {isSoldOut && (
            <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
              <span className="px-3 py-1 rounded-full bg-white text-[#141210] text-[12px] font-bold">
                Sold Out
              </span>
            </div>
          )}
        </div>

        <div className="p-4 flex flex-col gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-[family-name:var(--font-heading)] font-bold text-[17px] leading-[1.25] tracking-[-0.02em] text-[#141210] m-0 line-clamp-2">
              {displayName}
            </h3>
          </div>

          {product.variant_label && (
            <span className="self-start px-2 py-0.5 rounded-[6px] bg-[#fff0ee] text-[#c31c1a] text-[11px] font-semibold">
              {product.variant_label}
            </span>
          )}

          {product.short_desc && (
            <p className="text-[13px] leading-[1.45] text-[#78716c] m-0 line-clamp-2">
              {product.short_desc}
            </p>
          )}
        </div>
      </div>

      <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-[16px] font-bold text-[#141210]">
            {fmt(price)}{' '}
            <span className="text-[12px] font-normal text-[#78716c]">/ {unitLabel}</span>
          </span>
          {hasDiscount && (
            <span className="text-[12px] text-[#a8a29e] line-through">
              {fmt(comparePrice)}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={isSoldOut}
          onClick={(e) => {
            e.stopPropagation();
            if (isSoldOut) return;
            if (hasVariants) {
              onOpenDetail(product);
              return;
            }
            onQuickAdd(product, activeVariant || product);
          }}
          aria-label={hasVariants ? `Choose options for ${displayName}` : `Add ${displayName} to cart`}
          className="smh-btn-micro h-[38px] px-3.5 rounded-[10px] bg-[#c31c1a] text-white font-semibold text-[13px] border-0 cursor-pointer inline-flex items-center gap-1.5 hover:bg-[#a81716] disabled:bg-[#e5e7eb] disabled:text-[#9ca3af] disabled:cursor-not-allowed shrink-0"
        >
          <Plus size={15} aria-hidden="true" />
          <span>{hasVariants ? 'Options' : 'Add'}</span>
        </button>
      </div>
    </article>
  );
}

export default function DesktopShop({ isMenuRoute = false }) {
  useSEO({
    title: 'Menu – Order Smokeyhut Delight Online',
    description:
      'Browse fresh firewood grilled guineafowl, rice bowls, combo packs, kilishi sides, and drinks for delivery across Lagos.',
    path: isMenuRoute ? '/menu' : '/shop',
  });

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { items: cartItems, total: cartTotal, itemCount, addItem } = useCart();
  const { showToast } = useToast();
  const { openCart, openDeliveryArea, selectedZone } = useDesktopShell();

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.storefrontFeed,
    queryFn: getStorefrontFeed,
  });

  const products = useMemo(() => data?.products || [], [data]);
  const rawCats = useMemo(() => {
    const serverCats = data?.categories || [];
    return serverCats.length > 0 ? serverCats : CANONICAL_CATEGORIES;
  }, [data?.categories]);

  const resolvedSelection = useMemo(
    () =>
      resolveCategorySelection(
        searchParams.get('category') || 'all',
        searchParams.get('sub') || '',
        rawCats
      ),
    [searchParams, rawCats]
  );

  const activeFilter = resolvedSelection.categoryId;
  const [subFilterOverride, setSubFilterOverride] = useState(null);
  const activeSubFilter =
    subFilterOverride && subFilterOverride.key === `${activeFilter}|${resolvedSelection.subFilter}`
      ? subFilterOverride.value
      : resolvedSelection.subFilter;

  const setActiveSubFilter = (nextSub) => {
    setSubFilterOverride({
      key: `${activeFilter}|${resolvedSelection.subFilter}`,
      value: nextSub,
    });
  };

  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const [detailProduct, setDetailProduct] = useState(null);
  const [cutoffProduct, setCutoffProduct] = useState(null);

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
    const subCatId = activeSubFilter.startsWith('subcat:') ? activeSubFilter.slice(7) : '';
    const effectiveCategory = subCatId || (activeFilter !== 'all' ? activeFilter : 'Menu Catalog');
    trackViewContent({ category: effectiveCategory, name: effectiveCategory });
  }, [activeFilter, activeSubFilter]);

  const handleSelectCategory = (catId, subFilter = 'all') => {
    const next = new URLSearchParams(searchParams);
    if (catId === 'all') {
      next.delete('category');
    } else {
      next.set('category', catId);
    }

    if (subFilter.startsWith('subcat:') && catId !== 'all') {
      next.set('sub', subFilter.slice(7));
    } else {
      next.delete('sub');
    }

    setSubFilterOverride(null);
    setSearchParams(next, { replace: true });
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

    showToast('Added to bag', `${displayName} added to your cart.`, 'success');
  };

  const handleQuickAdd = (product, activeItem) => {
    if (getCutoffState(activeItem).isPastCutoff) {
      setCutoffProduct({ product, activeItem });
      return;
    }
    commitAdd(product, activeItem);
  };

  const mainFilteredProducts = useMemo(() => {
    const scope =
      activeFilter !== 'all' && activeFilter !== 'grill-specials'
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
    const seen = new Set(['all']);

    if (activeFilter !== 'all' && activeFilter !== 'grill-specials') {
      rawCats
        .filter((c) => String(c.parent_id || '').toLowerCase() === String(activeFilter).toLowerCase())
        .forEach((child) => {
          const id = `subcat:${child.id}`;
          if (!seen.has(id)) {
            seen.add(id);
            list.push({ id, label: child.label });
          }
        });
    }

    mainFilteredProducts.forEach((p) => {
      (p.collection_tags || []).forEach((tag) => {
        const id = `tag:${tag}`;
        if (!seen.has(id)) {
          seen.add(id);
          list.push({ id, label: formatTagLabel(tag) });
        }
      });
    });

    const hasDeals = mainFilteredProducts.some(
      (p) =>
        getDiscountPercent(p) > 0 ||
        (Array.isArray(p.variants) && p.variants.some((v) => getDiscountPercent(v) > 0))
    );
    if (hasDeals) list.push({ id: 'deals', label: 'Discount Deals' });

    const hasPreorder = mainFilteredProducts.some(
      (p) =>
        Boolean(p.preorder_enabled) ||
        (Array.isArray(p.variants) && p.variants.some((v) => Boolean(v.preorder_enabled)))
    );
    if (hasPreorder) list.push({ id: 'preorder', label: 'Pre order' });

    return list;
  }, [mainFilteredProducts, activeFilter, rawCats]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mainFilteredProducts.filter((p) => {
      let matchSub = true;
      if (activeSubFilter.startsWith('subcat:')) {
        const subScope = getCategoryScopeIds(activeSubFilter.slice(7));
        matchSub = subScope.has(String(p.category_id || '').toLowerCase());
      } else if (activeSubFilter.startsWith('tag:')) {
        matchSub = (p.collection_tags || []).includes(activeSubFilter.slice(4));
      } else if (activeSubFilter === 'deals') {
        matchSub =
          getDiscountPercent(p) > 0 ||
          (Array.isArray(p.variants) && p.variants.some((v) => getDiscountPercent(v) > 0));
      } else if (activeSubFilter === 'preorder') {
        matchSub =
          Boolean(p.preorder_enabled) ||
          (Array.isArray(p.variants) && p.variants.some((v) => Boolean(v.preorder_enabled)));
      }

      const matchVariant =
        Array.isArray(p.variants) &&
        p.variants.some(
          (v) =>
            String(v.variant_label || '').toLowerCase().includes(q) ||
            String(v.original_name || '').toLowerCase().includes(q) ||
            String(v.name || '').toLowerCase().includes(q)
        );

      const matchSearch =
        !q ||
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.short_desc || '').toLowerCase().includes(q) ||
        matchVariant;

      return matchSub && matchSearch;
    });
  }, [mainFilteredProducts, search, activeSubFilter, getCategoryScopeIds]);

  const activeCategoryLabel =
    topLevelCategories.find((c) => c.id === activeFilter)?.label || 'All Menu Items';

  const popupBanners = usePopupBanners();
  const inlineProductAds = useMemo(
    () =>
      getEligibleBannersForPlacement(popupBanners, {
        placement: 'inline_product',
        pathname: isMenuRoute ? '/menu' : '/shop',
        isDesktop: true,
      }),
    [popupBanners, isMenuRoute]
  );
  const gridEntries = useMemo(
    () => interleaveInlineBanners(filtered, inlineProductAds, 4),
    [filtered, inlineProductAds]
  );

  return (
    <div className="bg-[#fafaf8] min-h-screen pb-20">
      {/* Warm Blush-to-Off-White Seamless Menu Header Band */}
      <div className="bg-gradient-to-b from-[#FFF0EE] via-[#FFF9F7] to-[#FAFAF8] border-b border-[#E7E5E4] pt-[118px] pb-8 px-6">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-6">
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={openDeliveryArea}
                className="smh-btn-micro inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#f8b4b3] text-[#c31c1a] text-[12.5px] font-semibold cursor-pointer shadow-xs hover:bg-[#fff0ee]"
              >
                <img
                  src="/figma-hero/location-pin.svg"
                  alt=""
                  width="15"
                  height="15"
                  aria-hidden="true"
                  className="w-[15px] h-[15px] shrink-0 block"
                />
                <span>{selectedZone?.label || 'Choose Lagos delivery area'}</span>
              </button>
            </div>
            <h1 className="font-[family-name:var(--font-heading)] font-extrabold text-[clamp(2rem,3.4vw,2.75rem)] leading-[1.08] tracking-[-0.03em] text-[#141210] m-0">
              {activeCategoryLabel}
            </h1>
          </div>

          <div className="flex items-center gap-3 flex-1 max-w-[540px] justify-end">
            <div className="flex-1 h-[52px] px-4 rounded-full bg-white shadow-[0_10px_28px_rgba(20,18,16,0.07)] border border-[#e7e5e4] flex items-center gap-2.5 focus-within:border-[#c31c1a] focus-within:ring-2 focus-within:ring-[#c31c1a]/20 transition-all">
              <Search size={17} className="text-[#c31c1a] shrink-0" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search guineafowl, smoky rice, combos, drinks..."
                aria-label="Search menu items"
                className="flex-1 min-w-0 border-0 bg-transparent text-[14.5px] font-medium text-[#141210] placeholder:text-[#a8a29e] focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="w-6 h-6 rounded-full bg-[#e7e5e4] border-0 inline-flex items-center justify-center cursor-pointer text-[#141210]"
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {cartItems.length > 0 && (
              <button
                type="button"
                onClick={openCart}
                className="smh-btn-micro h-[52px] px-5 rounded-full bg-[#c31c1a] text-white font-semibold text-[14px] border-0 cursor-pointer inline-flex items-center gap-2 shrink-0 shadow-[0_8px_22px_rgba(147,3,3,0.24)] hover:bg-[#a81716]"
              >
                <ShoppingBag size={16} aria-hidden="true" />
                <span>Bag ({itemCount})</span>
                <span>· {fmt(cartTotal)}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-[1280px] mx-auto px-6 pt-7 flex flex-col gap-7">
        <PromoProgressBanner variant="full" />

        {/* 2-Column Main Desktop Menu Layout */}
        <div className="grid grid-cols-[248px_1fr] gap-8 items-start">
          {/* Left Sticky Category Sidebar */}
          <aside className="sticky top-[92px] rounded-[24px] bg-white border border-[#e7e5e4] p-4 shadow-[var(--elev-4)] flex flex-col gap-1.5">
            <div className="px-3 py-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#78716c]">
              Categories
            </div>
            {topLevelCategories.map((cat) => {
              const selected = activeFilter === cat.id;
              return (
                <div key={cat.id} className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => handleSelectCategory(cat.id, 'all')}
                    className={`w-full text-left px-3.5 py-2.5 rounded-[12px] border-0 text-[14.5px] font-medium cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#c31c1a] text-white font-semibold'
                        : 'bg-transparent text-[#141210] hover:bg-[#fff0ee] hover:text-[#c31c1a]'
                    }`}
                  >
                    {cat.label}
                  </button>

                  {selected && cat.children.length > 0 && (
                    <div className="pl-3 flex flex-col gap-1 pb-1">
                      {cat.children.map((child) => {
                        const subKey = `subcat:${child.id}`;
                        const subSelected = activeSubFilter === subKey;
                        return (
                          <button
                            key={child.id}
                            type="button"
                            onClick={() => handleSelectCategory(cat.id, subKey)}
                            className={`w-full text-left px-3 py-1.5 rounded-[10px] border-0 text-[13px] cursor-pointer ${
                              subSelected
                                ? 'bg-[#fff0ee] text-[#c31c1a] font-semibold'
                                : 'bg-transparent text-[#57534e] hover:bg-[#fafaf8]'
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

            {cartItems.length > 0 && (
              <div className="mt-4 pt-4 border-t border-[#f5f5f4] flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/checkout')}
                  className="smh-btn-micro w-full h-[44px] rounded-[12px] bg-[#141210] text-white font-semibold text-[13.5px] border-0 cursor-pointer hover:bg-[#c31c1a]"
                >
                  Checkout ({itemCount}) · {fmt(cartTotal)}
                </button>
              </div>
            )}
          </aside>

          {/* Right Product Grid Area */}
          <div className="flex flex-col gap-5">
            <HeadingAdBanner isDesktop={true} pathnameOverride={isMenuRoute ? '/menu' : '/shop'} />

            {subCategories.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                {subCategories.map((sub) => {
                  const active = activeSubFilter === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setActiveSubFilter(sub.id)}
                      className={`smh-btn-micro h-[36px] px-4 rounded-full border text-[13px] font-medium cursor-pointer ${
                        active
                          ? 'bg-[#141210] text-white border-[#141210]'
                          : 'bg-white text-[#57534e] border-[#e7e5e4] hover:border-[#C31C1A] hover:text-[#C31C1A]'
                      }`}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            )}

            {isLoading ? (
              <div className="grid grid-cols-3 xl:grid-cols-4 gap-5">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-[310px] rounded-[20px] bg-white border border-[#e7e5e4] animate-pulse"
                  />
                ))}
              </div>
            ) : filtered.length > 0 ? (
              <div className="grid grid-cols-3 xl:grid-cols-4 gap-5">
                {gridEntries.map((entry) =>
                  entry.type === 'banner' ? (
                    <InlineProductAdCard
                      key={`ad-${entry.banner.id}`}
                      banner={entry.banner}
                      isDesktop={true}
                      gridSpanClass="col-span-full"
                    />
                  ) : (
                    <DesktopMenuCard
                      key={entry.product.id}
                      product={entry.product}
                      onOpenDetail={setDetailProduct}
                      onQuickAdd={handleQuickAdd}
                    />
                  )
                )}
              </div>
            ) : (
              <div className="rounded-[24px] bg-white border border-[#e7e5e4] p-14 text-center flex flex-col items-center gap-3">
                <Utensils size={38} className="text-[#a8a29e]" />
                <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#141210] m-0">
                  No items match your filter
                </h2>
                <p className="text-[14.5px] text-[#57534e] m-0">
                  Clear your search or view all freshly grilled menu items.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    handleSelectCategory('all', 'all');
                  }}
                  className="smh-btn-micro mt-2 h-[42px] px-5 rounded-[12px] bg-[#c31c1a] text-white font-semibold text-[14px] border-0 cursor-pointer hover:bg-[#a81716]"
                >
                  Reset Filters
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <ProductDetailSheet
        product={detailProduct}
        isOpen={Boolean(detailProduct)}
        onClose={() => setDetailProduct(null)}
      />

      <SameDayCutoffModal
        isOpen={Boolean(cutoffProduct)}
        product={cutoffProduct?.activeItem}
        onClose={() => setCutoffProduct(null)}
        onConfirm={() => {
          if (cutoffProduct) {
            commitAdd(cutoffProduct.product, cutoffProduct.activeItem);
          }
          setCutoffProduct(null);
        }}
      />
    </div>
  );
}
