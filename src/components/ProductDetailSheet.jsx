import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Calendar, Minus, Plus, Sparkles, X } from 'lucide-react';
import { DSDropdown } from './ui';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { formatVariantOrderItemName } from '../lib/productVariants';
import { getPreorderState, formatReleaseDate } from '../lib/preorderUtils';
import { getCutoffState, formatCutoffTime } from '../lib/deliveryCutoff';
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

export default function ProductDetailSheet({ product, isOpen, onClose }) {
  const dialogRef = useRef(null);
  const { addItem } = useCart();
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
  const [showPrefs, setShowPrefs] = useState(false);

  const sheetKey = isOpen ? (product?.id ?? null) : null;
  const preferred = variants.find((v) => String(v.id) === String(product?.default_sku_id ?? product?.id));
  const firstActive = (preferred && preferred.is_active !== false ? preferred : null)
    || variants.find((v) => v.is_active !== false && Number(v.stock ?? 0) > 0)
    || variants[0];
  const selectedId = selectedState.key === sheetKey ? selectedState.id : (firstActive?.id ?? null);
  const quantity = quantityState.key === sheetKey ? quantityState.qty : 1;
  const customerNote = noteState.key === sheetKey ? noteState.note : '';

  const setSelectedId = (id) => setSelectedState({ key: sheetKey, id });
  const setQuantity = (updater) =>
    setQuantityState((prev) => {
      const curr = prev.key === sheetKey ? prev.qty : 1;
      const next = typeof updater === 'function' ? updater(curr) : updater;
      return { key: sheetKey, qty: Math.max(1, next) };
    });
  const setCustomerNote = (note) => setNoteState({ key: sheetKey, note });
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

  const commitAdd = () => {
    if (!activeVariant || isDisabled) return;
    const displayName = activeVariant.variant_label
      ? formatVariantOrderItemName(
          product?.parent_name || activeVariant?.parent_name || product?.name,
          activeVariant.variant_label,
          activeVariant.original_name || activeVariant.name
        )
      : activeVariant.original_name || activeVariant.name || product?.name;

    addItem({
      ...activeVariant,
      id: activeVariant.id,
      name: displayName,
      qty: quantity,
      category_id: activeVariant?.category_id ?? product?.category_id,
      image: activeVariant.image || product?.image,
      is_mock: isMock,
      is_preorder: isPreorder,
      customer_preferences: customerNote ? `${spiceLevel} — ${customerNote}` : spiceLevel,
    });
    showToast('Added to Bag', `${quantity}× ${displayName} added to your cart.`, 'success');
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
              {isDisabled ? 'Unavailable' : `Add ${fmtCta(totalPrice)}`}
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
