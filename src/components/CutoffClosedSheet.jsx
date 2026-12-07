import React, { useMemo } from 'react';
import { Clock, X } from 'lucide-react';
import { getCutoffState } from '../lib/deliveryCutoff';

export default function CutoffClosedSheet({
  isOpen,
  items = [],
  hasSameDayItems = false,
  onClose,
  onProceedNextDay,
  onRemoveAffectedItems,
  onBrowseMenu,
}) {
  const closedInfo = useMemo(() => {
    const pastItems = (items || [])
      .map((item) => ({
        item,
        cutoff: getCutoffState(item),
      }))
      .filter((entry) => entry.cutoff.isPastCutoff);

    const affectedNames = pastItems
      .map((entry) => entry.item?.name)
      .filter(Boolean);

    if (pastItems.length === 0) {
      return {
        count: 0,
        title: 'Same-day cutoff',
        headline: 'Not available for same-day delivery',
        description:
          'Same-day orders have closed for today. Schedule your order for tomorrow or another day, or remove the affected item from your bag.',
        ctaLabel: 'Schedule for tomorrow or another day',
        removeLabel: 'Remove affected item',
        affectedNames: [],
        cutoffLabel: '3:00 PM',
      };
    }

    const first = pastItems[0];
    const cutoffLabel = first.cutoff.cutoffLabel || '3:00 PM';
    const isSingle = pastItems.length === 1;
    const headline = isSingle
      ? `${first.item?.name || 'This item'} is not available today`
      : `${pastItems.length} items are not available today`;

    if (hasSameDayItems) {
      return {
        count: pastItems.length,
        title: 'Same-day cutoff (Mixed Cart)',
        headline,
        description: `Same-day orders closed at ${cutoffLabel}. Keeping ${
          isSingle ? 'this item' : 'these items'
        } will schedule your entire mixed cart for tomorrow — remove ${
          isSingle ? 'it' : 'them'
        } if you want your other items delivered today.`,
        ctaLabel: 'Schedule entire cart for tomorrow',
        removeLabel: isSingle
          ? 'Remove item & deliver others today'
          : 'Remove items & deliver others today',
        affectedNames,
        cutoffLabel,
      };
    }

    return {
      count: pastItems.length,
      title: 'Same-day cutoff',
      headline,
      description: `Same-day orders closed at ${cutoffLabel}. Schedule your order for tomorrow or another day, or remove ${
        isSingle ? 'this item' : 'these items'
      } and pick another product.`,
      ctaLabel: 'Schedule for tomorrow or another day',
      removeLabel: isSingle ? 'Remove affected item' : 'Remove affected items',
      affectedNames,
      cutoffLabel,
    };
  }, [items, hasSameDayItems]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[360] bg-black/45 flex items-end justify-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cutoff-closed-sheet-title"
        className="w-full max-w-[440px] bg-white rounded-t-[24px] px-[20px] pt-[12px] pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.18)] flex flex-col gap-[20px] font-[family-name:var(--font-body)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-[38px] h-[4px] rounded-full bg-[#e7e5e4] mx-auto" aria-hidden="true" />

        <div className="flex items-center justify-between">
          <h2
            id="cutoff-closed-sheet-title"
            className="font-[family-name:var(--font-heading)] font-bold text-[20px] leading-[1.2] tracking-[-0.03em] text-[#1c1917] m-0"
          >
            {closedInfo.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-[30px] h-[30px] rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center cursor-pointer text-[#313131]"
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <hr className="border-0 border-t border-[#e7e5e4] m-0 -mx-[20px]" />

        <div className="flex flex-col items-center text-center gap-[12px] py-2">
          <div className="w-[56px] h-[56px] rounded-full bg-[#f5f5f4] text-[#78716c] flex items-center justify-center">
            <Clock size={26} strokeWidth={1.9} aria-hidden="true" />
          </div>

          <h3 className="font-[family-name:var(--font-heading)] font-bold text-[18px] leading-[1.25] tracking-[-0.02em] text-[#1c1917] m-0">
            {closedInfo.headline}
          </h3>

          <p className="text-[14px] leading-[1.45] text-[#78716c] m-0 max-w-[320px]">
            {closedInfo.description}
          </p>

          {closedInfo.count > 1 && closedInfo.affectedNames.length > 0 && (
            <div className="w-full max-w-[340px] rounded-[8px] bg-[#fafaf9] border border-[#e7e5e4] px-3 py-2 text-[12px] leading-[1.4] text-[#57534e] text-center">
              {`Affected: ${closedInfo.affectedNames.join(', ')}`}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-[10px]">
          <button
            type="button"
            onClick={onProceedNextDay}
            className="w-full h-[52px] rounded-[8px] border-0 bg-[var(--ds-red-600)] text-white font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.02em] cursor-pointer active:scale-[0.99] transition-transform"
          >
            {closedInfo.ctaLabel}
          </button>
          {onRemoveAffectedItems ? (
            <button
              type="button"
              onClick={onRemoveAffectedItems}
              className="w-full h-[46px] rounded-[8px] border border-[#fecaca] bg-[#fff5f5] text-[var(--ds-red-600)] font-[family-name:var(--font-body)] font-medium text-[14px] cursor-pointer"
            >
              {closedInfo.removeLabel}
            </button>
          ) : onBrowseMenu ? (
            <button
              type="button"
              onClick={onBrowseMenu}
              className="w-full h-[46px] rounded-[8px] border border-[#e7e5e4] bg-white text-[#1c1917] font-[family-name:var(--font-body)] font-medium text-[14px] cursor-pointer"
            >
              Browse open items
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
