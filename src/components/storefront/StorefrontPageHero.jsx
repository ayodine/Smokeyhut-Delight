import React from 'react';
import { Flame } from 'lucide-react';
import MobilePageBackHeader from '../MobilePageBackHeader';

export default function StorefrontPageHero({
  eyebrow,
  title,
  accentTitle = '',
  subtitle = '',
  meta = '',
}) {
  return (
    <>
      <MobilePageBackHeader title={eyebrow || title} />
      <section className="smh-page-hero bg-gradient-to-b from-[#FFF0EE] via-[#FFF9F7] to-[#FAFAF8] border-b border-[#E7E5E4] pt-10 pb-10 sm:pb-12 px-4 sm:px-6 text-center">
      <div className="max-w-[920px] mx-auto flex flex-col items-center">
        {eyebrow && (
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#F8B4B3] text-[#C31C1A] text-[12px] font-bold uppercase tracking-[0.08em] mb-4 shadow-xs">
            <Flame size={13} aria-hidden="true" />
            <span>{eyebrow}</span>
          </span>
        )}

        <h1 className="font-[family-name:var(--font-heading)] font-extrabold text-[clamp(2.2rem,4vw,3.4rem)] leading-[1.08] tracking-[-0.03em] text-[#141210] m-0">
          {title}
          {accentTitle && <span className="text-[#C31C1A]">{accentTitle}</span>}
        </h1>

        {subtitle && (
          <p className="mt-3.5 font-[family-name:var(--font-body)] text-[16px] sm:text-[17.5px] leading-[1.6] text-[#57534E] max-w-[560px] m-0">
            {subtitle}
          </p>
        )}

        {meta && (
          <div className="mt-3 font-[family-name:var(--font-body)] text-[13px] font-semibold text-[#78716C]">
            {meta}
          </div>
        )}
      </div>
    </section>
    </>
  );
}
