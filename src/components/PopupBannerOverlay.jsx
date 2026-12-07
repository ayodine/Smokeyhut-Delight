import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  getEligibleBannersForPlacement,
  markPopupSeen,
} from '../lib/adBannerEngine';
import { trackPopupBannerEvent, usePopupBanners } from '../hooks/usePopupBanners';

/**
 * Global storefront flyer overlay supporting swipeable carousel slides,
 * top-right cancel button inside the flyer corner, and offer CTA below the image.
 */
export default function PopupBannerOverlay({ isDesktop = false, blocked = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const allBanners = usePopupBanners();

  const [dismissedIds, setDismissedIds] = useState(() => new Set());
  const [openedKey, setOpenedKey] = useState('');
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [imgDimsBySrc, setImgDimsBySrc] = useState({});

  const trackedImpressionsRef = useRef(new Set());
  const touchStartXRef = useRef(null);

  const eligibleSlides = useMemo(() => {
    const raw = getEligibleBannersForPlacement(allBanners, {
      placement: 'popup_overlay',
      pathname: location.pathname,
      isDesktop,
    });
    return raw.filter((b) => !dismissedIds.has(b.id));
  }, [allBanners, location.pathname, isDesktop, dismissedIds]);

  const firstBannerId = eligibleSlides[0]?.id || '';
  const readyKey = !blocked && eligibleSlides.length > 0 ? `${location.pathname}:${firstBannerId}` : '';
  const isOpen = Boolean(readyKey) && openedKey === readyKey;

  const minDelayMs = useMemo(() => {
    if (eligibleSlides.length === 0) return 2000;
    const minSec = Math.min(
      ...eligibleSlides.map((b) => Math.max(0, Number(b.display_delay_seconds ?? 2)))
    );
    return minSec * 1000;
  }, [eligibleSlides]);

  useEffect(() => {
    if (!readyKey) return undefined;

    const timer = setTimeout(() => {
      setActiveSlideIdx(0);
      setOpenedKey(readyKey);
    }, minDelayMs);

    return () => clearTimeout(timer);
  }, [readyKey, minDelayMs]);

  const currentSlide = eligibleSlides[activeSlideIdx] || eligibleSlides[0] || null;
  const currentSlideId = currentSlide?.id || '';

  const closeAndRememberSlides = useCallback(() => {
    const ids = eligibleSlides.map((b) => b.id);
    markPopupSeen(ids);
    setDismissedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
    setOpenedKey('');
  }, [eligibleSlides]);

  const handleDismiss = useCallback(() => {
    if (currentSlideId) {
      trackPopupBannerEvent(currentSlideId, 'dismiss');
    }
    closeAndRememberSlides();
  }, [currentSlideId, closeAndRememberSlides]);

  useEffect(() => {
    if (!isOpen || !currentSlideId) return;
    if (trackedImpressionsRef.current.has(currentSlideId)) return;
    trackedImpressionsRef.current.add(currentSlideId);
    trackPopupBannerEvent(currentSlideId, 'impression');
  }, [isOpen, currentSlideId]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleDismiss();
      } else if (e.key === 'ArrowRight' && eligibleSlides.length > 1) {
        setActiveSlideIdx((prev) => (prev + 1) % eligibleSlides.length);
      } else if (e.key === 'ArrowLeft' && eligibleSlides.length > 1) {
        setActiveSlideIdx((prev) => (prev - 1 + eligibleSlides.length) % eligibleSlides.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleDismiss, eligibleSlides.length]);

  if (blocked || !isOpen || !currentSlide) {
    return null;
  }

  const handleNavigateOffer = (banner) => {
    trackPopupBannerEvent(banner.id, 'click');
    closeAndRememberSlides();
    const target = String(banner.link_to || '/menu').trim() || '/menu';
    if (/^https?:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
    } else {
      navigate(target);
    }
  };

  const artworkSrc =
    !isDesktop && currentSlide.mobile_image_url
      ? currentSlide.mobile_image_url
      : currentSlide.image_url;

  const dims = imgDimsBySrc[artworkSrc] || null;
  const ratio = dims && dims.h > 0 ? dims.w / dims.h : null;
  const maxWidthExpr = isDesktop
    ? 'min(calc(100vw - 64px), 560px)'
    : 'min(calc(100vw - 32px), 420px)';
  const maxHeightExpr = isDesktop ? '74dvh' : '70dvh';
  const stackStyle =
    dims && ratio
      ? {
          width: `min(${dims.w}px, ${maxWidthExpr}, calc(${maxHeightExpr} * ${ratio.toFixed(6)}))`,
        }
      : undefined;

  return (
    <div
      className="fixed inset-0 z-[500] bg-black/65 backdrop-blur-[3px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={currentSlide.title || 'Promotional Offer'}
      onClick={handleDismiss}
    >
      <div
        style={stackStyle}
        className={`flex flex-col ${
          dims
            ? ''
            : isDesktop
              ? 'w-fit max-w-[min(calc(100vw-64px),560px)]'
              : 'w-fit max-w-[min(calc(100vw-32px),420px)]'
        }`}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (eligibleSlides.length <= 1 || touchStartXRef.current == null) return;
          const endX = e.changedTouches?.[0]?.clientX;
          if (typeof endX !== 'number') return;
          const delta = endX - touchStartXRef.current;
          if (Math.abs(delta) > 40) {
            setActiveSlideIdx((prev) =>
              delta < 0
                ? (prev + 1) % eligibleSlides.length
                : (prev - 1 + eligibleSlides.length) % eligibleSlides.length
            );
          }
          touchStartXRef.current = null;
        }}
      >
        <div
          style={dims ? { aspectRatio: `${dims.w} / ${dims.h}` } : undefined}
          className="relative w-full rounded-[20px] overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.48)]"
        >
          {/* Top-right cancel icon directly over flyer corner */}
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Close ad"
            className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-black/65 text-white border border-white/25 backdrop-blur-sm inline-flex items-center justify-center cursor-pointer hover:bg-black/85 transition-colors"
          >
            <X size={18} strokeWidth={2.3} aria-hidden="true" />
          </button>

          {/* Carousel prev/next arrows when multiple active pop-up slides exist */}
          {eligibleSlides.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setActiveSlideIdx((prev) => (prev - 1 + eligibleSlides.length) % eligibleSlides.length)
                }
                aria-label="Previous offer flyer"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/55 text-white border border-white/20 inline-flex items-center justify-center cursor-pointer hover:bg-black/80"
              >
                <ChevronLeft size={18} strokeWidth={2.2} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setActiveSlideIdx((prev) => (prev + 1) % eligibleSlides.length)}
                aria-label="Next offer flyer"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/55 text-white border border-white/20 inline-flex items-center justify-center cursor-pointer hover:bg-black/80"
              >
                <ChevronRight size={18} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </>
          )}

          {/* Designed Flyer Image (dynamic natural dimensions, scaled only to fit screen) */}
          <img
            src={artworkSrc}
            alt={currentSlide.title || 'Promotional flyer'}
            onClick={() => handleNavigateOffer(currentSlide)}
            onLoad={(e) => {
              const w = e.currentTarget.naturalWidth;
              const h = e.currentTarget.naturalHeight;
              if (w > 0 && h > 0) {
                setImgDimsBySrc((prev) =>
                  prev[artworkSrc]?.w === w && prev[artworkSrc]?.h === h
                    ? prev
                    : { ...prev, [artworkSrc]: { w, h } }
                );
              }
            }}
            className={
              dims
                ? 'w-full h-full object-contain block cursor-pointer select-none'
                : `block w-auto h-auto max-w-full ${
                    isDesktop ? 'max-h-[74dvh]' : 'max-h-[70dvh]'
                  } cursor-pointer select-none`
            }
          />
        </div>

        {/* Slide dots + Offer CTA placed cleanly below the flyer artwork */}
        {(currentSlide.cta_label || eligibleSlides.length > 1) && (
          <div className="mt-3 flex flex-col gap-2.5">
            {eligibleSlides.length > 1 && (
              <div className="flex items-center justify-center gap-1.5" aria-label="Slide indicators">
                {eligibleSlides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    aria-label={`View offer slide ${idx + 1}`}
                    onClick={() => setActiveSlideIdx(idx)}
                    className={`h-1.5 rounded-full border-0 p-0 cursor-pointer transition-all ${
                      idx === activeSlideIdx ? 'w-5 bg-white' : 'w-1.5 bg-white/45'
                    }`}
                  />
                ))}
              </div>
            )}

            {currentSlide.cta_label && (
              <button
                type="button"
                onClick={() => handleNavigateOffer(currentSlide)}
                className="w-full min-w-[180px] self-center h-[48px] rounded-[12px] border-0 bg-[var(--ds-red-600)] hover:bg-[#a81716] text-white font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.02em] shadow-[0_8px_22px_rgba(195,28,26,0.38)] cursor-pointer active:scale-[0.99] transition-all"
              >
                {currentSlide.cta_label}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
