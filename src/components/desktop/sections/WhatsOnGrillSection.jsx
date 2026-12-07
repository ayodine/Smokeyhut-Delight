import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CupSoda, Drumstick, Flame, Package, Smartphone, Utensils, UtensilsCrossed } from 'lucide-react';
import { useDesktopShell } from '../DesktopShellContext';
import { computeCategoryStartPrices } from '../desktopHelpers';
import GrillAccordionGallery from '../GrillAccordionGallery';

const GRILL_CATEGORIES = [
  {
    id: 'guineafowl',
    title: 'Guinea Fowl',
    eyebrow: 'Signature Firewood',
    desc: 'Whole, halved, or portioned birds smoked slowly over real hardwood with signature pepper spice.',
    image: '/figma-accordion/guineafowl.png',
    imageVars: {
      '--ag-img-w': '58%',
      '--ag-img-h': '82%',
      '--ag-img-right': '-5%',
      '--ag-img-bottom': '-4%',
    },
    Icon: Flame,
    to: '/menu?category=guineafowl',
  },
  {
    id: 'foods',
    title: 'Smokey Rice',
    eyebrow: 'Hot Kitchen Bowls',
    desc: 'Rich party jollof and signature guineafowl rice packed generously for lunch or dinner.',
    image: '/figma-accordion/smokey-rice.png',
    imageVars: {
      '--ag-img-w': '56%',
      '--ag-img-h': '84%',
      '--ag-img-right': '-4%',
      '--ag-img-bottom': '-10%',
    },
    Icon: Utensils,
    to: '/menu?category=foods',
  },
  {
    id: 'combo',
    title: 'Combo Packs',
    eyebrow: 'Value Bundles',
    desc: 'Paired guineafowl bowls, crispy sides, and chilled drinks bundled for sharing or solo treats.',
    image: '/figma-home/asset-foods.png',
    imageVars: {
      '--ag-img-w': '58%',
      '--ag-img-h': '82%',
      '--ag-img-right': '-5%',
      '--ag-img-bottom': '-6%',
    },
    Icon: Package,
    to: '/menu?category=combo',
  },
  {
    id: 'chicken',
    title: 'Chicken',
    eyebrow: 'Firewood Roasted',
    desc: 'Tender juicy chicken marinated overnight and finished over open flames for crisp smoky skin.',
    image: '/figma-home/cat-chicken-64e4d7.png',
    imageVars: {
      '--ag-img-w': '48%',
      '--ag-img-h': '74%',
      '--ag-img-right': '-2%',
      '--ag-img-bottom': '-4%',
    },
    Icon: Drumstick,
    to: '/menu?category=chicken',
  },
  {
    id: 'sides',
    title: 'Sides & Extras',
    eyebrow: 'Kilishi & Gizzard',
    desc: 'Pepper smoky gizzard, spiced kilishi strips, rabbit special, and extra celebration packaging.',
    image: '/figma-home/asset-sides-kilishi.png',
    imageVars: {
      '--ag-img-w': '58%',
      '--ag-img-h': '82%',
      '--ag-img-right': '-5%',
      '--ag-img-bottom': '-6%',
    },
    Icon: UtensilsCrossed,
    to: '/menu?category=sides',
  },
  {
    id: 'drinks',
    title: 'Drinks',
    eyebrow: 'Fresh Daily',
    desc: 'Authentic chilled palm wine and spiced pineapple zobo bottled fresh every morning.',
    image: '/figma-home/asset-drinks.png',
    imageVars: {
      '--ag-img-w': '54%',
      '--ag-img-h': '82%',
      '--ag-img-right': '-4%',
      '--ag-img-bottom': '-5%',
    },
    Icon: CupSoda,
    to: '/menu?category=drinks',
  },
];

const STICKY_TOP_PX = 96;
const STEP_COOLDOWN_MS = 240;
const STEP_HYSTERESIS = 0.58;
const DAMP_FACTOR = 0.12;
const MANUAL_SCROLL_RELEASE_PX = 48;

