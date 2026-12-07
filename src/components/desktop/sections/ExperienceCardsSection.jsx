import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, ShoppingCart } from 'lucide-react';

const EXPERIENCE_CARDS = [
  {
    id: 'delivery',
    title: 'SAME DAY LAGOS DELIVERY',
    desc: 'Orders placed before 10:00 AM enter our first dispatch batch at 10:30 AM across Lagos Mainland and Island.',
    cta: 'Browse Menu',
    to: '/menu',
    image: '/product-images/1776179169236-n5mzd2qbl3a.jpeg',
  },
  {
    id: 'pickup',
    title: 'YABA STORE PICKUP',
    desc: 'Pick up fresh off the grill at 13 McNeil Street, Sabo Yaba with zero delivery fee during opening hours.',
    cta: 'View Store Info',
    to: '/contact',
    image: '/shop_front.png',
  },
  {
    id: 'scheduled',
    title: 'SCHEDULED & EVENT ORDERS',
    desc: 'Planning a weekend hangout, family dinner, or office lunch? Pick your preferred future date right at checkout.',
    cta: 'Plan Your Order',
    to: '/menu',
    image: '/product-images/1783706122484-t85ywa5lf9.jpeg',
  },
];

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

export default function ExperienceCardsSection({ promotedPreorders = [], onPreorderNow, onOpenPromoDetails }) {
  return (
    <section className="bg-white pt-10 pb-16 sm:pb-24">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        {/* Optional Active Pre order Drop Spotlight */}
        {promotedPreorders.length > 0 && (
          <div className="mb-12 sm:mb-16 flex flex-col gap-6">
            {promotedPreorders.map((promo) => (
              <div
                key={promo.product.id}
                className="rounded-[24px] sm:rounded-[28px] bg-[#141210] text-white border border-white/10 p-6 sm:p-9 grid grid-cols-1 lg:grid-cols-[1.25fr_0.9fr] gap-6 lg:gap-8 items-center shadow-[var(--elev-12)]"
              >
                <div className="flex flex-col items-start gap-4">
                  <h3 className="font-[family-name:var(--font-heading)] font-bold text-[34px] leading-[1.15] tracking-[-0.025em] m-0">
                    {promo.headline}
                  </h3>

                  <p className="text-[15.5px] leading-[1.6] text-white/80 m-0 max-w-[540px]">
                    {promo.description}
                  </p>

                  <div className="inline-flex items-center gap-2 px-4 py-2 rounded-[12px] bg-white/10 border border-white/15 text-[13.5px] font-semibold text-[#ffe0dc]">
                    <Calendar size={15} className="text-[#e25553]" aria-hidden="true" />
                    <span>
                      Available for fulfilment from {promo.formattedReleaseDate || promo.releaseDate}
                    </span>
                  </div>

                  <div className="flex items-center gap-3.5 pt-1">
                    <span className="font-[family-name:var(--font-heading)] font-bold text-[26px] text-white">
                      {fmt(promo.product.price)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onPreorderNow?.(promo)}
                      className="smh-btn-micro h-[48px] px-6 rounded-[12px] bg-[#c31c1a] text-white font-semibold text-[15px] border-0 cursor-pointer inline-flex items-center gap-2 hover:bg-[#a81716]"
                    >
                      <ShoppingCart size={17} aria-hidden="true" />
                      <span>{promo.ctaLabel || 'Pre order Now'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPromoDetails?.(promo.product)}
                      className="smh-btn-micro h-[48px] px-5 rounded-[12px] bg-transparent border border-white/25 text-white font-semibold text-[14.5px] cursor-pointer hover:bg-white/10"
                    >
                      Details
                    </button>
                  </div>
                </div>

                {promo.product.image && (
                  <div className="rounded-[20px] overflow-hidden border border-white/15 aspect-[4/3]">
                    <img
                      src={promo.product.image}
                      alt={promo.product.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Section 3 Header */}
        <div className="text-center mb-12">
          <h2 className="font-[family-name:var(--font-heading)] font-bold text-[clamp(2.25rem,3.6vw,3.1rem)] leading-[1.12] tracking-[-0.03em] text-[#141210] m-0">
            The Smokeyhut experience
          </h2>
        </div>

        {/* 3-Column Equal Card Row (Figma 314:33 with Smokey Branding) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {EXPERIENCE_CARDS.map((card) => (
            <article
              key={card.id}
              className="group smh-card-lift rounded-[16px] bg-white border-[3px] border-[#141210] overflow-hidden flex flex-col shadow-[0_2px_10px_rgba(20,18,16,0.06)]"
            >
              <div className="h-[200px] bg-[#FAFAF8] overflow-hidden border-b-[3px] border-[#141210]">
                <img
                  src={card.image}
                  alt={card.title}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              </div>

              <div className="p-5 bg-white flex-1 flex flex-col justify-between text-center min-h-[240px]">
                <div>
                  <h3 className="font-[family-name:var(--font-heading)] font-bold text-[14px] leading-[20px] uppercase tracking-[0.04em] text-[#141210] m-0 pb-3.5">
                    {card.title}
                  </h3>
                  <p className="font-[family-name:var(--font-body)] font-medium text-[16.5px] leading-[1.45] text-[#141210] m-0 line-clamp-3">
                    {card.desc}
                  </p>
                </div>

                <div className="pt-5">
                  <Link
                    to={card.to}
                    className="smh-btn-micro w-full py-3 px-6 rounded-[10px] bg-[#C31C1A]/[0.08] text-[#C31C1A] font-semibold text-[15.5px] leading-[24px] no-underline inline-flex items-center justify-center gap-2 hover:bg-[#C31C1A] hover:text-white"
                  >
                    <span>{card.cta}</span>
                    <ArrowRight size={15} className="smh-arrow-right" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
