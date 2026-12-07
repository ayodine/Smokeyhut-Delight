import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Flame, Heart, Leaf, MessageCircle, Zap } from 'lucide-react';
import StorefrontPageHero from '../../components/storefront/StorefrontPageHero';
import { useSEO } from '../../hooks/useSEO';

const VALUES = [
  { icon: Flame, title: 'Authenticity', desc: 'Real firewood. Real spices. Real Nigerian food culture. No compromises.' },
  { icon: Leaf, title: 'Freshness', desc: 'Every order is prepared fresh. We grill daily and never store overnight.' },
  { icon: Heart, title: 'Community', desc: "We're preserving a food heritage that Lagos can be proud of." },
  { icon: Zap, title: 'Reliability', desc: 'From opening hours to delivery windows, we keep our word. Every time.' },
];

export default function About() {
  useSEO({
    title: 'Our Story – Authentic Nigerian Grilled Food',
    description:
      "From a passion for authentic flavours to Lagos's most beloved guineafowl brand. Learn the story behind Smokeyhut Delight in Yaba, Lagos.",
    path: '/about',
  });

  return (
    <div className="bg-[#FAFAF8]">
      <StorefrontPageHero
        eyebrow="Our Story"
        title="Good Food, "
        accentTitle="Good Mood — Always"
        subtitle="From a passion for authentic flavours to Lagos's most beloved guineafowl brand."
      />

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 sm:py-16 flex flex-col gap-16">
        {/* Who We Are Narrative + Framed Yaba Storefront Card */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-8 lg:gap-12 items-center">
          <div className="flex flex-col items-start gap-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF0EE] border border-[#F8B4B3] text-[#C31C1A] text-[12px] font-bold uppercase tracking-[0.08em]">
              Who We Are
            </span>
            <h2 className="font-[family-name:var(--font-heading)] font-extrabold text-[clamp(2rem,3.4vw,2.75rem)] leading-[1.1] tracking-[-0.03em] text-[#141210] m-0">
              Lagos&apos;s <span className="text-[#C31C1A]">Firewood Grill</span> Kings
            </h2>
            <p className="font-[family-name:var(--font-body)] text-[15.5px] leading-[1.75] text-[#57534E] m-0">
              Smokeyhut Delight was born from a simple belief: that the most powerful cooking tool is real fire, real smoke, and real patience. Our founder turned a deep love of traditional Nigerian food culture into the city&apos;s most talked-about guineafowl brand.
            </p>
            <p className="font-[family-name:var(--font-body)] text-[15.5px] leading-[1.75] text-[#57534E] m-0">
              Across Lagos Mainland and Lagos Island, we serve freshly grilled guineafowl, guineafowl rice, palm wine, and zobo every day. Over 57,000 followers on Instagram and thousands of repeat customers are proof that authentic always wins.
            </p>
            <p className="font-[family-name:var(--font-body)] text-[15.5px] leading-[1.75] text-[#141210] font-medium m-0">
              We don&apos;t freeze our birds. We don&apos;t use shortcuts. We wake up early, fire up the wood, and do this the right way — every single day.
            </p>
          </div>

          <div className="rounded-[16px] bg-white border-[3px] border-[#141210] overflow-hidden shadow-[0_6px_20px_rgba(20,18,16,0.08)]">
            <div className="h-[290px] sm:h-[320px] bg-[#FAFAF8] overflow-hidden border-b-[4px] border-[#141210]">
              <img
                src="/shop_front.png"
                alt="Smokeyhut Delight Sabo Yaba shop front"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="px-6 py-5 bg-white flex items-center justify-between gap-4">
              <div>
                <div className="font-[family-name:var(--font-heading)] font-bold text-[18px] text-[#141210]">
                  Est. Lagos, Nigeria
                </div>
                <div className="font-[family-name:var(--font-body)] text-[13.5px] text-[#57534E] flex items-center gap-1.5 mt-1">
                  <img
                    src="/figma-hero/location-pin.svg"
                    alt=""
                    width="15"
                    height="15"
                    aria-hidden="true"
                    className="w-[15px] h-[15px] shrink-0 block"
                  />
                  <span>13 McNeil Street, Sabo Yaba · Mainland &amp; Island</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Our Values */}
        <div className="flex flex-col gap-8">
          <div className="text-center flex flex-col items-center gap-3">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#FFF0EE] border border-[#F8B4B3] text-[#C31C1A] text-[12px] font-bold uppercase tracking-[0.08em]">
              Our Values
            </span>
            <h2 className="font-[family-name:var(--font-heading)] font-extrabold text-[clamp(2rem,3.4vw,2.75rem)] leading-[1.1] tracking-[-0.03em] text-[#141210] m-0">
              What We <span className="text-[#C31C1A]">Stand For</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {VALUES.map((v) => {
              const Icon = v.icon;
              return (
                <article
                  key={v.title}
                  className="smh-card-lift rounded-[16px] bg-white border-[3px] border-[#141210] p-6 flex flex-col gap-3.5 shadow-[0_2px_10px_rgba(20,18,16,0.06)]"
                >
                  <span className="w-11 h-11 rounded-[12px] bg-[#FFF0EE] border border-[#F8B4B3] text-[#C31C1A] inline-flex items-center justify-center shrink-0">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <h3 className="font-[family-name:var(--font-heading)] font-bold text-[19px] text-[#141210] m-0">
                    {v.title}
                  </h3>
                  <p className="font-[family-name:var(--font-body)] text-[14.5px] leading-[1.6] text-[#57534E] m-0">
                    {v.desc}
                  </p>
                </article>
              );
            })}
          </div>
        </div>

        {/* Bottom Smokey Red Conversion Strip */}
        <div className="rounded-[24px] bg-gradient-to-br from-[#C31C1A] via-[#B41715] to-[#8C0E0D] border border-white/15 text-white p-7 sm:p-10 flex flex-wrap items-center justify-between gap-6 shadow-[var(--elev-8)]">
          <div className="max-w-[540px]">
            <h3 className="font-[family-name:var(--font-heading)] font-extrabold text-[clamp(1.65rem,3vw,2.25rem)] leading-[1.12] tracking-[-0.025em] m-0">
              Taste firewood-grilled freshness today
            </h3>
            <p className="mt-2 text-[15px] leading-[1.6] text-white/88 m-0">
              Order fresh guineafowl, rice bowls, and chilled palm wine for same-day Lagos delivery or Sabo Yaba pickup.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/menu"
              className="smh-btn-micro h-[48px] px-6 rounded-[12px] bg-white text-[#C31C1A] font-semibold text-[14.5px] no-underline inline-flex items-center gap-2 hover:bg-[#FFF0EE]"
            >
              <span>Order Now</span>
              <ArrowRight size={16} className="smh-arrow-right" aria-hidden="true" />
            </Link>
            <a
              href="https://wa.me/2348141748281"
              target="_blank"
              rel="noopener noreferrer"
              className="smh-btn-micro h-[48px] px-5 rounded-[12px] bg-[#25D366] text-white font-semibold text-[14.5px] no-underline inline-flex items-center gap-2 hover:bg-[#1DA851]"
            >
              <MessageCircle size={17} aria-hidden="true" />
              <span>Chat on WhatsApp</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
