import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Minus, Plus, Utensils, X } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useUpsellCatalog } from '../hooks/useUpsellCatalog';
import { getBukaRiceUpsellSuggestions } from '../lib/mealUpsells';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

export default function MealUpsellSheet({ isDesktop = false, blocked = false, catalogProducts = null }) {
  const dialogRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { items, total, addItem, updateQty, upsellPrompt, dismissUpsellPrompt } = useCart();
  const { showToast } = useToast();

  const [sessionState, setSessionState] = useState({ openedAt: null, addedCount: 0 });
  const currentOpenedAt = upsellPrompt?.openedAt ?? null;
  const addedInSheetCount = sessionState.openedAt === currentOpenedAt ? sessionState.addedCount : 0;

  const isSuppressedRoute =
    location.pathname.startsWith('/cart') ||
    location.pathname.startsWith('/checkout') ||
    location.pathname.startsWith('/payment');

  const resolvedCatalog = useUpsellCatalog(Boolean(upsellPrompt), catalogProducts);

  const upsell = useMemo(
    () =>
      getBukaRiceUpsellSuggestions({
        triggerProduct: upsellPrompt?.triggerProduct,
        cartItems: items,
        catalogProducts: resolvedCatalog,
        limit: 6,
        excludeInCart: false,
      }),
    [upsellPrompt, items, resolvedCatalog],
  );

  const cartItemById = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      map.set(String(item.id), item);
    }
    return map;
  }, [items]);

  const hasAnyMissingSuggestion = useMemo(
    () => upsell.suggestions.some((s) => !cartItemById.has(String(s.id))),
    [upsell.suggestions, cartItemById],
  );

  const shouldShowSheet =
    Boolean(upsellPrompt) &&
    !blocked &&
    !isSuppressedRoute &&
    upsell.shouldShow &&
    (hasAnyMissingSuggestion || addedInSheetCount > 0);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (shouldShowSheet) {
      if (!el.open && typeof el.showModal === 'function') {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }, [shouldShowSheet]);

  useEffect(() => {
    if (!shouldShowSheet || typeof document === 'undefined') return undefined;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [shouldShowSheet]);

  const handleClose = () => {
    dismissUpsellPrompt(addedInSheetCount === 0);
  };

  const handleBackdropClick = (e) => {
    const el = dialogRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
      handleClose();
    }
  };

  const handleAddSuggestion = (suggestion) => {
    const raw = suggestion.rawProduct || {};
    addItem(
      {
        ...raw,
        id: suggestion.id,
        name: suggestion.name,
        price: suggestion.price,
        qty: 1,
        category_id: suggestion.category_id,
        image: suggestion.image,
        unit: suggestion.unit,
        is_mock: Boolean(raw.is_mock),
        is_preorder: Boolean(raw.preorder_enabled),
      },
      { skipUpsellPrompt: true },
    );
    setSessionState((prev) => ({
      openedAt: currentOpenedAt,
      addedCount: (prev.openedAt === currentOpenedAt ? prev.addedCount : 0) + 1,
    }));
    showToast('Added Pairing', `${suggestion.name} added to your bag.`, 'success');
  };

  const handleGoToCart = () => {
    dismissUpsellPrompt(false);
    navigate(isDesktop ? '/checkout' : '/cart');
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="meal-upsell-sheet-title"
      data-testid="meal-upsell-sheet"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={handleBackdropClick}
      className={
        isDesktop
          ? 'm-auto w-full max-w-[600px] max-h-[85dvh] hidden open:flex flex-col bg-white rounded-[24px] p-0 border-0 shadow-[0_24px_60px_rgba(0,0,0,0.24)] backdrop:bg-black/50 overflow-hidden overscroll-contain'
          : 'fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-[440px] max-h-[82dvh] hidden open:flex flex-col bg-white rounded-t-[24px] p-0 border-0 shadow-[0_-12px_40px_rgba(0,0,0,0.2)] backdrop:bg-black/50 overflow-hidden overscroll-contain'
      }
    >
      {shouldShowSheet && (
        <div className="flex flex-col min-h-0 max-h-[85dvh] font-[family-name:var(--font-body)]">
          {!isDesktop && (
            <div className="w-9 h-1 rounded-full bg-[#e7e5e4] mx-auto mt-2.5 mb-1 shrink-0" aria-hidden="true" />
          )}

          {/* Clean Compact Header */}
          <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-3 flex items-start justify-between gap-3 shrink-0">
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#15803d] flex-wrap">
                <CheckCircle2 size={14} className="shrink-0" aria-hidden="true" />
                <span>Added to bag</span>
                {upsell.keepsFreeDelivery && (
                  <span className="text-[#78716c] font-normal whitespace-nowrap">
                    · Free delivery applies
                  </span>
                )}
              </div>
              <h2
                id="meal-upsell-sheet-title"
                className="m-0 font-[family-name:var(--font-heading)] font-bold text-[20px] leading-[1.2] tracking-[-0.025em] text-[#1c1917]"
              >
                {upsell.heading}
              </h2>
              <p className="m-0 text-[13px] leading-[1.35] text-[#78716c]">
                {upsell.subtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close pairing suggestions"
              className="w-8 h-8 rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center text-[#1c1917] cursor-pointer shrink-0 hover:bg-[#e7e5e4] transition-colors"
            >
              <X size={16} strokeWidth={2.2} />
            </button>
          </div>

          {/* Suggestions: Swipeable Cards on Mobile / 3-Col Photo Grid on Desktop */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 pt-1 pb-4">
            <div
              className={
                isDesktop
                  ? 'grid grid-cols-3 gap-4'
                  : '-mx-5 px-5 flex items-stretch gap-3 overflow-x-auto pb-1 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
              }
            >
              {upsell.suggestions.map((suggestion) => {
                const inCartItem = cartItemById.get(String(suggestion.id));
                const qtyInCart = Number(inCartItem?.qty || 0);
                const title = suggestion.displayTitle || suggestion.name;

                return (
                  <article
                    key={suggestion.id}
                    className={
                      isDesktop
                        ? 'group flex flex-col'
                        : 'w-[144px] shrink-0 snap-start flex flex-col'
                    }
                  >
                    <div
                      className={`relative w-full rounded-[14px] overflow-hidden bg-[#f5f5f4] shrink-0 ${
                        isDesktop ? 'aspect-[4/3]' : 'h-[120px]'
                      } ${qtyInCart > 0 ? 'ring-2 ring-[#c31c1a]/30' : ''}`}
                    >
                      {suggestion.image ? (
                        <img
                          src={suggestion.image}
                          alt={suggestion.name}
                          className={`w-full h-full object-cover block ${
                            isDesktop ? 'group-hover:scale-[1.03] transition-transform duration-300' : ''
                          }`}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#a8a29e]">
                          <Utensils size={22} aria-hidden="true" />
                        </div>
                      )}

                      {qtyInCart > 0 ? (
                        <div
                          className="absolute bottom-2 right-2 h-[32px] rounded-full bg-[#c31c1a] text-white shadow-[0_4px_12px_rgba(195,28,26,0.3)] px-1.5 inline-flex items-center gap-1"
                        >
                          <button
                            type="button"
                            onClick={() => updateQty(suggestion.id, qtyInCart - 1)}
                            aria-label={`Decrease ${suggestion.name}`}
                            className="w-5 h-5 rounded-full border-0 bg-transparent text-white inline-flex items-center justify-center cursor-pointer p-0"
                          >
                            <Minus size={12} strokeWidth={2.5} />
                          </button>
                          <span className="text-[12px] font-bold min-w-[14px] text-center tabular-nums">
                            {qtyInCart}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(suggestion.id, qtyInCart + 1)}
                            aria-label={`Increase ${suggestion.name}`}
                            className="w-5 h-5 rounded-full border-0 bg-transparent text-white inline-flex items-center justify-center cursor-pointer p-0"
                          >
                            <Plus size={12} strokeWidth={2.5} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleAddSuggestion(suggestion)}
                          aria-label={`Add ${suggestion.name}`}
                          className="absolute bottom-2 right-2 w-[36px] h-[36px] sm:w-[34px] sm:h-[34px] rounded-full bg-white text-[#1c1917] border-0 ring-1 ring-black/10 shadow-[0_2px_8px_rgba(0,0,0,0.18)] inline-flex items-center justify-center cursor-pointer hover:bg-[#c31c1a] hover:text-white active:scale-95 transition-all"
                        >
                          <Plus size={16} strokeWidth={2.4} />
                        </button>
                      )}
                    </div>

                    <div className="pt-2 flex-1 flex flex-col gap-0.5">
                      <span className="text-[13.5px] font-medium leading-[1.25] tracking-[-0.015em] text-[#1c1917] line-clamp-2">
                        {title}
                      </span>
                      {suggestion.variantNote && (
                        <span className="text-[11.5px] leading-tight text-[#78716c] truncate">
                          {suggestion.variantNote}
                        </span>
                      )}
                      <div className="mt-auto pt-1 flex items-center gap-1.5">
                        <span className="text-[14px] font-bold text-[#1c1917] tabular-nums">
                          {fmt(suggestion.price)}
                        </span>
                        {suggestion.isPastCutoff && (
                          <span className="text-[10.5px] font-medium text-[#9a3412]">
                            · Next-day
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Minimal Sticky Footer */}
          <div
            className={
              isDesktop
                ? 'px-6 py-3.5 border-t border-[#eceae6] bg-white flex items-center justify-end gap-3 shrink-0'
                : 'px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))] border-t border-[#eceae6] bg-white flex items-center gap-3 shrink-0'
            }
          >
            <button
              type="button"
              onClick={handleClose}
              className={
                isDesktop
                  ? 'h-[44px] px-5 rounded-[12px] border border-[#e7e5e4] bg-white text-[#57534e] text-[14px] font-medium cursor-pointer hover:bg-[#fafaf9] shrink-0'
                  : 'h-[48px] px-4 rounded-[12px] border border-[#e7e5e4] bg-white text-[#57534e] text-[14px] font-medium cursor-pointer hover:bg-[#fafaf9] shrink-0'
              }
            >
              Not now
            </button>
            <button
              type="button"
              onClick={handleGoToCart}
              className={
                isDesktop
                  ? 'min-w-[230px] h-[44px] px-6 rounded-[12px] border-0 bg-[#c31c1a] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-[#a81716] shrink-0'
                  : 'flex-1 h-[48px] px-4 rounded-[12px] border-0 bg-[#c31c1a] text-white text-[14.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-[#a81716]'
              }
            >
              <span>{isDesktop ? 'Checkout' : 'View Cart'} · {fmt(total)}</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