export default function WhatsOnGrillSection({ products = [], categories = [], fallbackProducts = [] }) {
  const { openInstallModal } = useDesktopShell();
  const [activeIndex, setActiveIndex] = useState(0);

  const trackRef = useRef(null);
  const stickyRef = useRef(null);
  const activeIndexRef = useRef(0);
  const targetProgressRef = useRef(0);
  const smoothProgressRef = useRef(0);
  const rafRef = useRef(null);
  const lastStepTimeRef = useRef(0);
  const manualLockRef = useRef(false);
  const manualScrollYRef = useRef(0);

  const handleManualSelect = (idx) => {
    const clamped = Math.min(Math.max(idx, 0), GRILL_CATEGORIES.length - 1);
    const normalized = GRILL_CATEGORIES.length > 1 ? clamped / (GRILL_CATEGORIES.length - 1) : 0;

    manualLockRef.current = true;
    manualScrollYRef.current = typeof window !== 'undefined' ? window.scrollY : 0;
    targetProgressRef.current = normalized;
    smoothProgressRef.current = normalized;
    activeIndexRef.current = clamped;

    if (rafRef.current != null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    setActiveIndex(clamped);
  };

  useEffect(() => {
    const stepTick = (now) => {
      const smooth = smoothProgressRef.current;
      const target = targetProgressRef.current;
      const nextSmooth = smooth + (target - smooth) * DAMP_FACTOR;
      smoothProgressRef.current = nextSmooth;

      const floatIdx = nextSmooth * (GRILL_CATEGORIES.length - 1);
      const current = activeIndexRef.current;
      const dir =
        floatIdx >= current + STEP_HYSTERESIS
          ? 1
          : floatIdx <= current - STEP_HYSTERESIS
            ? -1
            : 0;

      if (dir !== 0 && now - lastStepTimeRef.current >= STEP_COOLDOWN_MS) {
        const nextIdx = Math.min(Math.max(current + dir, 0), GRILL_CATEGORIES.length - 1);
        if (nextIdx !== current) {
          activeIndexRef.current = nextIdx;
          lastStepTimeRef.current = now;
          setActiveIndex(nextIdx);
        }
      }

      if (Math.abs(target - nextSmooth) > 0.002 || dir !== 0) {
        rafRef.current = window.requestAnimationFrame(stepTick);
      } else {
        smoothProgressRef.current = target;
        rafRef.current = null;
      }
    };

    const onScroll = () => {
      if (typeof window === 'undefined' || window.innerWidth < 1024) return;

      if (manualLockRef.current) {
        if (Math.abs(window.scrollY - manualScrollYRef.current) <= MANUAL_SCROLL_RELEASE_PX) {
          return;
        }
        manualLockRef.current = false;
      }

      const el = trackRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const stickyHeight = stickyRef.current?.offsetHeight || 552;
      const scrollable = Math.max(1, el.offsetHeight - stickyHeight - STICKY_TOP_PX);
      const rawProgress = Math.min(1, Math.max(0, (STICKY_TOP_PX - rect.top) / scrollable));

      targetProgressRef.current = rawProgress;

      if (rafRef.current == null) {
        rafRef.current = window.requestAnimationFrame(stepTick);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafRef.current != null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const categoryStartPrices = useMemo(
    () =>
      computeCategoryStartPrices(
        products,
        categories,
        GRILL_CATEGORIES.map((c) => c.id),
        fallbackProducts
      ),
    [products, categories, fallbackProducts]
  );

  return (
    <section className="bg-white pt-24 pb-16">
      {/* Part A: Centered Intro Header + Web / App CTAs */}
      <div className="max-w-[1200px] mx-auto px-6 text-center flex flex-col items-center">
        <h2 className="font-[family-name:var(--font-heading)] font-bold text-[clamp(2.5rem,4vw,3.5rem)] leading-[1.1] tracking-[-0.03em] text-[#141210] m-0">
          What's on the Grill?
        </h2>
        <p className="mt-3.5 text-[18px] text-[#57534e] max-w-[540px] m-0">
          From firewood grilled guineafowl to spiced rice bowls and fresh palm wine, pick your favourites in seconds.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3.5">
          <Link
            to="/menu"
            className="smh-btn-micro h-[52px] px-7 rounded-[14px] bg-[#c31c1a] text-white font-semibold text-[15px] no-underline inline-flex items-center gap-2 shadow-[var(--elev-4)] hover:bg-[#a81716]"
          >
            <span>Order on Web</span>
            <ArrowRight size={17} className="smh-arrow-right" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={openInstallModal}
            className="smh-btn-micro h-[52px] px-6 rounded-[14px] bg-white text-[#141210] font-semibold text-[15px] border border-[#cbd5e1] cursor-pointer inline-flex items-center gap-2 hover:bg-[#fafaf8]"
          >
            <Smartphone size={17} className="text-[#c31c1a]" aria-hidden="true" />
            <span>Get Mobile App</span>
          </button>
        </div>
      </div>

      {/* Part B: Full-Width Scroll-Pinned GSAP Horizontal 6-Category Accordion */}
      <div ref={trackRef} className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-12 lg:mt-14 lg:min-h-[2500px]">
        <div ref={stickyRef} className="lg:sticky lg:top-[96px] py-4">
          <GrillAccordionGallery
            items={GRILL_CATEGORIES}
            activeIndex={activeIndex}
            onSelect={handleManualSelect}
            categoryStartPrices={categoryStartPrices}
            height={520}
            gap={12}
            expandRatio={0.68}
          />
        </div>
      </div>
    </section>
  );
}
