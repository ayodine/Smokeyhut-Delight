import React from 'react';
import { Flame } from 'lucide-react';
import { StaggerTestimonials } from '../../ui/StaggerTestimonials';

const MARQUEE_TAGS = [
  'Real Firewood Grill',
  'Freshly Grilled Daily',
  'Never Frozen Birds',
  'Same Day Lagos Delivery',
  'Yaba Store Pickup',
  'Live Order Tracking',
  'Scheduled Event Orders',
  '57,000+ Lagos Fans',
];

export default function CoveredReelSection() {
  return (
    <section className="bg-[#141210] text-white pt-[140px] lg:pt-[210px] pb-16 sm:pb-24 overflow-hidden">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        {/* Sub-band 5A: 2-Column Editorial Split */}
        <div className="grid grid-cols-1 lg:grid-cols-[0.9fr_1.1fr] gap-6 lg:gap-12 items-start">
          <h2 className="font-[family-name:var(--font-heading)] font-bold text-[clamp(2.6rem,4.2vw,3.8rem)] leading-[1.08] tracking-[-0.03em] text-white m-0">
            Smokeyhut has you covered
          </h2>

          <p className="text-[18px] leading-[1.65] text-white/75 m-0 pt-2">
            Craving a quick smoky lunch on a busy Lagos workday, planning dinner with family, or hosting a weekend hangout? Every bird is grilled to order over real firewood and delivered hot anywhere across the city.
          </p>
        </div>
      </div>

      {/* Sub-band 5B: Infinite Horizontal Benefit Marquee */}
      <div className="mt-14 py-5 border-y border-white/12 smh-desktop-marquee overflow-hidden">
        <div className="smh-desktop-marquee-track gap-4">
          {[...MARQUEE_TAGS, ...MARQUEE_TAGS].map((tag, idx) => (
            <div
              key={`${tag}-${idx}`}
              className="px-5 py-2.5 rounded-full bg-white/8 border border-white/15 inline-flex items-center gap-2.5 text-[14px] font-medium text-white shrink-0"
            >
              <Flame size={14} className="text-[#e25553]" aria-hidden="true" />
              <span>{tag}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Sub-band 5C: Interactive Staggered Smokeyhut Customer Testimonials */}
      <div className="w-full mt-12 sm:mt-14">
        <StaggerTestimonials />
      </div>
    </section>
  );
}
