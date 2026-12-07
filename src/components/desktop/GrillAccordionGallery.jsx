import React, { useCallback, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { gsap } from 'gsap';
import './GrillAccordionGallery.css';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

export default function GrillAccordionGallery({
  items = [],
  activeIndex = 0,
  onSelect,
  categoryStartPrices = {},
  height = 520,
  gap = 12,
  expandRatio = 0.68,
  duration = 0.6,
  ease = 'power3.out',
  parallax = 0.35,
  tilt = 3.5,
  stagger = 0.05,
  trigger = 'hover',
  className = '',
}) {
  const rootRef = useRef(null);
  const panelRefs = useRef([]);
  const mediaRefs = useRef([]);
  const contentRefs = useRef([]);
  const spineRefs = useRef([]);
  const tlRef = useRef(null);
  const firstRunRef = useRef(true);
  const isDesktopRef = useRef(
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  const count = items.length;
  const clampedActive = Math.min(Math.max(activeIndex, 0), Math.max(count - 1, 0));

  const prefersReduced =
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

  const applyLayout = useCallback(
    (animate) => {
      const panels = panelRefs.current;
      if (!panels.length) return;

      const isDesktop = isDesktopRef.current;
      const r = Math.min(Math.max(expandRatio, 0.2), 0.9);
      const grow = count > 1 ? (r * (count - 1)) / (1 - r) : 1;

      tlRef.current?.kill();
      const dur = animate && !prefersReduced ? duration : 0;
      const tl = gsap.timeline();

      panels.forEach((panel, i) => {
        if (!panel) return;
        const isActive = i === clampedActive;
        const media = mediaRefs.current[i];
        const content = contentRefs.current[i];
        const spine = spineRefs.current[i];

        if (isDesktop) {
          const rot = isActive ? 0 : i < clampedActive ? tilt : -tilt;
          tl.to(
            panel,
            {
              flexGrow: isActive ? grow : 1,
              rotateY: rot,
              borderRadius: isActive ? 24 : 12,
              duration: dur,
              ease,
            },
            0
          );
        } else {
          gsap.set(panel, { clearProps: 'flexGrow,rotateY' });
          tl.to(
            panel,
            {
              borderRadius: isActive ? 24 : 12,
              duration: dur * 0.8,
              ease,
            },
            0
          );
        }

        if (media) {
          const drift = Math.max(-1.5, Math.min(1.5, clampedActive - i));
          const shift = drift * parallax * 28;
          if (isActive) {
            tl.to(
              media,
              {
                scale: 1,
                x: 0,
                y: 0,
                opacity: 1,
                duration: dur,
                ease,
              },
              0
            );
          } else {
            tl.to(
              media,
              {
                scale: 0.62,
                x: 42 + shift,
                y: 28,
                opacity: 0,
                duration: dur * 0.75,
                ease,
              },
              0
            );
          }
        }

        if (content) {
          if (isActive) {
            tl.to(
              content,
              {
                opacity: 1,
                y: 0,
                duration: dur * 0.85,
                ease,
                delay: dur ? stagger : 0,
              },
              0
            );
          } else {
            tl.to(
              content,
              {
                opacity: 0,
                y: 10,
                duration: dur * 0.35,
                ease: 'power2.out',
              },
              0
            );
          }
        }

        if (spine) {
          if (isActive) {
            tl.to(
              spine,
              {
                opacity: 0,
                scale: 0.94,
                duration: dur * 0.28,
                ease: 'power2.out',
              },
              0
            );
          } else {
            tl.to(
              spine,
              {
                opacity: 1,
                scale: 1,
                duration: dur * 0.65,
                ease,
                delay: dur ? 0.12 : 0,
              },
              0
            );
          }
        }
      });

      tlRef.current = tl;
    },
    [clampedActive, count, expandRatio, duration, ease, tilt, parallax, stagger, prefersReduced]
  );

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;

    const measure = () => {
      const nextDesktop = typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
      const modeChanged = nextDesktop !== isDesktopRef.current;
      isDesktopRef.current = nextDesktop;
      applyLayout(!firstRunRef.current && !modeChanged);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [applyLayout]);

  useEffect(() => {
    applyLayout(!firstRunRef.current);
    firstRunRef.current = false;
  }, [applyLayout]);

  useEffect(
    () => () => {
      tlRef.current?.kill();
    },
    []
  );

  const selectIndex = (idx) => {
    if (typeof onSelect === 'function') {
      onSelect(idx);
    }
  };

  const handleKeyDown = (idx, e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      selectIndex((idx + 1) % count);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      selectIndex((idx - 1 + count) % count);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      selectIndex(idx);
    }
  };

  return (
    <div
      ref={rootRef}
      className={`grill-accordion${className ? ` ${className}` : ''}`}
      style={{
        '--ag-gap': `${gap}px`,
        '--ag-height': `${height}px`,
      }}
      role="tablist"
      aria-label="Smokeyhut menu categories"
    >
      {items.map((cat, idx) => {
        const isActive = idx === clampedActive;
        const Icon = cat.Icon;
        const startPrice = categoryStartPrices[cat.id];
        const indexLabel = `0${idx + 1}`;

        return (
          <div
            key={cat.id}
            ref={(el) => {
              panelRefs.current[idx] = el;
            }}
            role="tab"
            tabIndex={0}
            aria-selected={isActive}
            aria-label={cat.title}
            onClick={() => selectIndex(idx)}
            onMouseEnter={() => {
              if (trigger === 'hover') selectIndex(idx);
            }}
            onFocus={() => selectIndex(idx)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            className={`gag-panel${isActive ? ' gag-panel--active' : ''}`}
          >
            {/* Bottom-right overflowing product cutout scaled dynamically by GSAP */}
            <div
              ref={(el) => {
                mediaRefs.current[idx] = el;
              }}
              className="gag-media"
              style={cat.imageVars || undefined}
              aria-hidden="true"
            >
              <img src={cat.image} alt="" loading="eager" decoding="sync" draggable="false" />
            </div>

            {/* Active expanded foreground content */}
            <div
              ref={(el) => {
                contentRefs.current[idx] = el;
              }}
              className="gag-active-content"
              aria-hidden={!isActive}
            >
              <div>
                <div className="gag-top-row">
                  <span className="gag-active-icon">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  {startPrice > 0 && (
                    <span className="gag-price-badge">From {fmt(startPrice)}</span>
                  )}
                </div>

                <span className="gag-eyebrow">{cat.eyebrow}</span>
                <h3 className="gag-title">{cat.title}</h3>
                <p className="gag-desc">{cat.desc}</p>
              </div>

              <div className="gag-footer">
                <Link
                  to={cat.to}
                  tabIndex={isActive ? 0 : -1}
                  onClick={(e) => e.stopPropagation()}
                  className="smh-btn-micro gag-browse-btn"
                >
                  <span>Browse</span>
                  <ArrowRight size={15} className="smh-arrow-right" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Collapsed vertical spine matching Figma 280:12323 */}
            <div
              ref={(el) => {
                spineRefs.current[idx] = el;
              }}
              className="gag-spine"
              aria-hidden={isActive}
            >
              <span className="gag-spine-icon">
                <Icon size={18} aria-hidden="true" />
              </span>
              <span className="gag-spine-label">{cat.title}</span>
              <span className="gag-spine-index">{indexLabel}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
