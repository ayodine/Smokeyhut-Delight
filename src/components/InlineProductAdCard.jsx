import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { trackPopupBannerEvent } from '../hooks/usePopupBanners';

/**
 * Full-row promotional flyer card interleaved inline inside product grids.
 */
export default function InlineProductAdCard({ banner, isDesktop = false, gridSpanClass = 'col-span-full' }) {
  const navigate = useNavigate();
  const trackedRef = useRef(false);

  useEffect(() => {
    if (!banner?.id || trackedRef.current) return;
    trackedRef.current = true;
    trackPopupBannerEvent(banner.id, 'impression');
  }, [banner?.id]);

  if (!banner?.image_url) return null;

  const src = !isDesktop && banner.mobile_image_url ? banner.mobile_image_url : banner.image_url;

  const handleTap = () => {
    trackPopupBannerEvent(banner.id, 'click');
    const target = String(banner.link_to || '/menu').trim() || '/menu';
    if (/^https?:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
    } else {
      navigate(target);
    }
  };

  return (
    <div className={gridSpanClass}>
      <div className="w-full flex flex-col gap-2">
        <div
          role="button"
          tabIndex={0}
          onClick={handleTap}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleTap();
            }
          }}
          aria-label={banner.title || 'Promotional banner'}
          className={`w-full rounded-[14px] overflow-hidden bg-[#f5f5f4] cursor-pointer shadow-[0_4px_14px_rgba(28,25,23,0.08)] ${
            isDesktop ? 'aspect-[3/1]' : 'aspect-[2/1]'
          }`}
        >
          <img
            src={src}
            alt={banner.title || 'Promotional offer'}
            className="w-full h-full block object-cover"
            decoding="async"
          />
        </div>
        {banner.cta_label && (
          <button
            type="button"
            onClick={handleTap}
            className={
              isDesktop
                ? 'self-end h-[38px] px-5 rounded-[10px] border-0 bg-[var(--ds-red-600)] hover:bg-[#a81716] text-white font-[family-name:var(--font-body)] text-[13px] font-semibold shadow-sm cursor-pointer transition-all'
                : 'w-full h-[40px] rounded-[10px] border-0 bg-[var(--ds-red-600)] hover:bg-[#a81716] text-white font-[family-name:var(--font-body)] text-[13.5px] font-semibold shadow-sm cursor-pointer active:scale-[0.99] transition-all'
            }
          >
            {banner.cta_label}
          </button>
        )}
      </div>
    </div>
  );
}
