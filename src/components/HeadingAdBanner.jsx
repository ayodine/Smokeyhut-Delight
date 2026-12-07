import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getEligibleBannersForPlacement } from '../lib/adBannerEngine';
import { trackPopupBannerEvent, usePopupBanners } from '../hooks/usePopupBanners';

/**
 * Full-width heading banner (or carousel slider when 2+ match) rendered inside storefront pages.
 */
export default function HeadingAdBanner({ isDesktop = false, pathnameOverride, className = '' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const allBanners = usePopupBanners();
  const [activeIdx, setActiveIdx] = useState(0);
  const trackRef = useRef(null);
  const trackedRef = useRef(new Set());

  const targetPathname = pathnameOverride || location.pathname;

  const slides = useMemo(
    () =>
      getEligibleBannersForPlacement(allBanners, {
        placement: 'heading_banner',
        pathname: targetPathname,
        isDesktop,
      }),
    [allBanners, targetPathname, isDesktop]
  );

  const activeSlide = slides[activeIdx] || slides[0] || null;

  useEffect(() => {
    if (!activeSlide?.id) return;
    if (trackedRef.current.has(activeSlide.id)) return;
    trackedRef.current.add(activeSlide.id);
    trackPopupBannerEvent(activeSlide.id, 'impression');
  }, [activeSlide?.id]);

  if (slides.length === 0) return null;

  const handleTap = (banner) => {
    trackPopupBannerEvent(banner.id, 'click');
    const target = String(banner.link_to || '/menu').trim() || '/menu';
    if (/^https?:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
    } else {
      navigate(target);
    }
  };

  const scrollToSlide = (nextIdx) => {
    const wrapped = (nextIdx + slides.length) % slides.length;
    setActiveIdx(wrapped);
    const track = trackRef.current;
    if (track && track.children[wrapped]) {
      track.scrollTo({ left: track.children[wrapped].offsetLeft, behavior: 'smooth' });
    }
  };

  return (
    <section
      className={`relative w-full ${className}`}
      aria-roledescription={slides.length > 1 ? 'carousel' : undefined}
      aria-label="Promotional heading banners"
    >
      <div
        ref={trackRef}
        className="flex gap-3 overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((banner) => {
          const src = !isDesktop && banner.mobile_image_url ? banner.mobile_image_url : banner.image_url;
          return (
            <div key={banner.id} className="flex-none w-full snap-center flex flex-col gap-2">
              <div
                onClick={() => handleTap(banner)}
                className={`w-full overflow-hidden rounded-[16px] cursor-pointer bg-[#f5f5f4] ${
                  isDesktop ? 'aspect-[21/9]' : 'aspect-[16/9]'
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
                  onClick={() => handleTap(banner)}
                  className={
                    isDesktop
                      ? 'self-end h-[40px] px-5 rounded-[10px] border-0 bg-[var(--ds-red-600)] hover:bg-[#a81716] text-white font-[family-name:var(--font-body)] text-[13.5px] font-semibold shadow-sm cursor-pointer transition-all'
                      : 'w-full h-[42px] rounded-[12px] border-0 bg-[var(--ds-red-600)] hover:bg-[#a81716] text-white font-[family-name:var(--font-body)] text-[14px] font-semibold shadow-sm cursor-pointer active:scale-[0.99] transition-all'
                  }
                >
                  {banner.cta_label}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {slides.length > 1 && (
        <>
          {isDesktop && (
            <>
              <button
                type="button"
                onClick={() => scrollToSlide(activeIdx - 1)}
                aria-label="Previous heading banner"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 text-white border-0 inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollToSlide(activeIdx + 1)}
                aria-label="Next heading banner"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 text-white border-0 inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </>
          )}
          <div className="flex items-center justify-center gap-1.5 pt-2">
            {slides.map((banner, idx) => (
              <button
                key={banner.id}
                type="button"
                onClick={() => scrollToSlide(idx)}
                aria-label={`Slide ${idx + 1}`}
                className={`h-1 rounded-full border-0 p-0 cursor-pointer transition-all ${
                  idx === activeIdx ? 'w-4 bg-[#44403c]' : 'w-1.5 bg-[#d6d3d1]'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
