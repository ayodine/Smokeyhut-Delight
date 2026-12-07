import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useIsDesktop } from '../hooks/useIsDesktop';

/**
 * Lightweight sticky back header for editorial & FAQ pages when viewed inside
 * the mobile PWA shell (hidden on desktop >= 1024px and in SSR desktop renders).
 */
export default function MobilePageBackHeader({ title = 'Back' }) {
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();

  if (typeof window === 'undefined' || isDesktop) {
    return null;
  }

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  return (
    <div className="lg:hidden sticky top-0 z-[260] bg-white/95 backdrop-blur-sm border-b border-[#f5f5f4] px-4 py-3 pt-[max(12px,env(safe-area-inset-top))] flex items-center gap-3">
      <button
        type="button"
        onClick={handleBack}
        className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
        aria-label="Go back"
      >
        <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
      </button>
      <span className="font-[family-name:var(--font-heading)] font-bold text-[17px] leading-[1.2] tracking-[-0.02em] text-[#1c1917] truncate">
        {title}
      </span>
    </div>
  );
}
