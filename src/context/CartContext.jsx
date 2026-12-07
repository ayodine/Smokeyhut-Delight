import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import { useCartTracker } from '../hooks/useCartTracker';
import { publicSupabase } from '../lib/supabase';
import { fetchActivePromos, findBestCartPromo } from '../lib/promoOffers';
import { trackAddToCart } from '../lib/analytics';
import { isBukaRiceProduct } from '../lib/mealUpsells';

const CartContext = createContext(null);

const CART_KEY = 'smokeyhut_cart';
const UPSELL_DISMISSED_KEY = 'smokeyhut_buka_upsell_dismissed';

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(CART_KEY)) || [];
      return Array.isArray(parsed)
        ? parsed.map((item) => {
            if (item && typeof item.name === 'string' && item.name.includes('[object Object]')) {
              return {
                ...item,
                name: item.original_name || item.parent_name || 'Smokey Item',
              };
            }
            return item;
          })
        : [];
    } catch {
      return [];
    }
  });

  const [activePromos, setActivePromos] = useState([]);
  const [promosLoading, setPromosLoading] = useState(true);
  const [upsellPrompt, setUpsellPrompt] = useState(null);
  const [upsellSessionDismissed, setUpsellSessionDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(UPSELL_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  const loadPromos = useCallback(async () => {
    try {
      const data = await fetchActivePromos(publicSupabase);
      setActivePromos(data || []);
    } catch {
      setActivePromos([]);
    } finally {
      setPromosLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPromos();

    // Auto-refresh when tab gains focus
    const onFocus = () => loadPromos();
    window.addEventListener('focus', onFocus);
    window.addEventListener('visibilitychange', onFocus);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('visibilitychange', onFocus);
    };
  }, [loadPromos]);

  const {
    sessionId,
    trackCartChange,
    promoteStage,
    captureContact,
    markConverted,
  } = useCartTracker();

  const total = useMemo(() => items.reduce((sum, i) => sum + i.price * i.qty, 0), [items]);
  const itemCount = useMemo(() => items.reduce((sum, i) => sum + i.qty, 0), [items]);

  // Evaluated promo based on current cart
  const bestPromoMatch = useMemo(() => {
    return findBestCartPromo(activePromos, items);
  }, [activePromos, items]);

  const promoOffer = bestPromoMatch?.promo || null;
  const promoEvaluation = bestPromoMatch?.evaluation || null;
  const promoRewardItem = promoEvaluation?.qualifies ? promoEvaluation.rewardItem : null;

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch {
      // localStorage unavailable (iOS Private Browsing) or quota exceeded — cart stays in memory
    }
    trackCartChange(items, total, itemCount);
  }, [items, total, itemCount, trackCartChange]);

  const dismissUpsellPrompt = useCallback((markSessionDismissed = false) => {
    setUpsellPrompt(null);
    if (markSessionDismissed) {
      setUpsellSessionDismissed(true);
      try {
        sessionStorage.setItem(UPSELL_DISMISSED_KEY, '1');
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const addItem = useCallback((product, options = {}) => {
    const addQty = Math.max(1, Number(product?.qty || 1));
    setItems(prev => {
      const existing = prev.find(i => i.id === product.id);
      if (existing) {
        return prev.map(i => i.id === product.id ? { ...i, ...product, qty: i.qty + addQty } : i);
      }
      return [...prev, { ...product, qty: addQty }];
    });

    if (!options?.skipUpsellPrompt && isBukaRiceProduct(product) && !upsellSessionDismissed) {
      setUpsellPrompt({
        triggerProduct: product,
        openedAt: Date.now(),
      });
    }

    trackAddToCart({
      id: product.id,
      name: product.name,
      price: product.price,
      qty: addQty,
      category: product.category_id || product.category || '',
    });
  }, [upsellSessionDismissed]);

  const syncCartWithDbProducts = useCallback((dbProductsMap) => {
    if (!dbProductsMap || typeof dbProductsMap.get !== 'function') return;
    setItems(prev => {
      let changed = false;
      const next = prev.map(item => {
        const dbProd = dbProductsMap.get(String(item.id));
        if (!dbProd) return item;
        const hasDbPreorderFields = dbProd.preorder_enabled !== undefined && (dbProd.preorder_enabled || dbProd.preorder_release_date);
        const hasDbDispatchFields = dbProd.dispatch_surcharge_enabled !== undefined;
        const hasDbFreeShippingFields = dbProd.free_shipping !== undefined;
        const hasCorruptedName = typeof item.name === 'string' && item.name.includes('[object Object]');
        const hasDbPrice = !item.is_promo_reward && dbProd.price != null && Number.isFinite(Number(dbProd.price));
        const nextPrice = hasDbPrice ? Number(dbProd.price) : Number(item.price || 0);
        const hasPriceDrift = hasDbPrice && Number(item.price || 0) !== nextPrice;
        const nextCutoff = dbProd.same_day_cutoff ?? item.same_day_cutoff ?? null;
        const nextCategoryId = dbProd.category_id ?? item.category_id ?? null;
        const nextFreeShipping = hasDbFreeShippingFields ? Boolean(dbProd.free_shipping) : item.free_shipping;
        const nextFreeShippingMode = dbProd.free_shipping_zone_mode ?? item.free_shipping_zone_mode ?? 'all';
        const nextFreeShippingAreas = Array.isArray(dbProd.free_shipping_areas)
          ? dbProd.free_shipping_areas
          : (Array.isArray(item.free_shipping_areas) ? item.free_shipping_areas : []);
        const nextFreeShippingZoneIds = Array.isArray(dbProd.free_shipping_zone_ids)
          ? dbProd.free_shipping_zone_ids
          : (Array.isArray(item.free_shipping_zone_ids) ? item.free_shipping_zone_ids : []);
        const nextFreeShippingFeeOverrides = Array.isArray(dbProd.free_shipping_fee_overrides)
          ? dbProd.free_shipping_fee_overrides
          : (Array.isArray(item.free_shipping_fee_overrides) ? item.free_shipping_fee_overrides : []);
        const nextFreeShippingAllowMixedCart = hasDbFreeShippingFields
          ? Boolean(dbProd.free_shipping_allow_mixed_cart)
          : Boolean(item.free_shipping_allow_mixed_cart);

        if (
          !hasDbPreorderFields &&
          !hasDbDispatchFields &&
          !hasDbFreeShippingFields &&
          !hasCorruptedName &&
          !hasPriceDrift &&
          dbProd.same_day_cutoff === undefined &&
          dbProd.category_id === undefined
        ) {
          return item;
        }

        const nextPreorderEnabled = hasDbPreorderFields ? dbProd.preorder_enabled : item.preorder_enabled;
        const nextPreorderRelease = hasDbPreorderFields ? dbProd.preorder_release_date : item.preorder_release_date;
        const nextPreorderMode = hasDbPreorderFields ? dbProd.preorder_scheduling_mode : item.preorder_scheduling_mode;
        const nextPreorderMsg = hasDbPreorderFields ? dbProd.preorder_message : item.preorder_message;

        const repairedName = hasCorruptedName
          ? (dbProd.name || item.original_name || item.parent_name || item.name)
          : (!item.variant_label && !item.is_promo_reward && dbProd.name && dbProd.name !== item.name
            ? dbProd.name
            : item.name);

        const shouldUpdate =
          hasCorruptedName ||
          hasPriceDrift ||
          repairedName !== item.name ||
          item.same_day_cutoff !== nextCutoff ||
          item.category_id !== nextCategoryId ||
          (hasDbFreeShippingFields && (
            Boolean(item.free_shipping) !== Boolean(nextFreeShipping) ||
            (item.free_shipping_zone_mode || 'all') !== nextFreeShippingMode ||
            JSON.stringify(item.free_shipping_areas || []) !== JSON.stringify(nextFreeShippingAreas) ||
            JSON.stringify(item.free_shipping_zone_ids || []) !== JSON.stringify(nextFreeShippingZoneIds) ||
            JSON.stringify(item.free_shipping_fee_overrides || []) !== JSON.stringify(nextFreeShippingFeeOverrides) ||
            Boolean(item.free_shipping_allow_mixed_cart) !== nextFreeShippingAllowMixedCart
          )) ||
          item.preorder_enabled !== nextPreorderEnabled ||
          item.preorder_release_date !== nextPreorderRelease ||
          item.preorder_scheduling_mode !== nextPreorderMode ||
          item.preorder_message !== nextPreorderMsg ||
          (hasDbDispatchFields && item.dispatch_surcharge_enabled !== dbProd.dispatch_surcharge_enabled);
        if (!shouldUpdate) return item;
        changed = true;
        return {
          ...item,
          name: repairedName,
          price: nextPrice,
          same_day_cutoff: nextCutoff,
          category_id: nextCategoryId,
          free_shipping: nextFreeShipping,
          free_shipping_zone_mode: nextFreeShippingMode,
          free_shipping_areas: nextFreeShippingAreas,
          free_shipping_zone_ids: nextFreeShippingZoneIds,
          free_shipping_fee_overrides: nextFreeShippingFeeOverrides,
          free_shipping_allow_mixed_cart: nextFreeShippingAllowMixedCart,
          preorder_enabled: nextPreorderEnabled,
          preorder_open_at: dbProd.preorder_open_at ?? item.preorder_open_at,
          preorder_release_date: nextPreorderRelease,
          preorder_close_at: dbProd.preorder_close_at ?? item.preorder_close_at,
          preorder_status: dbProd.preorder_status ?? item.preorder_status,
          preorder_scheduling_mode: nextPreorderMode,
          preorder_max_capacity: dbProd.preorder_max_capacity ?? item.preorder_max_capacity,
          preorder_reserved_qty: dbProd.preorder_reserved_qty ?? item.preorder_reserved_qty,
          preorder_message: nextPreorderMsg,
          is_preorder: Boolean(nextPreorderEnabled || item.is_preorder),
          dispatch_surcharge_enabled: dbProd.dispatch_surcharge_enabled ?? item.dispatch_surcharge_enabled,
          dispatch_threshold_qty: dbProd.dispatch_threshold_qty ?? item.dispatch_threshold_qty,
          dispatch_threshold_unit: dbProd.dispatch_threshold_unit ?? item.dispatch_threshold_unit,
          dispatch_threshold_operator: dbProd.dispatch_threshold_operator ?? item.dispatch_threshold_operator,
          dispatch_fee_multiplier: dbProd.dispatch_fee_multiplier ?? item.dispatch_fee_multiplier,
          dispatch_fixed_surcharge: dbProd.dispatch_fixed_surcharge ?? item.dispatch_fixed_surcharge,
          dispatch_aggregation_mode: dbProd.dispatch_aggregation_mode ?? item.dispatch_aggregation_mode,
          dispatch_customer_message: dbProd.dispatch_customer_message ?? item.dispatch_customer_message,
        };
      });
      return changed ? next : prev;
    });
  }, []);

  const removeItem = useCallback((id) => {
    setItems(prev => prev.filter(i => i.id !== id));
  }, []);

  const updateQty = useCallback((id, qty) => {
    if (qty < 1) { setItems(prev => prev.filter(i => i.id !== id)); return; }
    setItems(prev => prev.map(i => i.id === id ? { ...i, qty } : i));
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  const value = useMemo(
    () => ({
      items,
      itemCount,
      total,
      addItem,
      removeItem,
      updateQty,
      clearCart,
      syncCartWithDbProducts,
      sessionId,
      promoteStage,
      captureContact,
      markConverted,
      activePromos,
      promosLoading,
      promoOffer,
      promoEvaluation,
      promoRewardItem,
      refreshPromos: loadPromos,
      upsellPrompt,
      dismissUpsellPrompt,
      upsellSessionDismissed,
    }),
    [
      items,
      itemCount,
      total,
      addItem,
      removeItem,
      updateQty,
      clearCart,
      syncCartWithDbProducts,
      sessionId,
      promoteStage,
      captureContact,
      markConverted,
      activePromos,
      promosLoading,
      promoOffer,
      promoEvaluation,
      promoRewardItem,
      loadPromos,
      upsellPrompt,
      dismissUpsellPrompt,
      upsellSessionDismissed,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
