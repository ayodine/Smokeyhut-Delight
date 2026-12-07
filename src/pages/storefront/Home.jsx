import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Bell,
  Check,
  Download,
  Gift,
  Info,
  LayoutGrid,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
  User,
  Utensils,
  X,
} from 'lucide-react';
import { getStorefrontFeed } from '../../lib/productsCache';
import { queryKeys } from '../../lib/queryClient';
import { getPreorderState } from '../../lib/preorderUtils';
import { getCutoffState } from '../../lib/deliveryCutoff';
import { ProductImageBadges } from '../../lib/productBadges';
import { formatVariantOrderItemName } from '../../lib/productVariants';
import { readSavedOrderTrackingContext } from '../../lib/checkoutUtils';
import { readCustomerProfile, readSavedAddress } from '../../lib/onboardingProfile';
import { getOrderStatusMeta } from '../../lib/orderDisplay';
import { publicSupabase, customerSupabase } from '../../lib/supabase';
import {
  PUSH_PROMPT_DISMISSED_KEY,
  getPushSupportState,
  readPushPreference,
  subscribeDeviceToPush,
  syncExistingPushSubscription,
  unsubscribeDeviceFromPush,
  writePushPreference,
} from '../../lib/pushNotifications';
import { useCart } from '../../context/CartContext';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { usePwaInstall } from '../../context/PwaInstallContext';
import { useToast } from '../../context/ToastContext';
import { useSEO } from '../../hooks/useSEO';
import { readSavedDeliveryZone } from '../../components/DeliveryAreaSheet';
import ProductDetailSheet from '../../components/ProductDetailSheet';
import SameDayCutoffModal from '../../components/SameDayCutoffModal';
import HeadingAdBanner from '../../components/HeadingAdBanner';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

const CATEGORY_CARDS = [
  {
    id: 'guineafowl',
    title: 'Guinea Fowl',
    to: '/menu?category=guineafowl',
    image: '/figma-home/asset-guineafowl.png',
    imgBottomClass: 'bottom-[-8px]',
  },
  {
    id: 'foods',
    title: 'Rice',
    to: '/menu?category=foods',
    image: '/figma-home/asset-rice.png',
    imgBottomClass: 'bottom-[-8px]',
  },
  {
    id: 'sides',
    title: 'Sides',
    to: '/menu?category=sides',
    image: '/figma-home/asset-sides-kilishi.png',
    imgBottomClass: 'bottom-[-8px]',
  },
  {
    id: 'drinks',
    title: 'Drinks',
    to: '/menu?category=drinks',
    image: '/figma-home/asset-drinks.png',
    imgBottomClass: 'bottom-[-8px]',
  },
  {
    id: 'more',
    title: 'More...',
    to: '/menu',
    isMoreGrid: true,
  },
];

const HOME_FILTER_CATEGORIES = [
  { id: 'foods', label: 'Rice' },
  { id: 'deals', label: 'Discount Deals' },
  { id: 'guineafowl', label: 'Guinea fowl' },
  { id: 'combo', label: 'Combo Packs' },
  { id: 'sides', label: 'Sides' },
  { id: 'drinks', label: 'Drinks' },
  { id: 'chicken', label: 'Chicken' },
];

