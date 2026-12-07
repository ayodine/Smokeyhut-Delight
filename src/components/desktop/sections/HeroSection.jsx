import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { matchDeliveryZone } from '../../../lib/deliveryMatcher';
import { writeSavedDeliveryZone } from '../../DeliveryAreaSheet';
import { useDesktopShell } from '../DesktopShellContext';
import HeroHutScene from '../../hero/HeroHutScene';
import HeroPalmTreeScene from '../../hero/HeroPalmTreeScene';

gsap.registerPlugin(useGSAP);

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

function HeroPillTooltip({ label }) {
  return (
    <span
      role="tooltip"
      className="smh-hero-pill-tooltip pointer-events-none select-none absolute bottom-[calc(100%+12px)] left-1/2 z-30 inline-flex items-center rounded-[10px] bg-[#C31C1A] px-3 py-1.5 font-[family-name:var(--font-body)] text-[12px] font-bold leading-none tracking-[0.02em] text-white whitespace-nowrap shadow-[0_10px_24px_rgba(195,28,26,0.32)] border border-[#930303]"
    >
      <span>{label}</span>
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-full -translate-x-1/2 -mt-[4px] h-2 w-2 rotate-45 bg-[#C31C1A] border-r border-b border-[#930303]"
      />
    </span>
  );
}

export default function HeroSection({ zones = [] }) {
  const navigate = useNavigate();
  const { selectedZone, setSelectedZone } = useDesktopShell();

  const heroRef = useRef(null);
  const searchBoxRef = useRef(null);

  const [areaQuery, setAreaQuery] = useState(() => selectedZone?.label || '');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const matches = useMemo(() => matchDeliveryZone(areaQuery, zones), [areaQuery, zones]);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useGSAP(
    () => {
      const container = heroRef.current;
      if (!container) return undefined;

      const mm = gsap.matchMedia();
      const activeAnimations = [];
      let bikeTimeline = null;
      let resizeObserver = null;
      let resizeDebounceTimer = null;
      let observer = null;
      let isCancelled = false;
      let wasHidden = false;

      mm.add(
        {
          isDesktop: '(min-width: 1024px)',
          isMobile: '(max-width: 1023px)',
          reduceMotion: '(prefers-reduced-motion: reduce)',
        },
        (context) => {
          const { isDesktop, reduceMotion } = context.conditions;

          if (reduceMotion) {
            gsap.set('[data-gsap="rider-bike"]', {
              left: '50%',
              xPercent: -50,
              x: 0,
              opacity: 1,
            });
            return;
          }

          // 0. Page-load & reload staggered entrance animation
          const entranceTl = gsap.timeline({ defaults: { ease: 'power3.out' } });
          entranceTl
            .from(
              '[data-gsap="hero-ornament"]',
              { opacity: 0, scale: 0.86, duration: 0.6, clearProps: 'transform' },
              0
            )
            .from(
              ['[data-gsap="cloud-left"]', '[data-gsap="cloud-right"]'],
              { opacity: 0, scale: 0.94, duration: 0.7 },
              0.05
            )
            .from(
              '[data-gsap="hero-headline-line"]',
              { opacity: 0, y: 24, duration: 0.62, stagger: 0.1, clearProps: 'transform' },
              0.06
            )
            .from(
              '[data-gsap="hero-pill-enter"]',
              {
                opacity: 0,
                scale: 0.86,
                y: 8,
                duration: 0.52,
                stagger: 0.08,
                ease: 'power3.out',
                force3D: true,
                clearProps: 'transform',
              },
              0.2
            )
            .from('[data-gsap="hero-search"]', { opacity: 0, y: 18, duration: 0.56 }, 0.3)
            .from('[data-gsap="hero-bridge"]', { opacity: 0, y: 26, duration: 0.6 }, 0.22)
            .from(
              ['[data-gsap="hero-hut"]', '[data-gsap="hero-palms"]'],
              { opacity: 0, y: 36, duration: 0.68, stagger: 0.08 },
              0.28
            )
            .from(
              '[data-gsap="hero-hill"]',
              { opacity: 0, y: 22, duration: 0.58, stagger: 0.06 },
              0.38
            );

          // 1. Clouds drift back & forth toward outer frame edges
          const leftCloudTween = gsap.to('[data-gsap="cloud-left"]', {
            x: isDesktop ? -90 : -28,
            y: -5,
            duration: 8.5,
            ease: 'sine.inOut',
            repeat: -1,
            yoyo: true,
            force3D: true,
          });
          activeAnimations.push(leftCloudTween);

          const rightCloudTween = gsap.to('[data-gsap="cloud-right"]', {
            x: isDesktop ? 90 : 28,
            y: -5,
            duration: 9.8,
            ease: 'sine.inOut',
            repeat: -1,
            yoyo: true,
            force3D: true,
          });
          activeAnimations.push(rightCloudTween);

          // 2. Smokey Hut chimney smoke (primary billow + continuous rising wisps)
          const smokePrimary = container.querySelector('[data-gsap="hut-smoke-primary"]');
          if (smokePrimary) {
            activeAnimations.push(
              gsap.to(smokePrimary, {
                y: -10,
                x: 4,
                scale: 1.05,
                duration: 2.8,
                ease: 'sine.inOut',
                repeat: -1,
                yoyo: true,
                transformOrigin: '50% 100%',
              })
            );
          }

          const wisps = gsap.utils.toArray('[data-gsap="hut-smoke-wisp"]');
          wisps.forEach((wisp, idx) => {
            const driftDir = idx % 2 === 0 ? 1 : -1;
            const wispTl = gsap.timeline({ repeat: -1, delay: idx * 1.1 });
            wispTl
              .set(wisp, {
                y: 8,
                x: 0,
                scale: 0.72,
                opacity: 0,
                rotation: -4 * driftDir,
                transformOrigin: '50% 100%',
              })
              .to(wisp, {
                opacity: 0.9,
                y: -14,
                x: 7 * driftDir,
                scale: 0.96,
                rotation: 3 * driftDir,
                duration: 1.1,
                ease: 'sine.out',
              })
              .to(wisp, {
                opacity: 0,
                y: -48,
                x: 15 * driftDir,
                scale: 1.25,
                rotation: 7 * driftDir,
                duration: 2.2,
                ease: 'sine.in',
              });
            activeAnimations.push(wispTl);
          });

          // 3. Rider Bike: precomputed pixel coordinates + SVG decode guard + smooth resize continuity
          const bikeEl = container.querySelector('[data-gsap="rider-bike"]');
          if (bikeEl) {
            const totalDur = isDesktop ? 3.9 : 3.0;
            const fadeDur = isDesktop ? 0.55 : 0.45;
            let lastWidth = container.offsetWidth || 1200;
            const bikeImg = bikeEl.querySelector('img');

            gsap.set(bikeEl, {
              x: Math.round(lastWidth * (isDesktop ? 0.14 : 0.08)),
              opacity: 0,
              force3D: true,
            });

            const buildBikeTimeline = (width, initialDelay = 0, preserveProgress = false) => {
              if (isCancelled) return;
              const prevProgress = preserveProgress && bikeTimeline ? bikeTimeline.progress() : 0;
              if (bikeTimeline) {
                const idx = activeAnimations.indexOf(bikeTimeline);
                if (idx !== -1) activeAnimations.splice(idx, 1);
                bikeTimeline.kill();
              }
              const startX = Math.round(width * (isDesktop ? 0.14 : 0.08));
              const endX = Math.round(width * (isDesktop ? 0.72 : 0.58));

              const tl = gsap.timeline({
                repeat: -1,
                repeatDelay: 0.25,
                delay: initialDelay,
              });
              tl.fromTo(
                bikeEl,
                { x: startX, opacity: 0, force3D: true },
                { x: endX, duration: totalDur, ease: 'none', force3D: true },
                0
              )
                .to(bikeEl, { opacity: 1, duration: fadeDur, ease: 'power1.out' }, 0)
                .to(
                  bikeEl,
                  { opacity: 0, duration: fadeDur, ease: 'power1.in' },
                  totalDur - fadeDur
                );

              if (preserveProgress && prevProgress > 0) {
                tl.progress(prevProgress);
              }
              if (wasHidden) {
                tl.pause();
              }

              bikeTimeline = tl;
              activeAnimations.push(tl);
            };

            const scheduleInitialBikeStart = () => {
              if (isCancelled) return;
              window.requestAnimationFrame(() => {
                if (!isCancelled) {
                  buildBikeTimeline(lastWidth, 0.72, false);
                }
              });
            };

            if (bikeImg && typeof bikeImg.decode === 'function') {
              bikeImg.decode().catch(() => {}).finally(scheduleInitialBikeStart);
            } else {
              scheduleInitialBikeStart();
            }

            if (typeof ResizeObserver !== 'undefined') {
              resizeObserver = new ResizeObserver(() => {
                const nextWidth = container.offsetWidth || 1200;
                if (Math.abs(nextWidth - lastWidth) > 16) {
                  lastWidth = nextWidth;
                  window.clearTimeout(resizeDebounceTimer);
                  resizeDebounceTimer = window.setTimeout(() => {
                    buildBikeTimeline(nextWidth, 0, true);
                  }, 180);
                }
              });
              resizeObserver.observe(container);
            }
          }

          const bikeBob = container.querySelector('[data-gsap="rider-bike-bob"]');
          if (bikeBob) {
            activeAnimations.push(
              gsap.to(bikeBob, {
                y: -1.8,
                rotation: -0.5,
                duration: 0.28,
                ease: 'sine.inOut',
                repeat: -1,
                yoyo: true,
                transformOrigin: '50% 85%',
                force3D: true,
              })
            );
          }

          // 4. Palm trees swaying gently in coastal breeze
          const tallPalm = container.querySelector('[data-gsap="palm-tree-tall"]');
          if (tallPalm) {
            activeAnimations.push(
              gsap.to(tallPalm, {
                rotation: 2.8,
                skewX: -0.8,
                transformOrigin: '50% 100%',
                duration: 4.2,
                ease: 'sine.inOut',
                repeat: -1,
                yoyo: true,
              })
            );
          }

          const shortPalms = gsap.utils.toArray('[data-gsap="palm-tree-short"]');
          shortPalms.forEach((palm, idx) => {
            activeAnimations.push(
              gsap.to(palm, {
                rotation: 3.3,
                skewX: -1.0,
                transformOrigin: '50% 100%',
                duration: 4.6 + idx * 0.45,
                delay: 0.5 + idx * 0.45,
                ease: 'sine.inOut',
                repeat: -1,
                yoyo: true,
              })
            );
          });

          const fronds = gsap.utils.toArray('[data-gsap="palm-frond"]');
          if (fronds.length > 0) {
            activeAnimations.push(
              gsap.to(fronds, {
                rotation: 3.1,
                transformOrigin: '50% 90%',
                duration: 3.0,
                stagger: { each: 0.16, repeat: -1, yoyo: true },
                ease: 'sine.inOut',
              })
            );
          }
        }
      );

      if (typeof IntersectionObserver !== 'undefined') {
        observer = new IntersectionObserver(
          (entries) => {
            const visible = entries.some((entry) => entry.isIntersecting);
            if (!visible) {
              wasHidden = true;
              activeAnimations.forEach((anim) => anim.pause());
            } else if (wasHidden) {
              wasHidden = false;
              activeAnimations.forEach((anim) => anim.resume());
            }
          },
          { threshold: 0.05 }
        );
        observer.observe(container);
      }

      return () => {
        isCancelled = true;
        window.clearTimeout(resizeDebounceTimer);
        observer?.disconnect();
        resizeObserver?.disconnect();
        bikeTimeline?.kill();
        mm.revert();
      };
    },
    { scope: heroRef }
  );

  const handleSelectSuggestion = (match) => {
    const label = match?.area?.name || match?.zone?.name || '';
    const saved = writeSavedDeliveryZone({
      label,
      zoneName: match?.zone?.name || '',
      areaName: match?.area?.name || label,
      areaId: match?.area?.id ?? null,
      zoneId: match?.zone?.id ?? null,
      price: Number(match?.zone?.price || 0),
      isPickup: false,
    });
    setSelectedZone(saved);
    setAreaQuery(label);
    setDropdownOpen(false);
  };

  const handleOrderNow = (e) => {
    e.preventDefault();
    if (matches.length > 0) {
      handleSelectSuggestion(matches[0]);
    } else if (areaQuery.trim() && areaQuery.trim() !== selectedZone?.label) {
      const saved = writeSavedDeliveryZone({
        label: areaQuery.trim(),
        zoneName: areaQuery.trim(),
        areaName: areaQuery.trim(),
        price: 0,
        isPickup: false,
      });
      setSelectedZone(saved);
    }
    navigate('/menu');
  };

  return (
    <section
      ref={heroRef}
      aria-label="Smokeyhut Delight hero"
      className="relative overflow-hidden h-[100svh] max-h-[982px] min-h-[600px] w-full"
      style={{
        background: 'linear-gradient(180deg, #A4C5F5 0%, #C6DCFA 36%, #E8F1FD 68%, #FFFFFF 86%)',
      }}
    >
      {/* Top Corner Red Cookie Bites (Figma 229:7463 & 229:7466) */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute top-0 left-0 -translate-x-[53.1%] -translate-y-[40.9%] w-[108px] sm:w-[168px] lg:w-[clamp(210px,16.94vw,256px)] z-[2]"
      >
        <img
          src="/figma-hero/corner-ornament-left.svg"
          alt=""
          data-gsap="hero-ornament"
          className="w-full h-auto block"
        />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute top-0 right-0 translate-x-[53.1%] -translate-y-[40.9%] w-[108px] sm:w-[168px] lg:w-[clamp(210px,16.94vw,256px)] z-[2]"
      >
        <img
          src="/figma-hero/corner-ornament-right.svg"
          alt=""
          data-gsap="hero-ornament"
          className="w-full h-auto block"
        />
      </div>

      {/* Animated Sky Clouds */}
      <img
        src="/figma-hero/cloud-left.svg"
        alt=""
        aria-hidden="true"
        data-gsap="cloud-left"
        className="smh-hero-anim pointer-events-none select-none absolute z-[4] left-[4%] sm:left-[6.35%] top-[78px] sm:top-[16.5%] lg:top-[17.57%] w-[82px] sm:w-[138px] lg:w-[clamp(150px,13.19vw,200px)] h-auto"
      />
      <img
        src="/figma-hero/cloud-right.svg"
        alt=""
        aria-hidden="true"
        data-gsap="cloud-right"
        className="smh-hero-anim pointer-events-none select-none absolute z-[4] right-[4%] sm:right-[6.35%] top-[78px] sm:top-[16.5%] lg:top-[17.57%] w-[98px] sm:w-[175px] lg:w-[clamp(195px,17.37vw,263px)] h-auto"
      />

      {/* Hero Headline & Delivery Address Pill */}
      <div className="relative z-20 w-full max-w-[1060px] mx-auto px-4 sm:px-6 flex flex-col items-center text-center pt-[134px] sm:pt-[clamp(216px,28.8svh,246px)]">
        <h1 className="font-[family-name:var(--font-heading)] font-extrabold text-[clamp(2.15rem,min(7.4vw,13.0svh),7rem)] leading-[0.88] tracking-[-0.023em] text-[#292524] m-0 flex flex-col items-center gap-2 sm:gap-[0.15em]">
          <span
            data-gsap="hero-headline-line"
            className="flex flex-wrap items-center justify-center gap-x-[0.13em] gap-y-2"
          >
            <span>Delivered</span>
            <span
              data-gsap="hero-pill-enter"
              className="smh-hero-pill-wrap relative inline-flex shrink-0 hover:z-30"
              aria-hidden="true"
            >
              <HeroPillTooltip label="Guinea fowl" />
              <span
                data-gsap="hero-pill"
                style={{ '--pill-tilt': '-5deg' }}
                className="smh-hero-pill inline-flex items-center justify-center rounded-full bg-[#FFF1E5] border-[2.5px] sm:border-[3.4px] border-[#6E2C1E] w-[1.21em] h-[0.76em] px-[0.18em] shrink-0"
              >
                <img
                  src="/figma-hero/badge-hot.svg"
                  alt=""
                  className="h-[0.62em] w-auto object-contain block pointer-events-none"
                />
              </span>
            </span>
            <span>Hot</span>
          </span>

          <span
            data-gsap="hero-headline-line"
            className="flex flex-wrap items-center justify-center gap-x-[0.13em] gap-y-2"
          >
            <span
              data-gsap="hero-pill-enter"
              className="smh-hero-pill-wrap relative inline-flex shrink-0 hover:z-30"
              aria-hidden="true"
            >
              <HeroPillTooltip label="Spicy" />
              <span
                data-gsap="hero-pill"
                style={{ '--pill-tilt': '5deg' }}
                className="smh-hero-pill inline-flex items-center justify-center rounded-full bg-[#FFEFE9] border-[2.5px] sm:border-[3.4px] border-[#C31C1A] w-[1.21em] h-[0.76em] px-[0.18em] shrink-0"
              >
                <img
                  src="/figma-hero/badge-across.svg"
                  alt=""
                  className="h-[0.46em] w-auto object-contain block pointer-events-none"
                />
              </span>
            </span>
            <span>Across</span>
            <span>Lagos.</span>
            <span
              data-gsap="hero-pill-enter"
              className="smh-hero-pill-wrap relative inline-flex shrink-0 hover:z-30"
              aria-hidden="true"
            >
              <HeroPillTooltip label="Savouring" />
              <span
                data-gsap="hero-pill"
                style={{ '--pill-tilt': '-4deg' }}
                className="smh-hero-pill inline-flex items-center justify-center rounded-full bg-[#FFE0E0] border-[2.5px] sm:border-[3px] border-[#CC1E1E] w-[1.19em] h-[0.76em] px-[0.16em] shrink-0"
              >
                <img
                  src="/figma-hero/badge-lagos.svg"
                  alt=""
                  className="h-[0.50em] w-auto object-contain block pointer-events-none"
                />
              </span>
            </span>
          </span>
        </h1>

        {/* Delivery Address Search Pill (Figma 312:19) */}
        <div
          ref={searchBoxRef}
          data-gsap="hero-search"
          className="relative w-full max-w-[680px] mt-[clamp(24px,5.4svh,48px)]"
        >
          <form
            onSubmit={handleOrderNow}
            className="h-[54px] sm:h-[clamp(58px,8.17svh,70px)] p-[5px] sm:p-[6px] pl-4 sm:pl-5 rounded-full bg-white shadow-[0_12px_32px_rgba(20,27,52,0.08)] border border-white/80 flex items-center justify-between gap-2 sm:gap-3 focus-within:ring-2 focus-within:ring-[#C31C1A]/35 transition-shadow"
          >
            <img
              src="/figma-hero/location-pin.svg"
              alt=""
              width="20"
              height="20"
              aria-hidden="true"
              className="w-5 h-5 shrink-0 block"
            />
            <input
              type="text"
              value={areaQuery}
              onChange={(e) => {
                setAreaQuery(e.target.value);
                setDropdownOpen(true);
              }}
              onFocus={() => setDropdownOpen(true)}
              placeholder="Enter a delivery address"
              aria-label="Enter a delivery address"
              className="flex-1 min-w-0 h-full border-0 bg-transparent font-[family-name:var(--font-body)] font-semibold text-[15px] sm:text-[18px] tracking-[-0.04em] text-[#292524] placeholder:text-[#57534E] focus:outline-none"
            />
            <button
              type="submit"
              className="smh-btn-micro h-full px-5 sm:px-7 rounded-full bg-[#C31C1A] text-[#FFFFFF] font-[family-name:var(--font-heading)] font-bold text-[14.5px] sm:text-[18px] tracking-[-0.05em] border-2 border-[#930303] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] inline-flex items-center gap-1.5 sm:gap-2 hover:bg-[#a81716] shrink-0 cursor-pointer"
            >
              <span>Order Now</span>
              <ArrowRight size={17} className="smh-arrow-right" aria-hidden="true" />
            </button>
          </form>

          {dropdownOpen && matches.length > 0 && (
            <div className="absolute top-[62px] sm:top-[78px] inset-x-0 z-40 bg-white rounded-[20px] border border-[#e7e5e4] shadow-[var(--elev-12)] overflow-hidden text-left py-2">
              {matches.map((m) => (
                <button
                  key={`${m.zone?.id}-${m.area?.id}`}
                  type="button"
                  onClick={() => handleSelectSuggestion(m)}
                  className="w-full px-5 py-3 bg-transparent border-0 flex items-center justify-between gap-4 cursor-pointer hover:bg-[#fff0ee] text-left transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <img
                      src="/figma-hero/location-pin.svg"
                      alt=""
                      width="16"
                      height="16"
                      aria-hidden="true"
                      className="w-4 h-4 shrink-0 block"
                    />
                    <span className="min-w-0">
                      <span className="block text-[14.5px] font-semibold text-[#141210] truncate">
                        {m.area?.name}
                      </span>
                      <span className="block text-[12.5px] text-[#78716c] truncate">
                        {m.zone?.name}
                      </span>
                    </span>
                  </span>
                  <span className="text-[14px] font-bold text-[#c31c1a] shrink-0">
                    {fmt(m.zone?.price)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Full-Height Landscape Stage with Figma 229:7401 Exact Layering */}
      <div
        className="absolute inset-0 pointer-events-none select-none z-10"
        style={{ '--hero-bridge-h': 'clamp(50px, 10.44svh, 90px)' }}
      >
        {/* z-[12] Full-Width Bottom Bridge (Figma 251:10108) */}
        <img
          src="/figma-hero/bridge.svg"
          alt=""
          width="1511"
          height="90"
          aria-hidden="true"
          data-gsap="hero-bridge"
          className="absolute inset-x-0 z-[12] w-full object-cover object-center lg:object-fill block"
          style={{
            height: 'var(--hero-bridge-h)',
            bottom: 'calc(var(--hero-bridge-h) * -0.1636)',
          }}
        />

        {/* z-[18] Bottom-Left Smokey Hut with Rising Chimney Smoke */}
        <div
          data-gsap="hero-hut"
          className="absolute bottom-[4.8%] sm:bottom-[5.61%] left-[-0.36%] z-[18] h-[clamp(210px,46.75svh,401px)] max-w-[38vw] aspect-[292/401]"
        >
          <HeroHutScene className="h-full w-full block" />
        </div>

        {/* z-[20] Center-Bottom Delivery Bike Riding on Top of the Bridge Deck */}
        <div className="absolute inset-0 z-[20] overflow-hidden">
          <div
            data-gsap="rider-bike"
            className="smh-hero-anim absolute left-0 opacity-0 h-[clamp(100px,20.53svh,176px)]"
            style={{ bottom: 'calc(var(--hero-bridge-h) * 0.753)' }}
          >
            <div data-gsap="rider-bike-bob" className="smh-hero-anim h-full">
              <img
                src="/figma-hero/rider-bike.svg"
                alt=""
                width="247"
                height="215"
                decoding="sync"
                fetchPriority="high"
                aria-hidden="true"
                className="h-full w-auto max-w-[30vw] block"
              />
            </div>
          </div>
        </div>

        {/* z-[22] Bottom-Right Animated Palm Trees (Figma 251:10201) */}
        <div
          data-gsap="hero-palms"
          className="absolute right-0 bottom-[-0.37%] z-[22] h-[clamp(185px,37.8svh,324px)] max-w-[38vw] aspect-[315/324]"
        >
          <HeroPalmTreeScene className="h-full w-full block" />
        </div>

        {/* z-[24] Bottom-Left Red Hill (In Front of Hut & Left Bridge End) */}
        <img
          src="/figma-hero/hill-left.svg"
          alt=""
          width="416"
          height="110"
          aria-hidden="true"
          data-gsap="hero-hill"
          className="absolute bottom-[-0.13%] left-0 z-[24] h-[clamp(62px,12.74svh,110px)] w-auto max-w-[44vw] block"
        />

        {/* z-[24] Bottom-Right Red Hill (Figma 251:10202, In Front of Palms & Right Bridge End) */}
        <img
          src="/figma-hero/hill-right.svg"
          alt=""
          width="408"
          height="172"
          aria-hidden="true"
          data-gsap="hero-hill"
          className="absolute bottom-[-1.53%] right-0 z-[24] h-[clamp(96px,20.07svh,172px)] w-auto max-w-[46vw] block"
        />
      </div>
    </section>
  );
}
