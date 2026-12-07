import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MessageCircle } from 'lucide-react';
import StorefrontPageHero from '../../components/storefront/StorefrontPageHero';
import { useSEO } from '../../hooks/useSEO';

export default function Refund() {
  useSEO({
    title: 'Refund & Cancellation Policy',
    description:
      'Understand the refund and cancellation policy at Smokeyhut Delight. Learn what happens if you need to cancel or request a refund.',
    path: '/refund',
  });

  return (
    <div className="bg-[#FAFAF8]">
      <StorefrontPageHero
        eyebrow="Legal"
        title="Refund "
        accentTitle="Policy"
        meta="Last updated: January 2025"
      />

      <div className="max-w-[840px] mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <article className="rounded-[24px] bg-white border border-[#E7E5E4] shadow-[var(--elev-4)] p-7 sm:p-11 flex flex-col gap-6 font-[family-name:var(--font-body)] text-[15px] leading-[1.8] text-[#57534E]">
          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              Our Commitment
            </h2>
            <p className="m-0">
              At Smokeyhut Delight, we take great pride in the quality of our food and service. We want every customer to be completely satisfied.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              Eligibility for Complaints
            </h2>
            <ul className="list-disc pl-5 m-0 flex flex-col gap-1.5">
              <li>
                Complaints must be made within <strong className="text-[#141210]">4 hours</strong> of delivery
              </li>
              <li>Photo or video evidence may be required</li>
              <li>The delivery rider and dispatch team will verify the claim</li>
            </ul>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              What We Cover
            </h2>
            <ul className="list-disc pl-5 m-0 flex flex-col gap-1.5">
              <li>Wrong order delivered</li>
              <li>Missing items from your order</li>
              <li>Quality issues (undercooked, spoiled, etc.)</li>
            </ul>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              What We Don&apos;t Cover
            </h2>
            <ul className="list-disc pl-5 m-0 flex flex-col gap-1.5">
              <li>Change of mind after delivery</li>
              <li>Complaints made after 4 hours</li>
              <li>Incorrect address provided by customer</li>
            </ul>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              Resolution
            </h2>
            <p className="m-0">
              Valid complaints will be resolved with a replacement order or store credit. Cash refunds are not available. Contact us via Instagram DM or our contact form.
            </p>
          </section>

          <div className="pt-6 border-t border-[#E7E5E4] flex flex-wrap items-center justify-between gap-4">
            <Link
              to="/contact"
              className="smh-btn-micro h-[44px] px-5 rounded-[12px] bg-[#FFF0EE] border border-[#F8B4B3] text-[#C31C1A] font-semibold text-[14px] no-underline inline-flex items-center gap-2 hover:bg-[#C31C1A] hover:text-white"
            >
              <span>Contact Support</span>
              <ArrowRight size={15} className="smh-arrow-right" aria-hidden="true" />
            </Link>
            <a
              href="https://wa.me/2348141748281"
              target="_blank"
              rel="noopener noreferrer"
              className="smh-btn-micro h-[44px] px-5 rounded-[12px] bg-[#25D366] text-white font-semibold text-[14px] no-underline inline-flex items-center gap-2 hover:bg-[#1DA851]"
            >
              <MessageCircle size={16} aria-hidden="true" />
              <span>Chat on WhatsApp</span>
            </a>
          </div>
        </article>
      </div>
    </div>
  );
}
