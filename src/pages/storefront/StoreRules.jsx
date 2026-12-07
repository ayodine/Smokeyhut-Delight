import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle, ClipboardList, Clock, Map, MessageCircle, Package, Truck } from 'lucide-react';
import StorefrontPageHero from '../../components/storefront/StorefrontPageHero';
import { useSEO } from '../../hooks/useSEO';

const REGS = [
  {
    icon: Clock,
    title: 'Opening Hours',
    items: [
      'Monday – Saturday: 8:00am – 6:00pm',
      'Sunday: 10:00am – 5:00pm',
      'Orders after closing delivered next day',
    ],
  },
  {
    icon: Package,
    title: 'Order Processing',
    items: [
      'First-batch orders until 10:00am',
      'Dispatch begins from 10:30am',
      'Delivery: 4–5 hours depending on location',
    ],
  },
  {
    icon: ClipboardList,
    title: 'Before You Order',
    items: [
      'Provide accurate shipping details and active phone',
      'Select: pickup or delivery',
      'No extra order customization available',
      'Extra packaging: ₦1,000 per pack',
    ],
  },
  {
    icon: Truck,
    title: 'Delivery Policy',
    items: [
      'Rider waits maximum 10 minutes',
      'Unreachable = rescheduled at full delivery cost',
      'Ensure availability to receive your order',
    ],
  },
  {
    icon: CheckCircle,
    title: 'After Delivery',
    items: [
      'Check package immediately upon delivery',
      'Complaints after 4 hours not considered valid',
    ],
  },
  {
    icon: Map,
    title: 'Extended Locations',
    items: [
      'Lasu, Ayobo, Alagbado, Akesan, Ojo, Akute, Ibeju-Lekki: up to 24 hrs',
      'Same-day delivery communicated upon dispatch',
    ],
  },
];

export default function StoreRules() {
  useSEO({
    title: 'Store Rules & Ordering Guide',
    description:
      'How ordering works at Smokeyhut Delight — opening hours, order cutoffs, delivery windows, and payment options.',
    path: '/store-rules',
  });

  return (
    <div className="bg-[#FAFAF8]">
      <StorefrontPageHero
        eyebrow="Store Policy"
        title="Store "
        accentTitle="Regulations"
        subtitle="Please read these ordering, dispatch, and delivery guidelines before placing your order."
      />

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 sm:py-16 flex flex-col gap-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {REGS.map((r, i) => {
            const Icon = r.icon;
            return (
              <article
                key={r.title}
                className="smh-card-lift rounded-[16px] bg-white border-[3px] border-[#141210] p-6 flex flex-col gap-4 shadow-[0_2px_10px_rgba(20,18,16,0.06)]"
              >
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E7E5E4]">
                  <span className="w-10 h-10 rounded-[10px] bg-[#FFF0EE] border border-[#F8B4B3] text-[#C31C1A] inline-flex items-center justify-center shrink-0">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="font-[family-name:var(--font-heading)] font-bold text-[12px] tracking-[0.06em] text-[#78716C]">
                    {`0${i + 1}`}
                  </span>
                </div>

                <h2 className="font-[family-name:var(--font-heading)] font-bold text-[20px] text-[#141210] m-0">
                  {r.title}
                </h2>

                <ul className="list-none p-0 m-0 flex flex-col gap-2.5">
                  {r.items.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 font-[family-name:var(--font-body)] text-[14.5px] leading-[1.55] text-[#57534E]"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C31C1A] mt-2 shrink-0" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>

        {/* Bottom Action Bar */}
        <div className="rounded-[24px] bg-[#FFF0EE] border border-[#F8B4B3] p-7 sm:p-8 flex flex-wrap items-center justify-between gap-5">
          <div>
            <h3 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#141210] m-0">
              Ready to place your order?
            </h3>
            <p className="text-[14.5px] text-[#57534E] mt-1 mb-0">
              Orders before 10:00 AM enter our 10:30 AM same-day Lagos dispatch batch.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/menu"
              className="smh-btn-micro h-[46px] px-5 rounded-[12px] bg-[#C31C1A] text-white font-semibold text-[14px] no-underline inline-flex items-center gap-2 hover:bg-[#a81716]"
            >
              <span>Browse Menu</span>
              <ArrowRight size={15} className="smh-arrow-right" aria-hidden="true" />
            </Link>
            <a
              href="https://wa.me/2348141748281"
              target="_blank"
              rel="noopener noreferrer"
              className="smh-btn-micro h-[46px] px-5 rounded-[12px] bg-[#25D366] text-white font-semibold text-[14px] no-underline inline-flex items-center gap-2 hover:bg-[#1DA851]"
            >
              <MessageCircle size={16} aria-hidden="true" />
              <span>Chat on WhatsApp</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
