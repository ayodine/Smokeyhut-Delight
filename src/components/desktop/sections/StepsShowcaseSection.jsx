import React, { forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, MapPin } from 'lucide-react';
import {
  AnimatePresence,
  motion as Motion,
  useMotionTemplate,
  useMotionValue,
} from 'motion/react';
import { cn } from '../../../lib/utils';

const STEP_SLIDES = [
  {
    id: 'intro',
    name: 'Start',
    badge: 'Start',
    ariaLabel: 'Start',
    title: 'How to Order from Smokeyhut',
  },
  {
    id: 'step-1',
    name: 'Step 1',
    badge: '01',
    ariaLabel: 'Step 1',
    title: 'Pick your area & meal',
  },
  {
    id: 'step-2',
    name: 'Step 2',
    badge: '02',
    ariaLabel: 'Step 2',
    title: 'Grilled over real firewood',
  },
  {
    id: 'step-3',
    name: 'Step 3',
    badge: '03',
    ariaLabel: 'Step 3',
    title: 'Unpack & enjoy hot',
  },
];

const ANIMATION_PRESETS = {
  fadeInScale: {
    initial: { opacity: 0, scale: 0.96 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.96 },
    transition: {
      type: 'spring',
      stiffness: 300,
      damping: 25,
      mass: 0.5,
    },
  },
  slideInRight: {
    initial: { opacity: 0, x: 20 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -20 },
    transition: {
      type: 'spring',
      stiffness: 300,
      damping: 25,
      mass: 0.5,
    },
  },
  slideInLeft: {
    initial: { opacity: 0, x: -20 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: 20 },
    transition: {
      type: 'spring',
      stiffness: 300,
      damping: 25,
      mass: 0.5,
    },
  },
};

const stepPillVariants = {
  inactive: {
    scale: 0.97,
    opacity: 0.92,
  },
  active: {
    scale: 1,
    opacity: 1,
  },
};

function useNumberCycler(totalSteps = STEP_SLIDES.length, interval = 5200) {
  const [currentNumber, setCurrentNumber] = useState(0);
  const timerRef = useRef(null);

  const setupTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      setCurrentNumber((prev) => (prev + 1) % totalSteps);
    }, interval);
  }, [interval, totalSteps]);

  const increment = useCallback(() => {
    setCurrentNumber((prev) => (prev + 1) % totalSteps);
    setupTimer();
  }, [totalSteps, setupTimer]);

  const decrement = useCallback(() => {
    setCurrentNumber((prev) => (prev - 1 + totalSteps) % totalSteps);
    setupTimer();
  }, [totalSteps, setupTimer]);

  const goTo = useCallback(
    (index) => {
      const normalized = ((index % totalSteps) + totalSteps) % totalSteps;
      setCurrentNumber(normalized);
      setupTimer();
    },
    [totalSteps, setupTimer]
  );

  useEffect(() => {
    setupTimer();
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [currentNumber, setupTimer]);

  return {
    currentNumber,
    increment,
    decrement,
    goTo,
  };
}

function IconCheck({ className, ...props }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      fill="currentColor"
      className={cn('h-3.5 w-3.5', className)}
      aria-hidden="true"
      {...props}
    >
      <path d="m229.66 77.66-128 128a8 8 0 0 1-11.32 0l-56-56a8 8 0 0 1 11.32-11.32L96 188.69 218.34 66.34a8 8 0 0 1 11.32 11.32Z" />
    </svg>
  );
}

const StepImage = forwardRef(({ src, alt, className, style, ...props }, ref) => (
  <img
    ref={ref}
    src={src}
    alt={alt}
    className={className}
    style={{
      userSelect: 'none',
      ...style,
    }}
    {...props}
  />
));
StepImage.displayName = 'StepImage';

const MotionStepImage = Motion.create(StepImage);

function AnimatedStepImage({ preset = 'fadeInScale', delay = 0, ...props }) {
  const presetConfig = ANIMATION_PRESETS[preset];
  return (
    <MotionStepImage
      {...props}
      initial={presetConfig.initial}
      animate={presetConfig.animate}
      exit={presetConfig.exit}
      transition={{
        ...presetConfig.transition,
        delay,
      }}
    />
  );
}

