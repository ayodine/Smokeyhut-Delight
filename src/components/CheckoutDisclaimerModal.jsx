import React from 'react';
import { Clock, PhoneCall, ShieldCheck, Truck, X } from 'lucide-react';

const POLICIES = [
  {
    icon: Clock,
    title: 'Delivery hours',
    body: 'Open Monday to Saturday, 8am to 6pm (Sunday 10am to 5pm). Dispatch takes 3 to 4 hours.',
  },
  {
    icon: PhoneCall,
    title: 'Rider wait time',
    body: 'Keep your phone reachable. Riders wait up to 10 minutes on arrival.',
  },
  {
    icon: Truck,
    title: 'Freshly made',
    body: 'All meals are prepared fresh to standard recipes. Check your address carefully.',
  },
  {
    icon: ShieldCheck,
    title: 'Check on arrival',
    body: 'Inspect your package at handoff and report issues within 4 hours.',
  },
];

export default function CheckoutDisclaimerModal({ isOpen, onAgree, onClose }) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[360] bg-black/50 flex items-end justify-center"
      onClick={onClose || onAgree}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="disclaimer-modal-title"
        className="smh-tab-panel w-full max-w-[440px] bg-white rounded-t-[24px] px-[20px] pt-[18px] pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.18)] flex flex-col gap-[16px] font-[family-name:var(--font-body)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2
            id="disclaimer-modal-title"
            className="font-[family-name:var(--font-heading)] font-bold text-[20px] leading-[1.2] tracking-[-0.03em] text-[#1c1917] m-0"
          >
            Before you order
          </h2>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ordering notice"
              className="w-[30px] h-[30px] rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center cursor-pointer text-[#313131]"
            >
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="rounded-[12px] bg-[#fafaf9] border border-[#e7e5e4] divide-y divide-[#e7e5e4]">
          {POLICIES.map(({ icon: Icon, title, body }) => (
            <div key={title} className="px-[14px] py-[11px] flex items-start gap-[10px]">
              <Icon size={16} color="#c31c1a" className="shrink-0 mt-[2px]" aria-hidden="true" />
              <div className="min-w-0 flex flex-col gap-[1px]">
                <span className="text-[13px] font-semibold leading-[1.3] text-[#1c1917]">
                  {title}
                </span>
                <span className="text-[12px] leading-[1.4] text-[#57534e]">
                  {body}
                </span>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onAgree}
          className="w-full h-[48px] rounded-[8px] bg-[#c31c1a] text-white border-0 font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.03em] cursor-pointer"
        >
          I understand
        </button>
      </div>
    </div>
  );
}
