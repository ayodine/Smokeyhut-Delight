import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MessageCircle } from 'lucide-react';
import StorefrontPageHero from '../../components/storefront/StorefrontPageHero';
import { useSEO } from '../../hooks/useSEO';

export default function Privacy() {
  useSEO({
    title: 'Privacy Policy',
    description:
      'Read our privacy policy to understand how Smokeyhut Delight handles your personal data and order information.',
    path: '/privacy',
  });

  return (
    <div className="bg-[#FAFAF8]">
      <StorefrontPageHero
        eyebrow="Legal"
        title="Privacy "
        accentTitle="Policy"
        meta="Last updated: January 2025"
      />

      <div className="max-w-[840px] mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <article className="rounded-[24px] bg-white border border-[#E7E5E4] shadow-[var(--elev-4)] p-7 sm:p-11 flex flex-col gap-6 font-[family-name:var(--font-body)] text-[15px] leading-[1.8] text-[#57534E]">
          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              1. Information We Collect
            </h2>
            <p className="m-0">
              When you place an order with Smokeyhut Delight, we collect your name, phone number, delivery address, and order details. This information is used solely to process and deliver your order.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              2. How We Use Your Information
            </h2>
            <ul className="list-disc pl-5 m-0 flex flex-col gap-1.5">
              <li>To process and fulfill your orders</li>
              <li>To contact you regarding delivery updates</li>
              <li>To resolve complaints or disputes</li>
              <li>To improve our service and customer experience</li>
            </ul>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              3. Information Sharing
            </h2>
            <p className="m-0">
              We do not sell, trade, or share your personal data with third parties, except our delivery partners who require your address and phone number to complete your order.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              4. Data Security
            </h2>
            <p className="m-0">
              Your personal information is stored securely. We take reasonable steps to protect your data from unauthorized access.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              5. Your Rights
            </h2>
            <p className="m-0">
              You may request deletion of your personal data at any time by contacting us via our Instagram DM (
              <strong className="text-[#141210]">@smokeyhut_delight</strong>) or through our contact form.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#C31C1A] m-0">
              6. Contact
            </h2>
            <p className="m-0">
              Questions about this policy? Reach us at <strong className="text-[#141210]">@smokeyhut_delight</strong> on Instagram.
            </p>
          </section>

          <div className="pt-6 border-t border-[#E7E5E4] flex flex-wrap items-center justify-between gap-4">
            <Link
              to="/contact"
              className="smh-btn-micro h-[44px] px-5 rounded-[12px] bg-[#FFF0EE] border border-[#F8B4B3] text-[#C31C1A] font-semibold text-[14px] no-underline inline-flex items-center gap-2 hover:bg-[#C31C1A] hover:text-white"
            >
              <span>Contact Us</span>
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
