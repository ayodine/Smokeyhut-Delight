import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Utensils } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useUpsellCatalog } from '../hooks/useUpsellCatalog';
import { getCartUpsellSuggestions, isBukaRiceProduct } from '../lib/mealUpsells';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

export default function CartUpsellRail({ variant = 'cart', catalogProducts = null }) {
  const scrollRef = useRef(null);
  const { items, addItem } = useCart();
  const { showToast } = useToast();
  const [scrollState, setScrollState] = useState({ canLeft: false, canRight: false });

  const hasBukaRice = useMemo(() => (items || []).some(isBukaRiceProduct), [items]);
  const resolvedCatalog = useUpsellCatalog(hasBukaRice, catalogProducts);

  const upsell = useMemo(
    () =>
      getCartUpsellSuggestions({
        cartItems: items,
        catalogProducts: resolvedCatalog,
        limit: 6,
      }),
    [items, resolvedCatalog],
  );

  const measureScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const canLeft = el.scrollLeft > 4;
    const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setScrollState((prev) =>
      prev.canLeft === canLeft && prev.canRight === canRight ? prev : { canLeft, canRight },
    );
  }, []);

  useEffect(() => {
    if (!upsell.shouldShow) return undefined;
    const el = scrollRef.current;
    if (!el) return undefined;

    const rafId = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(measureScroll)
      : null;

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measureScroll);
      ro.observe(el);
    }

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      ro?.disconnect();
    };
  }, [upsell.shouldShow, upsell.suggestions.length, measureScroll]);

  if (!upsell.shouldShow) return null;

  const isSidebar = variant === 'sidebar';
  const isCart = variant === 'cart';

  const handleQuickAdd = (suggestion) => {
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
    showToast('Added Pairing', `${suggestion.name} added to your bag.`, 'success');
  };

  const scrollByAmount = (delta) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const cardWidthClass = isSidebar
    ? 'w-[132px]'
    : variant === 'checkout'
      ? 'w-[136px] sm:w-[148px]'
      : 'w-[126px]';

  const photoHeightClass = variant === 'checkout' ? 'h-[112px]' : 'h-[108px]';

  return (
    <div
      role="region"
      aria-label={upsell.heading}
      data-testid={`cart-upsell-rail-${variant}`}
      className={
        isSidebar
          ? 'mx-4 mt-4 pt-4 pb-0 px-0 border-t border-[#eceae6] flex flex-col gap-3'
          : 'pt-4 pb-0 px-0 border-t border-[#eceae6] flex flex-col gap-3'
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h3 className="m-0 font-[family-name:var(--font-heading)] font-bold text-[15px] leading-tight tracking-[-0.02em] text-[#1c1917]">
            {upsell.heading}
          </h3>
          <p className="m-0 text-[12px] leading-[1.35] text-[#78716c]">
            {upsell.subtitle}
            {upsell.keepsFreeDelivery && (
              <span className="text-[#15803d] font-medium whitespace-nowrap">
                {' '}· Free delivery applies
              </span>
            )}
          </p>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 self-center shrink-0">
          <button
            type="button"
            disabled={!scrollState.canLeft}
            onClick={() => scrollByAmount(-260)}
            aria-label="Scroll pairings left"
            className="w-7 h-7 rounded-full border border-[#e7e5e4] bg-white text-[#57534e] inline-flex items-center justify-center cursor-pointer hover:border-[#1c1917] hover:text-[#1c1917] disabled:opacity-30 disabled:cursor-default disabled:hover:border-[#e7e5e4] disabled:hover:text-[#57534e] transition-colors"
          >
            <ChevronLeft size={14} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            disabled={!scrollState.canRight}
            onClick={() => scrollByAmount(260)}
            aria-label="Scroll pairings right"
            className="w-7 h-7 rounded-full border border-[#e7e5e4] bg-white text-[#57534e] inline-flex items-center justify-center cursor-pointer hover:border-[#1c1917] hover:text-[#1c1917] disabled:opacity-30 disabled:cursor-default disabled:hover:border-[#e7e5e4] disabled:hover:text-[#57534e] transition-colors"
          >
            <ChevronRight size={14} strokeWidth={2.2} />
          </button>
        </div>
      </div>

      <div className="relative">
        <div
          ref={scrollRef}
          onScroll={measureScroll}
          className={`flex items-stretch gap-3 overflow-x-auto pb-1 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
            isCart ? '-mx-5 px-5' : ''
          }`}
        >
          {upsell.suggestions.map((suggestion) => {
            const title = suggestion.displayTitle || suggestion.name;
            return (
              <article
                key={suggestion.id}
                className={`${cardWidthClass} shrink-0 snap-start flex flex-col`}
              >
                <div
                  className={`relative ${photoHeightClass} w-full rounded-[12px] overflow-hidden bg-[#f5f5f4] shrink-0`}
                >
                  {suggestion.image ? (
                    <img
                      src={suggestion.image}
                      alt={suggestion.name}
                      loading="lazy"
                      className="w-full h-full object-cover block"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#a8a29e]">
                      <Utensils size={20} aria-hidden="true" />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleQuickAdd(suggestion)}
                    aria-label={`Add ${suggestion.name} to order`}
                    className="absolute bottom-2 right-2 w-[34px] h-[34px] sm:w-[32px] sm:h-[32px] rounded-full bg-white text-[#1c1917] border-0 ring-1 ring-black/10 shadow-[0_2px_8px_rgba(0,0,0,0.18)] inline-flex items-center justify-center cursor-pointer hover:bg-[#c31c1a] hover:text-white active:scale-95 transition-all"
                  >
                    <Plus size={15} strokeWidth={2.4} />
                  </button>
                </div>

                <div className="pt-2 flex-1 flex flex-col gap-0.5">
                  <span className="text-[13px] font-medium leading-[1.25] tracking-[-0.015em] text-[#1c1917] line-clamp-2">
                    {title}
                  </span>
                  {suggestion.variantNote && (
                    <span className="text-[11px] leading-tight text-[#78716c] truncate">
                      {suggestion.variantNote}
                    </span>
                  )}
                  <span className="mt-auto pt-1 text-[13.5px] font-semibold tracking-[-0.02em] text-[#1c1917] tabular-nums">
                    {fmt(suggestion.price)}
                  </span>
                </div>
              </article>
            );
          })}
        </div>

        {!isCart && scrollState.canRight && (
          <div
            aria-hidden="true"
            className="hidden sm:block pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-white via-white/75 to-transparent"
          />
        )}
      </div>
    </div>
  );
}