function FeatureCard({ step, children }) {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const xTemplate = useMotionTemplate`${mouseX}px`;
  const yTemplate = useMotionTemplate`${mouseY}px`;

  const handleMouseMove = ({ currentTarget, clientX, clientY }) => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches) {
      return;
    }
    const { left, top } = currentTarget.getBoundingClientRect();
    mouseX.set(clientX - left);
    mouseY.set(clientY - top);
  };

  const currentSlide = STEP_SLIDES[step];

  return (
    <Motion.div
      className="smh-step-card relative w-full overflow-hidden rounded-[28px] sm:rounded-[32px] bg-[#FFF0EE] border-[3px] border-[#141210] shadow-[var(--elev-12)]"
      onMouseMove={handleMouseMove}
      style={{
        '--x': xTemplate,
        '--y': yTemplate,
      }}
    >
      <div className="relative z-10 p-6 sm:p-10 flex flex-col justify-between gap-6 min-h-[450px] sm:min-h-[500px]">
        {/* Persistent Heading (No subheading/body text per step) */}
        <div className="text-center max-w-[680px] mx-auto flex flex-col items-center">
          <AnimatePresence mode="wait" initial={false}>
            <Motion.div
              key={currentSlide.id}
              className="flex flex-col items-center"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{
                duration: 0.28,
                ease: [0.23, 1, 0.32, 1],
              }}
            >
              <Motion.h2
                className="font-[family-name:var(--font-heading)] font-extrabold text-[clamp(2.1rem,3.5vw,3.15rem)] leading-[1.1] tracking-[-0.03em] text-[#141210] m-0"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{
                  delay: 0.05,
                  duration: 0.28,
                  ease: [0.23, 1, 0.32, 1],
                }}
              >
                {currentSlide.title}
              </Motion.h2>
            </Motion.div>
          </AnimatePresence>
        </div>

        {children}
      </div>
    </Motion.div>
  );
}

function Steps({ steps, current, onChange }) {
  return (
    <nav aria-label="Ordering steps progress">
      <div
        className="flex flex-wrap items-center gap-2 sm:gap-2.5"
        role="tablist"
        aria-label="Ordering steps"
      >
        {steps.map((step, stepIdx) => {
          const isCompleted = current > stepIdx;
          const isCurrent = current === stepIdx;

          return (
            <Motion.button
              key={step.id}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              aria-label={step.ariaLabel}
              onClick={() => onChange(stepIdx)}
              initial={false}
              animate={isCurrent ? 'active' : 'inactive'}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              variants={stepPillVariants}
              transition={{ duration: 0.25 }}
              className={cn(
                'smh-btn-micro group inline-flex items-center gap-2 rounded-[14px] border px-3.5 py-2 text-[13px] font-bold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C31C1A]',
                isCurrent && 'bg-[#C31C1A] text-white border-[#C31C1A] shadow-sm',
                isCompleted &&
                  'bg-[#FFE0DC] text-[#141210] border-[#F8B4B3] hover:border-[#C31C1A]',
                !isCurrent &&
                  !isCompleted &&
                  'bg-white text-[#141210] border-[#E7E5E4] hover:border-[#C31C1A] hover:text-[#C31C1A]'
              )}
            >
              <Motion.span
                initial={false}
                animate={{ scale: isCurrent ? 1.08 : 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] text-[11px] font-extrabold transition-colors duration-200',
                  isCompleted && 'bg-[#C31C1A] text-white',
                  isCurrent && 'bg-white text-[#C31C1A]',
                  !isCurrent && !isCompleted && 'bg-[#FFF0EE] text-[#C31C1A]'
                )}
              >
                {isCompleted ? (
                  <Motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                    className="inline-flex items-center justify-center"
                  >
                    <IconCheck className="h-3.5 w-3.5 text-white" />
                  </Motion.span>
                ) : stepIdx === 0 ? (
                  <MapPin size={13} aria-hidden="true" />
                ) : (
                  step.badge
                )}
              </Motion.span>

              <span className="whitespace-nowrap">{step.name}</span>
            </Motion.button>
          );
        })}
      </div>
    </nav>
  );
}

