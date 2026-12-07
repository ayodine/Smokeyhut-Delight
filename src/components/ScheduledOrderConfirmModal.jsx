import React from 'react';
import { Calendar, X } from 'lucide-react';
import { formatReleaseDate } from '../lib/preorderUtils';

export default function ScheduledOrderConfirmModal({
  isOpen,
  scheduleDate,
  isPickup = false,
  canSwitchToSameDay = true,
  lockedReason = '',
  onProceed,
  onSwitchToToday,
  onClose,
}) {
  if (!isOpen || !scheduleDate) return null;

  const formattedFullDate = formatReleaseDate(scheduleDate, true) || scheduleDate;
  const methodTitle = isPickup ? 'Scheduled pickup' : 'Scheduled delivery';
  const switchTodayLabel = isPickup ? 'Pickup today' : 'Deliver today';

  return (
    <div
      className="fixed inset-0 z-[360] bg-black/50 flex items-end justify-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-confirm-modal-title"
        className="smh-tab-panel w-full max-w-[440px] bg-white rounded-t-[24px] px-[20px] pt-[18px] pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.18)] flex flex-col gap-[16px] font-[family-name:var(--font-body)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2
            id="schedule-confirm-modal-title"
            className="font-[family-name:var(--font-heading)] font-bold text-[20px] leading-[1.2] tracking-[-0.03em] text-[#1c1917] m-0"
          >
            {methodTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scheduled order confirmation"
            className="w-[30px] h-[30px] rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center cursor-pointer text-[#313131]"
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-[12px] bg-[#fafaf9] border border-[#e7e5e4] px-[14px] py-[12px] flex items-center gap-[12px]">
          <span className="w-[38px] h-[38px] rounded-[8px] bg-[#f9efef] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
            <Calendar size={18} strokeWidth={2} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex flex-col gap-[2px]">
            <span className="text-[16px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#1c1917]">
              {formattedFullDate}
            </span>
            <span className="text-[12px] text-[#78716c]">
              Not for today
            </span>
          </div>
        </div>

        <p className="m-0 text-[14px] leading-[1.45] text-[#57534e]">
          {canSwitchToSameDay
            ? `Your order is scheduled for ${formattedFullDate}. Want it today instead? Switch below.`
            : `Your order is scheduled for ${formattedFullDate}. ${isPickup ? 'Pickup' : 'Delivery'} today is closed${lockedReason ? ` because ${lockedReason}` : ''}.`}
        </p>

        <div className="flex items-center gap-[8px] h-[48px] pt-1">
          <button
            type="button"
            onClick={canSwitchToSameDay ? onSwitchToToday : onClose}
            className="flex-1 h-[48px] rounded-[8px] border-[0.85px] border-[#c31c1a] bg-white text-[#313131] font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.03em] cursor-pointer"
          >
            {canSwitchToSameDay ? switchTodayLabel : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={onProceed}
            className="flex-1 h-[48px] rounded-[8px] bg-[#c31c1a] text-white border-0 font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.03em] cursor-pointer"
          >
            Proceed
          </button>
        </div>
      </div>
    </div>
  );
}
