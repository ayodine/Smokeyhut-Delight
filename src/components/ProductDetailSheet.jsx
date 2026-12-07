import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Calendar, Minus, Plus, Sparkles, Utensils, X } from 'lucide-react';
import { DSDropdown } from './ui';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { formatVariantOrderItemName } from '../lib/productVariants';
import { getPreorderState, formatReleaseDate } from '../lib/preorderUtils';
import { getCutoffState, formatCutoffTime } from '../lib/deliveryCutoff';
import { getBukaRiceUpsellSuggestions, isBukaRiceProduct } from '../lib/mealUpsells';
import { useUpsellCatalog } from '../hooks/useUpsellCatalog';
import SameDayCutoffModal from './SameDayCutoffModal';
import { ProductImageBadges } from '../lib/productBadges';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();
const fmtCta = (n) =>
  '₦' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function getUnitSuffix(product) {
  const unit = String(product?.unit || '').trim();
  if (unit) return unit;
  const cat = String(product?.category_id || '').toLowerCase();
  if (cat === 'combo') return 'Pack';
  if (cat === 'foods' || cat === 'rice') return 'Bowl';
  return 'Pcs';
}

export default function ProductDetailSheet({ product, isOpen, onClose, catalogProducts = null }) {
  const dialogRef = useRef(null);
  const { addItem, items: cartItems } = useCart();
  const { showToast } = useToast();

  const variants = useMemo(
    () =>
      Array.isArray(product?.variants) && product.variants.length > 0
        ? product.variants
        : product
          ? [product]
          : [],
    [product]
  );

  const [selectedState, setSelectedState] = useState({ key: null, id: null });
  const [quantityState, setQuantityState] = useState({ key: null, qty: 1 });
  const [spiceLevel, setSpiceLevel] = useState('Signature Smokey (Standard)');
  const [noteState, setNoteState] = useState({ key: null, note: '' });
  const [addonState, setAddonState] = useState({ key: null, qtys: {} });
  const [showPrefs, setShowPrefs] = useState(false);

  const sheetKey = isOpen ? (product?.id ?? null) : null;
  const preferred = variants.find((v) => String(v.id) === String(product?.default_sku_id ?? product?.id));
  const firstActive = (preferred && preferred.is_active !== false ? preferred : null)
    || variants.find((v) => v.is_active !== false && Number(v.stock ?? 0) > 0)
    || variants[0];
  const selectedId = selectedState.key === sheetKey ? selectedState.id : (firstActive?.id ?? null);
  const quantity = quantityState.key === sheetKey ? quantityState.qty : 1;
  const customerNote = noteState.key === sheetKey ? noteState.note : '';
  const addonQtys = useMemo(
    () => (addonState.key === sheetKey ? addonState.qtys : {}),
    [addonState, sheetKey],
  );

  const setSelectedId = (id) => setSelectedState({ key: sheetKey, id });
  const setQuantity = (updater) =>
    setQuantityState((prev) => {
      const curr = prev.key === sheetKey ? prev.qty : 1;
      const next = typeof updater === 'function' ? updater(curr) : updater;
      return { key: sheetKey, qty: Math.max(1, next) };
    });
  const setCustomerNote = (note) => setNoteState({ key: sheetKey, note });
  const setAddonQty = (addonId, nextQty) => {
    setAddonState((prev) => {
      const base = prev.key === sheetKey ? { ...prev.qtys } : {};
      if (nextQty <= 0) {
        delete base[String(addonId)];
      } else {
        base[String(addonId)] = nextQty;
      }
      return { key: sheetKey, qtys: base };
    });
  };
  const [cutoffConfirmOpen, setCutoffConfirmOpen] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (isOpen && product) {
      if (!el.open && typeof el.showModal === 'function') {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }, [isOpen, product]);

  useEffect(() => {
    if (!isOpen || !product || typeof document === 'undefined') return undefined;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [isOpen, product]);

  const handleBackdropClick = (e) => {
    const el = dialogRef.current;
    if (!el || 'closedBy' in HTMLDialogElement.prototype) return;
    const rect = el.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
      el.close();
    }
  };

  const activeVariant = useMemo(
    () => variants.find((v) => String(v.id) === String(selectedId)) || variants[0] || product,
    [variants, selectedId, product]
  );

  const preorderInfo = activeVariant ? getPreorderState(activeVariant) : null;
  const isPreorder = Boolean(preorderInfo?.isPreorderActive);
  const isPreorderClosed = Boolean(preorderInfo?.isPreorderEnabled && ['closed', 'completed', 'capacity_reached'].includes(preorderInfo.windowState));
  const isMock = Boolean(product?.is_mock || activeVariant?.is_mock);
  const outOfStock = !preorderInfo?.isPreorderEnabled && Number(activeVariant?.stock ?? 0) <= 0;
  const isDisabled = activeVariant?.is_active === false || outOfStock || isPreorderClosed;
  const cutoffInfo = activeVariant ? getCutoffState(activeVariant) : { isPastCutoff: false, cutoffLabel: '' };
  const pastCutoff = Boolean(cutoffInfo.isPastCutoff);

  const unitPrice = Number(activeVariant?.price ?? product?.price ?? 0);
  const totalPrice = unitPrice * quantity;
  const unitSuffix = getUnitSuffix(product);

  const isBukaRice = isBukaRiceProduct(activeVariant || product);
  const resolvedCatalog = useUpsellCatalog(Boolean(isOpen && isBukaRice), catalogProducts);
  const upsell = useMemo(
    () =>
      getBukaRiceUpsellSuggestions({
        triggerProduct: activeVariant || product,
        cartItems,
        catalogProducts: resolvedCatalog,
        limit: 5,
        excludeInCart: false,
      }),
    [activeVariant, product, cartItems, resolvedCatalog],
  );

  const selectedAddons = useMemo(
    () =>
      (upsell.suggestions || [])
        .map((s) => ({ suggestion: s, qty: Number(addonQtys[String(s.id)] || 0) }))
        .filter((entry) => entry.qty > 0),
    [upsell.suggestions, addonQtys],
  );
  const addonsCount = selectedAddons.reduce((sum, entry) => sum + entry.qty, 0);
  const addonsTotal = selectedAddons.reduce((sum, entry) => sum + entry.suggestion.price * entry.qty, 0);
  const totalItemsCount = quantity + addonsCount;
  const grandTotal = totalPrice + addonsTotal;

  const commitAdd = () => {
    if (!activeVariant || isDisabled) return;
    const displayName = activeVariant.variant_label
      ? formatVariantOrderItemName(
          product?.parent_name || activeVariant?.parent_name || product?.name,
          activeVariant.variant_label,
          activeVariant.original_name || activeVariant.name
        )
      : activeVariant.original_name || activeVariant.name || product?.name;

    addItem(
      {
        ...activeVariant,
        id: activeVariant.id,
        name: displayName,
        qty: quantity,
        category_id: activeVariant?.category_id ?? product?.category_id,
        image: activeVariant.image || product?.image,
        is_mock: isMock,
        is_preorder: isPreorder,
        customer_preferences: customerNote ? `${spiceLevel} — ${customerNote}` : spiceLevel,
      },
      { skipUpsellPrompt: true },
    );

    selectedAddons.forEach(({ suggestion, qty: addonQty }) => {
      const raw = suggestion.rawProduct || {};
      addItem(
        {
          ...raw,
          id: suggestion.id,
          name: suggestion.name,
          price: suggestion.price,
          qty: addonQty,
          category_id: suggestion.category_id,
          image: suggestion.image,
          unit: suggestion.unit,
          is_mock: Boolean(raw.is_mock),
          is_preorder: Boolean(raw.preorder_enabled),
        },
        { skipUpsellPrompt: true },
      );
    });

    if (addonsCount > 0) {
      showToast(
        'Added to Bag',
        `${quantity}× ${displayName} + ${addonsCount} pairing${addonsCount === 1 ? '' : 's'} added to your cart.`,
        'success',
      );
    } else {
      showToast('Added to Bag', `${quantity}× ${displayName} added to your cart.`, 'success');
    }
    setCutoffConfirmOpen(false);
    dialogRef.current?.close();
  };

  const handleAdd = () => {
    if (!activeVariant || isDisabled) return;
    commitAdd();
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="product-detail-sheet-title"
      className="fig67-detail-sheet fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-[440px] max-h-[90dvh] hidden open:flex flex-col bg-white rounded-t-[24px] p-0 border-0 shadow-[0_-12px_40px_rgba(0,0,0,0.18)] backdrop:bg-black/45 overflow-hidden overscroll-contain"
      onClose={onClose}
      onClick={handleBackdropClick}
    >
      {product && (
        <div className="flex flex-col min-h-0 max-h-[90dvh] font-[family-name:var(--font-body)]">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-[20px] pt-[20px] pb-2 flex flex-col gap-[16px]">
          {/* Hero Image + Close Button (Figma 85:9576) */}
          <div className="relative w-full h-[219px] rounded-[12px] overflow-hidden bg-[#f5f5f4] shrink-0">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close product options"
              className="absolute right-[12px] top-[12px] w-[32px] h-[32px] rounded-full bg-white border-0 shadow-[0_2px_8px_rgba(0,0,0,0.12)] inline-flex items-center justify-center cursor-pointer z-10 text-[#1c1917] outline-none focus-visible:ring-2 focus-visible:ring-[#c31c1a] active:scale-95 transition-transform"
            >
              <X size={17} strokeWidth={2} aria-hidden="true" />
            </button>
            {(activeVariant?.image || product.image) ? (
              <img
                src={activeVariant?.image || product.image}
                alt={product.name}
                loading="lazy"
                fetchPriority="low"
                className="w-full h-full object-cover block"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[#a8a29e] text-sm">
                No image
              </div>
            )}
            <ProductImageBadges product={product} activeItem={activeVariant} size="hero" />
          </div>

          {/* Badges when applicable */}
          {(isMock || preorderInfo?.isPreorderEnabled || (product.collection_tags || []).includes('grill-specials')) && (
            <div className="flex flex-wrap gap-1.5">
              {isMock && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#fef3c7] text-[#92400e]">
                  <Sparkles size={11} aria-hidden="true" /> Preview • Coming Soon
                </span>
              )}
              {preorderInfo?.isPreorderEnabled && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#fef3c7] text-[#92400e]">
                  <Calendar size={11} aria-hidden="true" />
                  Pre-order{preorderInfo.releaseDate ? ` · Available ${formatReleaseDate(preorderInfo.releaseDate)}` : ''}
                </span>
              )}
              {(product.collection_tags || []).includes('grill-specials') && (
                <span className="inline-flex items-center text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#ffefe9] text-[var(--ds-red-600)]">
                  Grill Special
                </span>
              )}
            </div>
          )}

          {/* Title & Price Stack (Figma 85:9659) */}
          <div className="flex flex-col gap-[10px]">
            <h2
              id="product-detail-sheet-title"
              className="m-0 font-[family-name:var(--font-body)] font-normal text-[18px] leading-[1.2] tracking-[-0.04em] text-[#57534e]"
            >
              {activeVariant?.original_name || product.name}
            </h2>
            <p className="m-0 font-[family-name:var(--font-body)] font-semibold text-[16px] leading-[1.2] tracking-[-0.03em] text-[#1c1917]">
              {fmt(unitPrice)} / {unitSuffix}
            </p>
          </div>

          {/* Cutoff Notice (Before & After Cutoff) */}
          {cutoffInfo?.hasCutoff && (
            <div
              className={`p-2.5 rounded-[8px] border text-[12px] flex items-start gap-2 ${
                pastCutoff
                  ? 'bg-[#fff7ed] border-[#fed7aa] text-[#9a3412]'
                  : 'bg-[#f5f5f4] border-[#e7e5e4] text-[#44403c]'
              }`}
            >
              <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {pastCutoff
                  ? `Same-day closed at ${cutoffInfo.cutoffLabel || formatCutoffTime('15:00')}. Available for next-day delivery.`
                  : `Order before ${cutoffInfo.cutoffLabel || formatCutoffTime('15:00')} for same-day delivery.`}
              </span>
            </div>
          )}

          {/* Selection Options & Note Pill (Figma 85:9675) */}
          <div className="flex flex-col gap-[8px]">
            {(variants.length > 1 || activeVariant?.variant_label) && (
              <>
                <span className="px-[4px] font-[family-name:var(--font-body)] font-medium text-[12px] leading-[1.2] tracking-[-0.02em] text-[#a8a29e]">
                  Selection Options
                </span>
                <div
                  role="radiogroup"
                  aria-label="Selection Options"
                  className="flex items-center gap-[6px] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  {variants.map((v) => {
                    const checked = String(v.id) === String(activeVariant?.id);
                    const soldOut = Number(v.stock ?? 0) <= 0 && !v.preorder_enabled;
                    const thumbSrc = v.image || product.image;
                    const optionLabel = v.variant_label || v.short_label || v.name;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        aria-label={optionLabel}
                        disabled={soldOut}
                        onClick={() => setSelectedId(v.id)}
                        className={`p-[2px] rounded-[16px] border-[1.82px] bg-white shrink-0 cursor-pointer active:scale-[0.97] transition-all duration-150 ${
                          checked ? 'border-[#c41b1a]' : 'border-[#d4d4d4]'
                        } ${soldOut ? 'opacity-45 cursor-not-allowed' : ''}`}
                      >
                        <div className="w-[84px] h-[80px] rounded-[14px] overflow-hidden bg-[#f5f5f4]">
                          {thumbSrc ? (
                            <img
                              src={thumbSrc}
                              alt={optionLabel}
                              className="w-full h-full object-cover block"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[10px] text-[#78716c] px-1 text-center">
                              {optionLabel}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <span className="px-[4px] font-[family-name:var(--font-body)] font-semibold text-[16px] leading-[1.2] tracking-[-0.02em] text-[#c31c1a]">
                  {activeVariant?.variant_label || activeVariant?.short_label || activeVariant?.name}
                </span>
              </>
            )}

            {/* Add note or preference Pill (Figma 85:9576) */}
            <button
              type="button"
              onClick={() => setShowPrefs((p) => !p)}
              aria-expanded={showPrefs}
              className="inline-flex items-center gap-[8px] self-start rounded-full border-[1.23px] border-[#e7e5e4] bg-white px-[12px] py-[8px] font-[family-name:var(--font-body)] font-medium text-[12px] leading-[1.2] tracking-[-0.04em] text-[#313131] cursor-pointer active:scale-[0.98] transition-all duration-150"
            >
              <Plus size={12} strokeWidth={2.2} className="text-[#44403c] shrink-0" aria-hidden="true" />
              <span>{showPrefs ? 'Hide note or preference' : 'Add note or preference'}</span>
            </button>

            {showPrefs && (
              <div className="mt-1 flex flex-col gap-2">
                <DSDropdown
                  id="product-spice-level"
                  placeholder="Select spice level"
                  options={['Signature Smokey (Standard)', 'Mild Pepper', 'Extra Spicy']}
                  value={spiceLevel}
                  onChange={setSpiceLevel}
                  menuPlacement="top"
                  triggerClassName="!h-[44px] !min-h-[44px] !rounded-[8px] !bg-[#f5f5f4] !border !border-[#e7e5e4] !text-[13px]"
                />
                <input
                  type="text"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Optional note, for example: cut into 4 pieces"
                  className="w-full h-10 rounded-[8px] border border-[#e7e5e4] bg-[#f5f5f4] px-[16px] text-[13px] text-[#1c1917] placeholder:text-[#a8a29e] outline-none"
                />
              </div>
            )}

            {/* Buka Rice Upsell Pairings (Clean Hairline Rows) */}
            {isBukaRice && upsell.shouldShow && (
              <div
                data-testid="buka-rice-detail-upsell"
                className="mt-2 pt-3.5 border-t border-[#eceae6] flex flex-col gap-1.5"
              >
                <div className="flex flex-col gap-0.5 pb-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-[family-name:var(--font-heading)] font-bold text-[15px] tracking-[-0.02em] text-[#1c1917]">
                      {upsell.heading}
                    </span>
                    {upsell.keepsFreeDelivery && (
                      <span className="text-[11px] font-medium text-[#15803d] whitespace-nowrap">
                        Free delivery applies
                      </span>
                    )}
                  </div>
                  <span className="text-[12px] text-[#78716c] leading-[1.35]">
                    {upsell.subtitle}
                  </span>
                </div>

                <div className="divide-y divide-[#eceae6]">
                  {upsell.suggestions.map((item) => {
                    const selectedQty = Number(addonQtys[String(item.id)] || 0);
                    const title = item.displayTitle || item.name;
                    return (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.name}
                              className={`w-[52px] h-[52px] rounded-[10px] object-cover shrink-0 bg-[#f5f5f4] ${
                                selectedQty > 0 ? 'ring-2 ring-[#c31c1a]/25' : ''
                              }`}
                            />
                          ) : (
                            <div className="w-[52px] h-[52px] rounded-[10px] bg-[#f5f5f4] flex items-center justify-center shrink-0 text-[#a8a29e]">
                              <Utensils size={16} aria-hidden="true" />
                            </div>
                          )}
                          <div className="min-w-0 flex flex-col gap-0.5">
                            <span className="text-[14px] font-medium text-[#1c1917] leading-[1.25] line-clamp-2">
                              {title}
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap text-[12px] text-[#78716c]">
                              <span className="text-[13px] font-semibold text-[#1c1917] tabular-nums">
                                +{fmt(item.price)}
                              </span>
                              {item.variantNote && (
                                <span>· {item.variantNote}</span>
                              )}
                              {item.isHeroPick && (
                                <span className="font-semibold text-[#c31c1a]">
                                  · Popular
                                </span>
                              )}
                              {item.isPastCutoff && (
                                <span className="font-medium text-[#9a3412]">
                                  · Next-day
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {selectedQty > 0 ? (
                          <div className="h-[34px] rounded-full bg-[#c31c1a] text-white px-2 flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setAddonQty(item.id, selectedQty - 1)}
                              aria-label={`Remove ${item.name} add-on`}
                              className="w-5 h-5 border-0 bg-transparent inline-flex items-center justify-center text-white cursor-pointer"
                            >
                              <Minus size={12} strokeWidth={2.5} />
                            </button>
                            <span className="text-[12px] font-bold text-white min-w-[14px] text-center tabular-nums">
                              {selectedQty}
                            </span>
                            <button
                              type="button"
                              onClick={() => setAddonQty(item.id, selectedQty + 1)}
                              aria-label={`Add another ${item.name}`}
                              className="w-5 h-5 border-0 bg-transparent inline-flex items-center justify-center text-white cursor-pointer"
                            >
                              <Plus size={12} strokeWidth={2.5} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAddonQty(item.id, 1)}
                            aria-label={`Add ${item.name}`}
                            className="w-[34px] h-[34px] rounded-full border border-[#d6d3d1] bg-white text-[#1c1917] inline-flex items-center justify-center cursor-pointer hover:border-[#c31c1a] hover:text-[#c31c1a] active:scale-95 transition-all shrink-0"
                          >
                            <Plus size={15} strokeWidth={2.2} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          </div>

          {/* Pinned Bottom Action Row: Quantity Stepper + Add CTA (Figma 85:9576) */}
          <div className="shrink-0 px-[20px] pt-[12px] pb-[max(28px,env(safe-area-inset-bottom))] bg-white flex items-center gap-[8px] w-full">
            <div
              className="w-[124px] h-[54px] rounded-[8px] border-[0.85px] border-[#c31c1a] px-[12px] py-[10px] flex items-center justify-between shrink-0 bg-white"
              role="group"
              aria-label="Quantity"
            >
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1 || isDisabled}
                aria-label="Decrease quantity"
                className="w-7 h-7 border-0 bg-transparent inline-flex items-center justify-center text-[#313131] cursor-pointer disabled:opacity-40"
              >
                <Minus size={14} strokeWidth={2.2} />
              </button>
              <span className="font-[family-name:var(--font-body)] font-semibold text-[16px] tracking-[-0.04em] text-[#313131] select-none">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                disabled={isDisabled}
                aria-label="Increase quantity"
                className="w-7 h-7 border-0 bg-transparent inline-flex items-center justify-center text-[#313131] cursor-pointer disabled:opacity-40"
              >
                <Plus size={14} strokeWidth={2.2} />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAdd}
              disabled={isDisabled}
              className="flex-1 h-[54px] rounded-[8px] bg-[#c31c1a] text-white font-[family-name:var(--font-body)] font-medium text-[16px] tracking-[-0.03em] flex items-center justify-center border-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isDisabled
                ? 'Unavailable'
                : addonsCount > 0
                  ? `Add ${totalItemsCount} items · ${fmtCta(grandTotal)}`
                  : `Add ${fmtCta(totalPrice)}`}
            </button>
          </div>
        </div>
      )}
      <SameDayCutoffModal
        isOpen={cutoffConfirmOpen}
        product={activeVariant}
        onConfirm={commitAdd}
        onClose={() => setCutoffConfirmOpen(false)}
      />
    </dialog>
  );
}