export default function StepsShowcaseSection() {
  const { currentNumber: step, increment, decrement, goTo } = useNumberCycler(
    STEP_SLIDES.length,
    5200
  );

  const renderStepMedia = () => {
    switch (step) {
      case 0:
        return (
          <div className="grid grid-cols-1 sm:grid-cols-[1.35fr_0.9fr] grid-rows-1 gap-3.5 w-full h-full min-h-0">
            <div className="h-full min-h-0 rounded-[18px] bg-white/95 border-[3px] border-[#141210] p-2.5 flex items-center justify-center overflow-hidden">
              <AnimatedStepImage
                src="/HERO.png"
                alt="Smokeyhut grilled guineafowl with Zobo and Palmwine bottles"
                preset="slideInLeft"
                className="w-full h-full object-contain rounded-[14px]"
              />
            </div>
            <div className="hidden sm:flex h-full min-h-0 rounded-[18px] bg-[#FFF0EE] border-[3px] border-[#141210] p-2.5 items-center justify-center overflow-hidden">
              <AnimatedStepImage
                src="/figma-home/asset-rice.png"
                alt="Smokeyhut smoky rice bowl and plantain box"
                preset="slideInRight"
                delay={0.08}
                className="w-full h-full object-contain rounded-[14px]"
              />
            </div>
          </div>
        );
      case 1:
        return (
          <div className="grid grid-cols-1 sm:grid-cols-[1.25fr_0.95fr] grid-rows-1 gap-3.5 w-full h-full min-h-0">
            <div className="h-full min-h-0 rounded-[18px] border border-white/15 overflow-hidden bg-[#1D1916]">
              <AnimatedStepImage
                src="/product-images/1776179186814-74j0lul2jqq.jpeg"
                alt="Tray of firewood grilled guineafowl with palmwine and zobo"
                preset="fadeInScale"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="hidden sm:block h-full min-h-0 rounded-[18px] border border-white/15 overflow-hidden bg-[#1D1916]">
              <AnimatedStepImage
                src="/product-images/1776179277782-m3d223y3j9e.jpeg"
                alt="Smokeyhut spiced beef kilishi side pack"
                preset="fadeInScale"
                delay={0.08}
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        );
      case 2:
        return (
          <div className="w-full h-full min-h-0 rounded-[18px] border border-white/15 overflow-hidden bg-[#1D1916]">
            <AnimatedStepImage
              src="/product-images/1776179408096-oeblpqytno.jpeg"
              alt="Fresh guineafowl grilling over open firewood rack"
              preset="fadeInScale"
              className="w-full h-full object-cover"
            />
          </div>
        );
      case 3:
        return (
          <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr] grid-rows-1 gap-3.5 w-full h-full min-h-0">
            <div className="h-full min-h-0 rounded-[18px] border border-white/15 overflow-hidden bg-[#1D1916]">
              <AnimatedStepImage
                src="/product-images/1783775472605-mafzo2vvcg.jpeg"
                alt="Smokeyhut branded takeaway bag with suya spice blend and grilled guineafowl"
                preset="fadeInScale"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="hidden sm:block h-full min-h-0 rounded-[18px] border border-white/15 overflow-hidden bg-[#1D1916]">
              <AnimatedStepImage
                src="/shop_front.png"
                alt="Smokeyhut Delight Sabo Yaba store pickup counter"
                preset="slideInRight"
                delay={0.08}
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <section className="relative z-20 px-4 sm:px-6 -mb-[96px] lg:-mb-[140px]">
      <div className="max-w-[1200px] mx-auto">
        <FeatureCard step={step}>
          {/* Center Dark Charcoal Squircle Media Stage */}
          <div className="relative w-full max-w-[700px] h-[250px] sm:h-[296px] mx-auto rounded-[24px] bg-[#141210] border-[3px] border-[#141210] shadow-[var(--elev-8)] overflow-hidden p-3.5 sm:p-4">
            <div
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_15%,rgba(195,28,26,0.22),transparent_68%)]"
              aria-hidden="true"
            />
            <AnimatePresence mode="wait" initial={false}>
              <Motion.div
                key={STEP_SLIDES[step].id}
                initial={ANIMATION_PRESETS.fadeInScale.initial}
                animate={ANIMATION_PRESETS.fadeInScale.animate}
                exit={ANIMATION_PRESETS.fadeInScale.exit}
                transition={ANIMATION_PRESETS.fadeInScale.transition}
                className="relative z-10 w-full h-full"
              >
                {renderStepMedia()}
              </Motion.div>
            </AnimatePresence>
          </div>

          {/* Bottom Interactive Stepper Bar + Previous/Next Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <Steps steps={STEP_SLIDES} current={step} onChange={goTo} />

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={decrement}
                aria-label="Previous step"
                className="smh-btn-micro w-11 h-11 rounded-[14px] bg-white border border-[#E7E5E4] text-[#141210] inline-flex items-center justify-center cursor-pointer hover:border-[#C31C1A] hover:text-[#C31C1A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C31C1A]"
              >
                <ArrowLeft size={17} className="smh-arrow-left" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={increment}
                aria-label="Next step"
                className="smh-btn-micro w-11 h-11 rounded-[14px] bg-[#141210] border border-[#141210] text-white inline-flex items-center justify-center cursor-pointer hover:bg-[#C31C1A] hover:border-[#C31C1A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C31C1A]"
              >
                <ArrowRight size={17} className="smh-arrow-right" aria-hidden="true" />
              </button>
            </div>
          </div>
        </FeatureCard>
      </div>
    </section>
  );
}