function CategoryCardsRail({ cards, ariaLabel = 'Menu categories' }) {
  return (
    <section className="p-0 m-0" aria-label={ariaLabel}>
      <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden -mr-[20px] pr-[20px]">
        {cards.map((cat) => (
          <Link
            key={cat.id}
            to={cat.to}
            aria-label={cat.title}
            className="w-[116.75px] h-[116px] rounded-[8px] bg-[#f5f5f4] relative overflow-hidden shrink-0 no-underline block"
          >
            <span className="font-[family-name:var(--font-heading)] font-bold text-[13.5px] leading-[1.2] tracking-[-0.02em] text-[#313131] text-center absolute inset-x-0 top-[14px] h-[20px] px-1.5 flex items-center justify-center z-[1] whitespace-nowrap">
              {cat.title}
            </span>
            {cat.isMoreGrid ? (
              <LayoutGrid
                size={38}
                strokeWidth={1.75}
                aria-hidden="true"
                className="text-[#313131] absolute bottom-[20px] left-1/2 -translate-x-1/2 pointer-events-none"
              />
            ) : (
              <img
                src={cat.image}
                alt=""
                aria-hidden="true"
                decoding="async"
                className={`w-full h-auto object-contain block absolute inset-x-0 pointer-events-none ${cat.imgBottomClass || 'bottom-0'}`}
              />
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}

function getUnitSuffix(product) {
  const cat = String(product?.category_id || '').toLowerCase();
  const name = String(product?.name || '').toLowerCase();
  if (cat === 'foods' || cat === 'rice' || name.includes('rice') || name.includes('bowl')) return 'Bowl';
  if (cat === 'combo' || name.includes('pack') || name.includes('trio') || name.includes('double')) return 'Pack';
  if (cat === 'drinks') return 'Btl';
  return 'Pcs';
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

function ProductRailCard({ product, onOpenDetail, onQuickAdd, cartQty = 0, onUpdateQty }) {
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
    <article className="flex-none w-[124px] flex flex-col gap-[8px]">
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

        <ProductImageBadges product={product} activeItem={activeItem} />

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
            className="absolute right-[7px] bottom-[7px] w-[30px] h-[30px] rounded-full border-0 bg-white text-[#1c1917] shadow-[0_4px_12px_rgba(28,25,23,0.14)] inline-flex items-center justify-center cursor-pointer z-[4]"
            onClick={handleAction}
            aria-label={hasVariants ? `Choose options for ${product.name}` : `Add ${product.name} to cart`}
          >
            <Plus size={15} strokeWidth={2.2} />
            {cartQty > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[var(--ds-red-600)] text-white text-[10px] font-bold inline-flex items-center justify-center leading-none border border-white">
                {cartQty}
              </span>
            )}
          </button>
        )}
      </div>

      <div className="cursor-pointer" onClick={() => onOpenDetail(product)}>
        <h3 className="font-[family-name:var(--font-body)] font-medium text-[13px] leading-[1.25] tracking-[-0.02em] text-[#57534e] mt-0 mx-0 mb-0.5 line-clamp-2">
          {product.name}
        </h3>
        <p className="font-[family-name:var(--font-body)] font-semibold text-[14px] tracking-[-0.03em] text-[#1c1917] m-0">
          {fmt(displayPrice)} <span className="font-medium text-[#57534e]">/ {suffix}</span>
        </p>
      </div>
    </article>
  );
}

function ProductRailSection({ title, seeAllTo, products, onOpenDetail, onQuickAdd, cartItems = [], onUpdateQty }) {
  if (!products || products.length === 0) return null;
  return (
    <section className="p-0 m-0" aria-label={title}>
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-[family-name:var(--font-heading)] font-bold text-[20px] leading-[28px] tracking-[-0.02em] text-black m-0">
          {title}
        </h2>
        <Link
          to={seeAllTo}
          className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] text-[#3e3e3e] inline-flex items-center justify-center no-underline"
          aria-label={`See all ${title}`}
        >
          <ArrowRight size={20} strokeWidth={2} />
        </Link>
      </div>
      <div className="flex gap-[10px] overflow-x-auto snap-x snap-proximity [scrollbar-width:none] [&::-webkit-scrollbar]:hidden -mr-[20px] pr-[20px]">
        {products.map((p, idx) => {
          const variants = Array.isArray(p?.variants) ? p.variants : [];
          const targetId = p?.default_sku_id ?? p?.id;
          const activeItem =
            variants.find((v) => String(v.id) === String(targetId)) ||
            variants.find((v) => v.is_active !== false) ||
            variants[0] ||
            p;
          return (
            <ProductRailCard
              key={p.id || idx}
              product={p}
              onOpenDetail={onOpenDetail}
              onQuickAdd={onQuickAdd}
              cartQty={getCartQtyForProduct(p, activeItem, cartItems)}
              onUpdateQty={onUpdateQty}
            />
          );
        })}
      </div>
    </section>
  );
}

export default function Home() {
  useSEO({
    title: 'Smokeyhut Delight – Best Firewood Grilled Guineafowl in Lagos',
    description: "Lagos's #1 firewood-grilled guineafowl. Order fresh, smoky guineafowl, rice dishes, and combos online for same-day delivery across Lagos.",
    path: '/',
  });

  const navigate = useNavigate();
  const { addItem, items: cartItems = [], updateQty } = useCart();
  const [showCartTooltip, setShowCartTooltip] = useState(false);
  const { customer } = useCustomerAuth();
  const {
    isIos,
    isStandalone,
    canPromptNative,
    canInstallOrGuide,
    triggerNativeInstall,
    openInstallSheet,
  } = usePwaInstall();
  const { showToast } = useToast();

  const [selectedZone] = useState(() => readSavedAddress() || readSavedDeliveryZone());
  const [searchQuery, setSearchQuery] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [detailProduct, setDetailProduct] = useState(null);
  const [cutoffProduct, setCutoffProduct] = useState(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(() => {
    const state = getPushSupportState({ isIos, isStandalone });
    if (state === 'granted') return readPushPreference();
    return false;
  });
  const [showPushConsentPrompt, setShowPushConsentPrompt] = useState(() => {
    const state = getPushSupportState({ isIos, isStandalone });
    if (state !== 'default') return false;
    try {
      return !localStorage.getItem(PUSH_PROMPT_DISMISSED_KEY);
    } catch {
      return true;
    }
  });
  const [unreadNotifications, setUnreadNotifications] = useState(() => {
    try {
      return localStorage.getItem('smokeyhut_notifications_read') !== '1';
    } catch {
      return true;
    }
  });
  const [trackingContext] = useState(() => readSavedOrderTrackingContext());

  useEffect(() => {
    const state = getPushSupportState({ isIos, isStandalone });
    if (state === 'granted') {
      syncExistingPushSubscription({
        customer,
        customerPhone: trackingContext.phone || undefined,
        customerEmail: trackingContext.email || undefined,
      }).then((res) => {
        if (res?.ok) {
          setPushEnabled(true);
        } else if (res?.reason === 'no_subscription' || res?.reason === 'not_granted') {
          writePushPreference(false);
          setPushEnabled(false);
        }
      });
    } else if (state !== 'default') {
      setPushEnabled(false);
    }
  }, [customer, isIos, isStandalone, trackingContext.phone, trackingContext.email]);

  const savedProfile = useMemo(() => readCustomerProfile(), []);
  const latestOrderId = trackingContext.lastOrderId || '';
  const latestOrderContact =
    customer?.email ||
    customer?.phone ||
    trackingContext.contact ||
    savedProfile?.phone ||
    savedProfile?.email ||
    '';

  const { data: latestOrder } = useQuery({
    queryKey: queryKeys.orderTracking(latestOrderId, latestOrderContact || customer?.id || ''),
    enabled: Boolean(latestOrderId && (customer?.id || latestOrderContact)),
    queryFn: async () => {
      const client = customer?.id ? customerSupabase : publicSupabase;
      const { data: orderData, error } = await client.rpc('get_order_tracking', {
        p_order_id: latestOrderId,
        p_phone_or_email: latestOrderContact || null,
      });
      if (error) return null;
      return orderData;
    },
    staleTime: 15 * 1000,
  });

  const { data: customerOngoingOrders = [] } = useQuery({
    queryKey: ['storefront', 'ongoing-orders', customer?.id || 'guest'],
    enabled: Boolean(customer?.id),
    queryFn: async () => {
      const { data: rows, error } = await customerSupabase
        .from('orders')
        .select('id, status, packaging_status, delivery_status, rider_type, external_rider_status, rider_name, delivered_at, created_at')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(10);
      if (error || !Array.isArray(rows)) return [];
      return rows.filter((o) => {
        const s = String(o.status || '').toLowerCase();
        const f = String(o.fulfillment_status || '').toLowerCase();
        const d = String(o.delivery_status || '').toLowerCase();
        return !['delivered', 'cancelled'].includes(s) && f !== 'delivered' && d !== 'delivered';
      });
    },
    staleTime: 20 * 1000,
  });

  const ongoingOrders = useMemo(() => {
    if (customerOngoingOrders.length > 0) return customerOngoingOrders;
    if (!latestOrder) return [];
    const s = String(latestOrder.status || '').toLowerCase();
    const f = String(latestOrder.fulfillment_status || '').toLowerCase();
    const d = String(latestOrder.delivery_status || '').toLowerCase();
    if (!['delivered', 'cancelled'].includes(s) && f !== 'delivered' && d !== 'delivered') {
      return [latestOrder];
    }
    return [];
  }, [customerOngoingOrders, latestOrder]);

  const cartItemsCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + Math.max(1, Number(item.qty || 1)), 0),
    [cartItems]
  );

  const notificationBadgeCount = ongoingOrders.length + cartItemsCount;

  const latestOrderMeta = useMemo(
    () => (latestOrder ? getOrderStatusMeta(latestOrder) : null),
    [latestOrder]
  );

  const { data, isLoading: isFeedLoading } = useQuery({
    queryKey: queryKeys.storefrontFeed,
    queryFn: getStorefrontFeed,
  });

  const { data: directBanners = [] } = useQuery({
    queryKey: ['storefront', 'homepage-banners'],
    queryFn: async () => {
      const { data: rows } = await publicSupabase
        .from('homepage_banners')
        .select('id, title, image_url, link_to, sort_order, is_active')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      return Array.isArray(rows) ? rows : [];
    },
    staleTime: 30 * 1000,
  });

  const products = useMemo(() => data?.products || [], [data?.products]);
  const liveCategories = useMemo(
    () => (Array.isArray(data?.categories) && data.categories.length > 0 ? data.categories : []),
    [data?.categories]
  );
  const feed = data?.feed || {};

  // Returns category id + all recursive descendant subcategory ids so Rice includes Rice > Buka Rice
  const getCategoryScopeIds = useMemo(() => {
    return (rootId) => {
      const normalizedRoot = String(rootId || '').toLowerCase();
      if (!normalizedRoot) return new Set();
      const scope = new Set([normalizedRoot]);
      let added = true;
      while (added) {
        added = false;
        for (const cat of liveCategories) {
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
  }, [liveCategories]);

  // Live top-level filter options strictly driven by backend categories (no duplicates or synthetic deals)
  const homeFilterCategories = useMemo(() => {
    if (liveCategories.length === 0) {
      return HOME_FILTER_CATEGORIES.filter((c) => c.id !== 'deals');
    }
    return liveCategories
      .filter((c) => !c.parent_id && c.id !== 'all')
      .map((c) => ({ id: c.id, label: c.label }));
  }, [liveCategories]);

  const toggleFilterCategory = (catId) => {
    setSelectedCategories((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    );
  };

  const isSectionVisible = (catId) =>
    selectedCategories.length === 0 || selectedCategories.includes(catId);

  // Category-scoped horizontal rails strictly matching backend categories & assigned products
  const categoryRails = useMemo(() => {
    const byCategory = (cat) => {
      const scope = getCategoryScopeIds(cat);
      return products
        .filter((p) => scope.has(String(p.category_id || '').toLowerCase()))
        .slice(0, 12);
    };
    if (liveCategories.length > 0) {
      return liveCategories
        .filter((c) => !c.parent_id && c.id !== 'all')
        .map((c) => ({
          id: c.id,
          title: c.label,
          seeAllTo: `/menu?category=${encodeURIComponent(c.id)}`,
          products: byCategory(c.id),
        }))
        .filter((r) => r.products.length > 0);
    }
    return [
      { id: 'guineafowl', title: 'Guinea Fowl', seeAllTo: '/menu?category=guineafowl', products: byCategory('guineafowl') },
      { id: 'foods', title: 'Rice', seeAllTo: '/menu?category=foods', products: byCategory('foods') },
      { id: 'combo', title: 'Combos & Packs', seeAllTo: '/menu?category=combo', products: byCategory('combo') },
      { id: 'chicken', title: 'Chicken', seeAllTo: '/menu?category=chicken', products: byCategory('chicken') },
      { id: 'drinks', title: 'Drinks', seeAllTo: '/menu?category=drinks', products: byCategory('drinks') },
      { id: 'sides', title: 'Sides & Extras', seeAllTo: '/menu?category=sides', products: byCategory('sides') },
    ].filter((r) => r.products.length > 0);
  }, [products, liveCategories, getCategoryScopeIds]);

  const visibleCategoryCards = useMemo(() => {
    const labelMap = new Map(liveCategories.map((c) => [c.id, c.label]));
    const updatedCards = CATEGORY_CARDS.map((card) =>
      card.id !== 'more' && labelMap.has(card.id)
        ? { ...card, title: labelMap.get(card.id) }
        : card
    );
    if (selectedCategories.length === 0) return updatedCards;
    return updatedCards.filter((c) => c.id === 'more' || selectedCategories.includes(c.id));
  }, [selectedCategories, liveCategories]);

  const liveNotificationOffers = useMemo(() => {
    const rawOffers = Array.isArray(feed.promo_offers) ? feed.promo_offers : [];
    return rawOffers.filter(
      (o) => o && o.is_active !== false && o.show_in_notification_modal !== false
    );
  }, [feed.promo_offers]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => {
        if (String(p.name || '').toLowerCase().includes(q)) return true;
        if (String(p.short_desc || p.desc || '').toLowerCase().includes(q)) return true;
        return (
          Array.isArray(p.variants) &&
          p.variants.some((v) => String(v.variant_label || v.name || '').toLowerCase().includes(q))
        );
      })
      .slice(0, 6);
  }, [products, searchQuery]);

  const promoSlides = useMemo(() => {
    const sourceBanners =
      Array.isArray(feed.banners) && feed.banners.length > 0
        ? feed.banners
        : directBanners;
    const activeBanners = Array.isArray(sourceBanners)
      ? sourceBanners.filter((b) => b && b.image_url && b.is_active !== false)
      : [];
    return activeBanners.map((b, idx) => ({
      id: b.id || `banner-${idx}`,
      isBannerImage: true,
      headline: b.title || `Promotion ${idx + 1}`,
      ctaTo: b.link_to || '/menu',
      image: b.image_url,
    }));
  }, [feed.banners, directBanners]);

  const promoTrackRef = useRef(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const pendingTargetRef = useRef(null);

  useEffect(() => {
    const track = promoTrackRef.current;
    if (!track) return undefined;
    let rafId = null;

    const handleScroll = () => {
      if (pendingTargetRef.current !== null || rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const children = Array.from(track.children);
        if (children.length === 0) return;
        const center = track.scrollLeft + track.clientWidth / 2;
        let bestIdx = 0;
        let bestDist = Infinity;
        children.forEach((child, idx) => {
          const dist = Math.abs(child.offsetLeft + child.offsetWidth / 2 - center);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = idx;
          }
        });
        setActiveSlide(bestIdx);
      });
    };

    track.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      track.removeEventListener('scroll', handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [promoSlides.length]);

  const scrollToSlide = (idx) => {
    const track = promoTrackRef.current;
    if (!track || !track.children[idx]) return;
    pendingTargetRef.current = idx;
    setActiveSlide(idx);
    track.scrollTo({ left: track.children[idx].offsetLeft, behavior: 'smooth' });
    setTimeout(() => {
      pendingTargetRef.current = null;
    }, 350);
  };

  const commitAdd = (parentProduct, itemToAdd) => {
    const finalName = itemToAdd.variant_label
      ? formatVariantOrderItemName(parentProduct.name, itemToAdd.variant_label, itemToAdd.name)
      : itemToAdd.name || parentProduct.name;
    const preorder = getPreorderState(itemToAdd);
    triggerHaptic();
    addItem({
      ...itemToAdd,
      id: itemToAdd.id,
      name: finalName,
      category_id: parentProduct.category_id || itemToAdd.category_id,
      image: itemToAdd.image || parentProduct.image,
      is_mock: Boolean(parentProduct.is_mock || itemToAdd.is_mock),
      is_preorder: Boolean(preorder.isPreorderActive),
    });
    const cutoff = getCutoffState(itemToAdd);
    if (cutoff.hasCutoff && cutoff.isPastCutoff) {
      showToast(
        'Added for Next-Day Delivery',
        `${finalName} added — ships next day (cutoff ${cutoff.cutoffLabel}).`,
        'info'
      );
    } else if (cutoff.hasCutoff) {
      showToast(
        'Added to Bag',
        `${finalName} added (cutoff ${cutoff.cutoffLabel}).`,
        'success'
      );
    } else {
      showToast('Added to Bag', `${finalName} added to your cart.`, 'success');
    }
  };

  const handleQuickAdd = (parentProduct, activeItem) => {
    commitAdd(parentProduct, activeItem);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/menu?q=${encodeURIComponent(q)}` : '/menu');
  };

  const handleDismissPushPrompt = () => {
    setShowPushConsentPrompt(false);
    try {
      localStorage.setItem(PUSH_PROMPT_DISMISSED_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  };

  const handleTogglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushEnabled) {
        await unsubscribeDeviceFromPush({ customer });
        setPushEnabled(false);
        showToast('Push notifications paused', 'Device alerts muted for now.', 'info');
        return;
      }

      const supportState = getPushSupportState({ isIos, isStandalone });
      if (supportState === 'ios_install_required') {
        showToast(
          'Install app first',
          'On iPhone, add Smokeyhut to your Home Screen first to enable device push alerts.',
          'info'
        );
        setIsNotificationsOpen(false);
        openInstallSheet();
        return;
      }
      if (supportState === 'unsupported') {
        showToast('Not supported', 'Push notifications are not supported in this browser.', 'info');
        return;
      }
      if (supportState === 'denied') {
        showToast(
          'Permission blocked',
          'Please allow notifications in your browser settings to receive live order alerts.',
          'info'
        );
        return;
      }

      const res = await subscribeDeviceToPush({ customer });
      if (res.ok) {
        setPushEnabled(true);
        showToast(
          'Push notifications enabled',
          'You will receive real-time order & rider updates on this device.',
          'success'
        );
      } else if (res.reason === 'denied') {
        showToast(
          'Permission denied',
          'You can enable notifications anytime from your browser settings.',
          'info'
        );
      } else if (res.reason === 'missing_vapid_key') {
        showToast('Setup pending', 'Push notifications are being configured on the server.', 'info');
      } else {
        showToast('Could not enable alerts', 'Please try again in a moment.', 'info');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleMarkNotificationsRead = () => {
    setUnreadNotifications(false);
    try {
      localStorage.setItem('smokeyhut_notifications_read', '1');
    } catch {
      /* ignore storage errors */
    }
  };

  const deliverZoneLabel = selectedZone?.label || selectedZone?.areaName || 'Select delivery area';

  return (
    <div className="fig56-home smh-sticky-parent bg-white min-h-dvh mx-[20px] pt-0 pb-[calc(12px+env(safe-area-inset-bottom))] px-0 flex flex-col gap-[24px] font-[family-name:var(--font-body)]">
      {/* Sticky Top Chrome: Location + Notification Bell + Search/Filter */}
      <div className="smh-sticky-header">
        <div className="smh-sticky-header-inner flex flex-col gap-[16px]">
          {/* 1. Header: Delivery Zone + Push Notification Center Bell (Frame 48) */}
          <header className="flex items-center justify-between w-full">
            <button
              type="button"
              className="inline-flex items-center gap-[6px] border-0 bg-transparent p-0 cursor-pointer"
              onClick={() => navigate('/address?pick=zone')}
              aria-label={`Change delivery location, currently ${deliverZoneLabel}`}
            >
              <span
                className="w-[32px] h-[32px] p-2 rounded-[600px] bg-[#ffefe9] inline-flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <img src="/figma-home/header-location.svg" width="16" height="16" alt="" />
              </span>
              <span className="inline-flex items-center gap-[6px]">
                <span className="font-[family-name:var(--font-heading)] font-semibold text-[16px] leading-[22.67px] tracking-[-0.0313em] text-black whitespace-nowrap">
                  {deliverZoneLabel}
                </span>
                <img src="/figma-home/header-chevron.svg" width="11" height="6" alt="" aria-hidden="true" />
              </span>
            </button>

            <div className="flex items-center gap-[8px] shrink-0">
              <button
                type="button"
                onClick={() => navigate('/account')}
                className="w-[42px] h-[42px] rounded-[600px] bg-[#f5f5f4] text-[#44403c] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
                aria-label="My account and pre-order scheduling"
              >
                <User size={20} strokeWidth={1.9} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setIsNotificationsOpen(true)}
                className="w-[42px] h-[42px] py-[9.33px] px-[11.67px] rounded-[600px] bg-[#f5f5f4] text-[#44403c] inline-flex items-center justify-center relative border-0 cursor-pointer shrink-0"
                aria-label="Push notifications, offers and live order updates"
                aria-expanded={isNotificationsOpen}
              >
                <img
                  src="/figma-home/header-bell.svg"
                  width="24"
                  height="24"
                  alt=""
                  aria-hidden="true"
                  className="w-[23.33px] h-[23.33px] block shrink-0"
                />
                {notificationBadgeCount > 0 ? (
                  <span
                    data-testid="notification-count-badge"
                    className="absolute -top-[4px] -right-[4px] min-w-[18px] h-[18px] px-[4px] rounded-full bg-[var(--ds-red-600)] text-white text-[10px] font-bold leading-none inline-flex items-center justify-center border-[1.5px] border-white"
                  >
                    {notificationBadgeCount}
                  </span>
                ) : (
                  unreadNotifications && (
                    <span
                      className="absolute top-[9px] right-[10px] w-[7px] h-[7px] rounded-full bg-[var(--ds-red-600)] border-[1.5px] border-[#f5f5f4]"
                      aria-hidden="true"
                    />
                  )
                )}
              </button>
            </div>
          </header>

          {/* 2. Search Bar + Filter Button (Frame 70) */}
          <form className="flex items-center gap-[11px]" role="search" onSubmit={handleSearchSubmit}>
            <div className="flex-1 h-[52px] rounded-full bg-[#f5f5f4] px-4 flex items-center gap-2 border-[1.5px] border-transparent focus-within:border-[var(--ds-red-600)] transition-colors">
              <label htmlFor="fig56-home-search" className="sr-only">
                Search Smokeyhut menu
              </label>
              <Search size={20} color="#57534E" strokeWidth={1.9} aria-hidden="true" />
              <input
                id="fig56-home-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search"
                enterKeyHint="search"
                autoComplete="off"
                className="flex-1 min-w-0 border-0 bg-transparent font-[family-name:var(--font-body)] text-[17px] text-[#1c1917] placeholder:text-[#a8a29e] !outline-none focus:!outline-none focus:!shadow-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setIsFilterOpen((v) => !v)}
              aria-expanded={isFilterOpen}
              aria-controls="home-category-filter-popover"
              className={`relative w-[52px] h-[52px] rounded-full border-0 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                isFilterOpen || selectedCategories.length > 0
                  ? 'bg-[var(--ds-red-600)] text-white'
                  : 'bg-[#f5f5f4] text-[#57534e]'
              }`}
              aria-label="Filter categories on home screen"
            >
              <SlidersHorizontal size={20} strokeWidth={1.9} />
              {selectedCategories.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#1c1917] text-white text-[10px] font-bold flex items-center justify-center">
                  {selectedCategories.length}
                </span>
              )}
            </button>
          </form>
        </div>
      </div>

      {isFilterOpen && (
          <div
            className="fixed inset-0 z-[340] bg-black/50 flex items-end justify-center"
            onClick={() => setIsFilterOpen(false)}
          >
            <div
              id="home-category-filter-popover"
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
                  onClick={() => setIsFilterOpen(false)}
                  aria-label="Close filter categories"
                  className="w-[30px] h-[30px] rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center cursor-pointer text-[#313131]"
                >
                  <X size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-col">
                {homeFilterCategories.map((cat, idx) => {
                  const checked = selectedCategories.includes(cat.id);
                  const isLast = idx === homeFilterCategories.length - 1;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggleFilterCategory(cat.id)}
                      className={`w-full bg-transparent border-0 py-[14px] px-0 flex items-center justify-between text-left cursor-pointer ${
                        isLast ? '' : 'border-b border-[#e7e5e4]'
                      }`}
                    >
                      <span className="font-[family-name:var(--font-body)] font-medium text-[17px] leading-[1.3] tracking-[-0.02em] text-[#313131]">
                        {cat.label}
                      </span>
                      <span
                        className={`w-[18px] h-[18px] rounded-[5px] border-[1.2px] inline-flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'border-[#c31c1a] bg-[#c31c1a] text-white'
                            : 'border-[#78716c] bg-white'
                        }`}
                        aria-hidden="true"
                      >
                        {checked && <Check size={12} strokeWidth={2.5} />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-[8px] h-[48px] pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategories([])}
                  className="w-[124px] h-[48px] rounded-[8px] border-[0.85px] border-[#c31c1a] bg-white text-[#313131] font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.03em] cursor-pointer shrink-0"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setIsFilterOpen(false)}
                  className="flex-1 h-[48px] rounded-[8px] bg-[#c31c1a] text-white border-0 font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.03em] cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
      )}

      {/* Live Search Matches */}
      {searchQuery.trim().length > 0 && (
        <ProductRailSection
          title={`Matches for "${searchQuery.trim()}"`}
          seeAllTo={`/menu?q=${encodeURIComponent(searchQuery.trim())}`}
          products={searchMatches}
          onOpenDetail={setDetailProduct}
          onQuickAdd={handleQuickAdd}
          cartItems={cartItems}
          onUpdateQty={updateQty}
        />
      )}

      {/* Live Active Order Quick-Track Strip */}
      {ongoingOrders.length > 0 && (() => {
        const activeOrder = ongoingOrders[0];
        const statusMeta = getOrderStatusMeta(activeOrder);
        return (
          <Link
            to={`/orders/${encodeURIComponent(activeOrder.id)}/track`}
            className="bg-[#fff5f5] border border-[#fecaca] rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-3 no-underline"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--ds-red-600)] opacity-60" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[var(--ds-red-600)]" />
              </span>
              <div className="min-w-0 flex flex-col">
                <span className="text-[13px] font-semibold text-[#1c1917] truncate">
                  Order {activeOrder.id} · {statusMeta.label}
                </span>
                {ongoingOrders.length > 1 && (
                  <span className="text-[11px] text-[#78716c]">
                    +{ongoingOrders.length - 1} more active order{ongoingOrders.length - 1 > 1 ? 's' : ''}
                  </span>
                )}
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ds-red-600)] text-white text-[12px] font-semibold px-3 py-1.5 shrink-0">
              <span>Track</span>
              <ArrowRight size={13} strokeWidth={2.2} aria-hidden="true" />
            </span>
          </Link>
        );
      })()}

      {/* Heading Ad Banners (from Smokey Ops Dashboard Ad Manager) */}
      <HeadingAdBanner isDesktop={false} pathnameOverride="/" />

      {/* 3. Promo Carousel from Homepage Banners (Smokey Ops Dashboard) */}
      {promoSlides.length > 0 && (
        <section className="p-0 m-0" aria-roledescription="carousel" aria-label="Featured promotions">
          <div
            ref={promoTrackRef}
            className="flex gap-3 overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="group"
            tabIndex={0}
          >
            {promoSlides.map((slide, idx) => (
              <div
                key={slide.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${idx + 1} of ${promoSlides.length}`}
                className="fig56-promo-card flex-none w-full snap-center relative overflow-hidden rounded-[18px]"
              >
                <Link to={slide.ctaTo || '/menu'} className="block w-full">
                  <img
                    src={slide.image}
                    alt={slide.headline}
                    className="w-full h-auto block"
                    decoding="async"
                  />
                </Link>
              </div>
            ))}
          </div>

          {promoSlides.length > 1 && (
            <nav className="flex items-center justify-center gap-[7px] pt-[6px]" aria-label="Slide indicators">
              {promoSlides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  className="border-0 bg-transparent py-1 px-0 cursor-pointer"
                  aria-current={activeSlide === idx ? 'true' : undefined}
                  aria-label={`Slide ${idx + 1}: ${slide.headline}`}
                  onClick={() => scrollToSlide(idx)}
                >
                  <span
                    className={`block h-1 rounded-full transition-all ${
                      activeSlide === idx ? 'w-[18px] bg-[#44403c]' : 'w-2 bg-[#d6d3d1]'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </nav>
          )}
        </section>
      )}

      {/* 4. Horizontal Category Cards Rail */}
      <CategoryCardsRail cards={visibleCategoryCards} ariaLabel="Menu categories" />

      {/* 5. Category Sections (Strictly driven by backend categories and assigned products) */}
      {isFeedLoading && products.length === 0 ? (
        <div className="flex flex-col gap-[24px]" aria-label="Loading menu">
          {[0, 1].map((railIdx) => (
            <div key={railIdx} className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="h-[24px] w-[140px] rounded bg-[#f5f5f4] animate-pulse" />
                <div className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] animate-pulse" />
              </div>
              <div className="flex gap-[10px] overflow-hidden -mr-[20px] pr-[20px]">
                {[0, 1, 2].map((cardIdx) => (
                  <div key={cardIdx} className="flex-none w-[124px] flex flex-col gap-[8px]">
                    <div className="h-[126px] rounded-[10px] bg-[#f5f5f4] animate-pulse" />
                    <div className="h-3.5 w-4/5 rounded bg-[#f5f5f4] animate-pulse" />
                    <div className="h-3.5 w-1/2 rounded bg-[#f5f5f4] animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        categoryRails
          .filter((rail) => isSectionVisible(rail.id))
          .map((rail) => (
            <ProductRailSection
              key={rail.id}
              title={rail.title}
              seeAllTo={rail.seeAllTo}
              products={rail.products}
              onOpenDetail={setDetailProduct}
              onQuickAdd={handleQuickAdd}
              cartItems={cartItems}
              onUpdateQty={updateQty}
            />
          ))
      )}

      <ProductDetailSheet
        product={detailProduct}
        isOpen={Boolean(detailProduct)}
        onClose={() => setDetailProduct(null)}
      />

      <SameDayCutoffModal
        isOpen={Boolean(cutoffProduct)}
        product={cutoffProduct?.activeItem}
        onConfirm={() => {
          if (cutoffProduct) {
            commitAdd(cutoffProduct.parentProduct, cutoffProduct.activeItem);
          }
          setCutoffProduct(null);
        }}
        onClose={() => setCutoffProduct(null)}
      />

      {/* Device Push Notification Consent Prompt */}
      {showPushConsentPrompt && !isNotificationsOpen && (
        <div
          role="dialog"
          aria-label="Enable push notifications"
          className="fixed inset-x-0 bottom-[92px] z-[310] mx-auto w-full max-w-[440px] px-[20px]"
        >
          <div className="rounded-[16px] bg-white border border-[#e7e5e4] shadow-[0_12px_36px_rgba(0,0,0,0.16)] p-[16px] flex flex-col gap-[12px]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-[10px] min-w-0">
                <span className="w-[36px] h-[36px] rounded-full bg-[#ffefe9] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
                  <Bell size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex flex-col gap-[2px]">
                  <span className="font-[family-name:var(--font-heading)] text-[14px] font-bold leading-[1.2] tracking-[-0.03em] [font-kerning:normal] text-[#1c1917]">
                    Get live order &amp; rider alerts
                  </span>
                  <span className="text-[12px] text-[#57534e] leading-[1.35]">
                    Allow notifications on your device to get instant updates when your order is packed and out for delivery.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismissPushPrompt}
                aria-label="Dismiss notification prompt"
                className="w-[28px] h-[28px] rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center cursor-pointer text-[#57534e] shrink-0"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
            <div className="flex items-center gap-[8px]">
              <button
                type="button"
                onClick={handleDismissPushPrompt}
                className="h-[38px] px-[14px] rounded-[8px] bg-[#f5f5f4] text-[#44403c] border-0 text-[13px] font-medium cursor-pointer"
              >
                Not now
              </button>
              <button
                type="button"
                disabled={pushBusy}
                onClick={async () => {
                  await handleTogglePush();
                  handleDismissPushPrompt();
                }}
                className="flex-1 h-[38px] px-[14px] rounded-[8px] bg-[#c31c1a] text-white border-0 text-[13px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {pushBusy ? 'Requesting permission...' : 'Allow Notifications'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Push Notifications, Offers & Live Order Updates Modal */}
      {isNotificationsOpen && (
        <div
          className="fixed inset-0 z-[340] bg-black/50 flex items-end justify-center"
          onClick={() => setIsNotificationsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Notifications and live order updates"
            className="smh-tab-panel w-full max-w-[440px] max-h-[82dvh] overflow-y-auto bg-white rounded-t-[24px] px-[20px] pt-[18px] pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.18)] flex flex-col gap-[16px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-[family-name:var(--font-heading)] font-bold text-[20px] leading-[1.2] tracking-[-0.03em] text-[#1c1917] m-0">
                Notifications
              </h2>
              <button
                type="button"
                onClick={() => setIsNotificationsOpen(false)}
                aria-label="Close notifications"
                className="w-[30px] h-[30px] rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center cursor-pointer text-[#313131]"
              >
                <X size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            <hr className="border-0 border-t border-[#e7e5e4] m-0" />

            {/* 1. Your Activity: Active Orders & Cart */}
            <div className="flex flex-col gap-[10px]">
              <span className="text-[15px] font-semibold leading-[1.3] text-[#57534e]">
                Your Activity
              </span>

              {cartItemsCount > 0 && (
                <div className="relative rounded-[12px] bg-[#fafaf9] p-[14px] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-[10px] min-w-0">
                    <span className="w-[34px] h-[34px] rounded-full bg-[#f5f5f4] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
                      <ShoppingBag size={16} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex flex-col gap-[3px]">
                      <div className="flex items-center gap-[6px]">
                        <span className="font-[family-name:var(--font-heading)] text-[16px] font-bold leading-[1.25] tracking-[-0.03em] [font-kerning:normal] text-[#1c1917]">
                          {cartItemsCount} {cartItemsCount === 1 ? 'item' : 'items'} in your cart
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowCartTooltip((v) => !v)}
                          aria-label="Why am I seeing this cart notification?"
                          title="Items in your cart are not reserved until checkout is completed."
                          className="w-[18px] h-[18px] rounded-full bg-[#f5f5f4] border-0 text-[#78716c] inline-flex items-center justify-center cursor-pointer p-0 shrink-0"
                        >
                          <Info size={12} aria-hidden="true" />
                        </button>
                      </div>
                      <span className="text-[14px] leading-[1.35] text-[#57534e]">
                        Ready for checkout whenever you are.
                      </span>
                    </div>
                  </div>
                  <Link
                    to="/checkout"
                    onClick={() => setIsNotificationsOpen(false)}
                    className="h-[34px] px-[14px] rounded-full bg-[#c31c1a] text-white text-[13px] font-semibold inline-flex items-center justify-center no-underline shrink-0"
                  >
                    Checkout
                  </Link>

                  {showCartTooltip && (
                    <div
                      role="tooltip"
                      className="absolute left-[14px] right-[14px] -bottom-[42px] z-10 rounded-[8px] bg-[#1c1917] text-white text-[12px] px-[10px] py-[8px] shadow-lg"
                    >
                      Items added to your cart are not reserved until checkout is completed.
                    </div>
                  )}
                </div>
              )}

              {ongoingOrders.length > 0 ? (
                ongoingOrders.map((ord) => {
                  const ordMeta = getOrderStatusMeta(ord);
                  return (
                    <div key={ord.id} className="rounded-[12px] bg-[#fafaf9] p-[14px] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-[10px] min-w-0">
                        <span className="w-[34px] h-[34px] rounded-full bg-[#f5f5f4] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
                          <Truck size={16} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex flex-col gap-[3px]">
                          <span className="font-[family-name:var(--font-heading)] text-[16px] font-bold leading-[1.25] tracking-[-0.03em] [font-kerning:normal] text-[#1c1917] truncate">
                            Order {ord.id} · {ordMeta?.label || 'Processing'}
                          </span>
                          <span className="text-[14px] leading-[1.35] text-[#57534e]">
                            {ord.rider_type === 'external_third_party'
                              ? (ord.external_rider_status === 'collected'
                                  ? 'Your order has been collected by your dispatch rider.'
                                  : 'Your order is ready for your dispatch rider to collect.')
                              : ord.rider_name
                                ? `Rider ${ord.rider_name} is handling your delivery.`
                                : 'Tap to track live kitchen & rider progress.'}
                          </span>
                        </div>
                      </div>
                      <Link
                        to={`/orders/${encodeURIComponent(ord.id)}/track`}
                        onClick={() => {
                          handleMarkNotificationsRead();
                          setIsNotificationsOpen(false);
                        }}
                        className="h-[34px] px-[14px] rounded-full bg-[#c31c1a] text-white text-[13px] font-semibold inline-flex items-center justify-center no-underline shrink-0"
                      >
                        Track Order
                      </Link>
                    </div>
                  );
                })
              ) : latestOrder ? (
                <div className="rounded-[12px] bg-[#fafaf9] p-[14px] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-[10px] min-w-0">
                    <span className="w-[34px] h-[34px] rounded-full bg-[#f5f5f4] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
                      <Truck size={16} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex flex-col gap-[3px]">
                      <span className="font-[family-name:var(--font-heading)] text-[16px] font-bold leading-[1.25] tracking-[-0.03em] [font-kerning:normal] text-[#1c1917] truncate">
                        Order {latestOrder.id} · {latestOrderMeta?.label || 'Processing'}
                      </span>
                      <span className="text-[14px] leading-[1.35] text-[#57534e]">
                        {latestOrder.rider_type === 'external_third_party'
                          ? (latestOrder.external_rider_status === 'collected'
                              ? 'Your order has been collected by your dispatch rider.'
                              : 'Your order is ready for your dispatch rider to collect.')
                          : latestOrder.rider_name
                            ? `Rider ${latestOrder.rider_name} is handling your delivery.`
                            : latestOrderMeta?.desc || 'Tap to view live order status.'}
                      </span>
                    </div>
                  </div>
                  <Link
                    to={`/orders/${encodeURIComponent(latestOrder.id)}/track`}
                    onClick={() => {
                      handleMarkNotificationsRead();
                      setIsNotificationsOpen(false);
                    }}
                    className="h-[34px] px-[14px] rounded-full bg-[#c31c1a] text-white text-[13px] font-semibold inline-flex items-center justify-center no-underline shrink-0"
                  >
                    Track Order
                  </Link>
                </div>
              ) : (
                <div className="rounded-[12px] bg-[#fafaf9] p-[14px] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-[10px] min-w-0">
                    <span className="w-[34px] h-[34px] rounded-full bg-[#f5f5f4] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
                      <Truck size={16} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex flex-col gap-[3px]">
                      <span className="font-[family-name:var(--font-heading)] text-[16px] font-bold leading-[1.25] tracking-[-0.03em] [font-kerning:normal] text-[#1c1917]">
                        No active order yet
                      </span>
                      <span className="text-[14px] leading-[1.35] text-[#57534e]">
                        Place an order to see live kitchen &amp; rider updates here.
                      </span>
                    </div>
                  </div>
                  <Link
                    to="/menu"
                    onClick={() => setIsNotificationsOpen(false)}
                    className="h-[34px] px-[14px] rounded-full bg-[#c31c1a] text-white text-[13px] font-semibold inline-flex items-center justify-center no-underline shrink-0"
                  >
                    Order Now
                  </Link>
                </div>
              )}
            </div>

            {/* 2. Offer & Promo (Driven dynamically by Smokey Ops Promo & Banner -> Offer & Promo) */}
            <div className="flex flex-col gap-[10px]">
              <span className="text-[15px] font-semibold leading-[1.3] text-[#57534e]">
                Offer &amp; Promo
              </span>
              {liveNotificationOffers.length > 0 ? (
                liveNotificationOffers.map((offer) => (
                  <Link
                    key={offer.id}
                    to={offer.notification_link || '/menu'}
                    onClick={() => {
                      handleMarkNotificationsRead();
                      setIsNotificationsOpen(false);
                    }}
                    className="rounded-[12px] bg-[#fafaf9] p-[14px] flex items-center gap-[10px] no-underline"
                  >
                    <span className="w-[34px] h-[34px] rounded-full bg-[#f5f5f4] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
                      <Gift size={16} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex flex-col gap-[3px]">
                      <span className="font-[family-name:var(--font-heading)] text-[16px] font-bold leading-[1.25] tracking-[-0.03em] [font-kerning:normal] text-[#1c1917]">
                        {offer.notification_title || offer.title}
                      </span>
                      <span className="text-[14px] leading-[1.35] text-[#57534e]">
                        {offer.notification_body || offer.banner_message || offer.description || 'Tap to view eligible menu items.'}
                      </span>
                    </div>
                  </Link>
                ))
              ) : (
                <div className="rounded-[12px] bg-[#fafaf9] p-[14px] flex items-center gap-[10px]">
                  <span className="w-[34px] h-[34px] rounded-full bg-[#f5f5f4] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
                    <Gift size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex flex-col gap-[3px]">
                    <span className="font-[family-name:var(--font-heading)] text-[16px] font-bold leading-[1.25] tracking-[-0.03em] [font-kerning:normal] text-[#1c1917]">
                      Fresh Deals Coming Soon
                    </span>
                    <span className="text-[14px] leading-[1.35] text-[#57534e]">
                      Explore today&apos;s menu items and combo bundles while new promos drop.
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Alerts & App Settings */}
            <div className="flex flex-col gap-[10px]">
              <span className="text-[15px] font-semibold leading-[1.3] text-[#57534e]">
                Alerts &amp; App
              </span>
              <div className="rounded-[12px] bg-[#fafaf9] p-[14px] flex items-center justify-between gap-3">
                <div className="flex items-center gap-[10px] min-w-0">
                  <span className="w-[34px] h-[34px] rounded-full bg-[#f5f5f4] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
                    <Bell size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex flex-col gap-[3px]">
                    <span className="font-[family-name:var(--font-heading)] text-[16px] font-bold leading-[1.25] tracking-[-0.03em] [font-kerning:normal] text-[#1c1917]">
                      Push Notifications
                    </span>
                    <span className="text-[14px] leading-[1.35] text-[#57534e]">
                      {pushEnabled
                        ? 'Receiving real-time order & rider alerts'
                        : getPushSupportState({ isIos, isStandalone }) === 'ios_install_required'
                          ? 'Add to Home Screen to enable iPhone alerts'
                          : 'Turn on live order & delivery alerts'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={handleTogglePush}
                  className={`h-[34px] px-[14px] rounded-full border-0 text-[13px] font-semibold cursor-pointer shrink-0 disabled:opacity-60 ${
                    pushEnabled ? 'bg-[#e7e5e4] text-[#44403c]' : 'bg-[#c31c1a] text-white'
                  }`}
                >
                  {pushBusy ? 'Saving...' : pushEnabled ? 'Enabled' : 'Enable'}
                </button>
              </div>

              {canInstallOrGuide && (
                <div className="rounded-[12px] bg-[#fafaf9] p-[14px] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-[10px] min-w-0">
                    <span className="w-[34px] h-[34px] rounded-full bg-[#f5f5f4] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
                      <Download size={16} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex flex-col gap-[3px]">
                      <span className="font-[family-name:var(--font-heading)] text-[16px] font-bold leading-[1.25] tracking-[-0.03em] [font-kerning:normal] text-[#1c1917]">
                        Install Smokeyhut App
                      </span>
                      <span className="text-[14px] leading-[1.35] text-[#57534e]">
                        Add to your home screen for 1-tap ordering
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (canPromptNative) {
                        triggerNativeInstall();
                      } else {
                        setIsNotificationsOpen(false);
                        openInstallSheet();
                      }
                    }}
                    className="h-[34px] px-[14px] rounded-full border-0 bg-[#c31c1a] text-white text-[13px] font-semibold cursor-pointer shrink-0"
                  >
                    {canPromptNative ? 'Install' : 'How to Add'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
