import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, Smartphone } from 'lucide-react';
import { useDesktopShell } from '../DesktopShellContext';

export default function ConversionBannerSection() {
  const { openInstallModal } = useDesktopShell();

  return (
    <section className="bg-[#141210] pt-16 lg:pt-24 pb-14 sm:pb-16 px-4 sm:px-6">
      <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Card: Smokey Red Ordering & App Conversion */}
        <div className="relative overflow-hidden rounded-[24px] sm:rounded-[28px] bg-gradient-to-br from-[#C31C1A] via-[#B41715] to-[#8C0E0D] border border-white/15 text-white p-8 sm:p-11 flex flex-col justify-between min-h-[420px] sm:min-h-[470px] shadow-[var(--elev-12)]">
          {/* Warm ambient glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#FFEFE9]/12 blur-3xl"
          />

          <div className="relative z-10 flex flex-col items-start gap-5">
            <h2 className="font-[family-name:var(--font-heading)] font-extrabold text-[clamp(2.35rem,3.6vw,3.35rem)] leading-[1.04] tracking-[-0.03em] m-0 max-w-[420px]">
              Place your order in seconds
            </h2>

            <p className="font-[family-name:var(--font-body)] text-[15.5px] sm:text-[16.5px] leading-[1.55] text-white/88 m-0 max-w-[400px]">
              Fresh firewood-grilled guineafowl &amp; smoky rice — delivered hot across Lagos or ready for pickup in Sabo Yaba.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/menu"
                className="smh-btn-micro h-[50px] px-6 rounded-[12px] bg-white text-[#C31C1A] font-semibold text-[15px] no-underline inline-flex items-center gap-2 shadow-sm hover:bg-[#FFF0EE]"
              >
                <span>Order Now</span>
                <ArrowRight size={17} className="smh-arrow-right" aria-hidden="true" />
              </Link>

              <button
                type="button"
                onClick={openInstallModal}
                className="smh-btn-micro h-[50px] px-5 rounded-[12px] bg-[#141210] text-white font-semibold text-[14.5px] border border-white/15 cursor-pointer inline-flex items-center gap-2 hover:bg-black"
              >
                <Smartphone size={16} aria-hidden="true" />
                <span>Get Mobile App</span>
              </button>
            </div>
          </div>

          {/* Bottom Proof Strip paired cleanly alongside bottom-right dish cutout */}
          <div className="relative z-10 pt-7 mt-8 border-t border-white/20 flex flex-wrap items-center gap-x-4 gap-y-2 pr-24 sm:pr-32 text-[12.5px] font-semibold text-[#FFEFE9]">
            <span>Same-Day Lagos</span>
            <span className="text-white/40" aria-hidden="true">•</span>
            <span>Never Frozen</span>
            <span className="text-white/40" aria-hidden="true">•</span>
            <span>Sabo Yaba Hub</span>
          </div>

          <img
            src="/figma-accordion/guineafowl.png"
            alt="Smokeyhut firewood grilled guineafowl"
            className="pointer-events-none select-none absolute -bottom-3 -right-4 w-36 sm:w-44 h-auto object-contain drop-shadow-[0_18px_28px_rgba(0,0,0,0.42)]"
          />
        </div>

        {/* Right Card: Real Smokeyhut Yaba Storefront Photography */}
        <div className="group relative rounded-[24px] sm:rounded-[28px] overflow-hidden min-h-[420px] sm:min-h-[470px] border border-white/15 shadow-[var(--elev-12)]">
          <img
            src="/shop_front.png"
            alt="Smokeyhut Delight storefront at Sabo Yaba Lagos"
            className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/15" />

          <div className="absolute bottom-6 left-6 right-6 z-10 rounded-[18px] bg-white/95 backdrop-blur-md text-[#141210] px-5 py-4 flex items-center justify-between gap-4 shadow-[0_10px_28px_rgba(0,0,0,0.28)]">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-[12px] bg-[#FFF0EE] text-[#C31C1A] inline-flex items-center justify-center shrink-0">
                <MapPin size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="font-[family-name:var(--font-heading)] text-[15px] font-bold truncate">
                  Smokeyhut Yaba Hub
                </div>
                <div className="text-[12.5px] text-[#57534E] truncate">
                  13 McNeil Street, Sabo Yaba, Lagos
                </div>
              </div>
            </div>
            <Link
              to="/contact"
              className="smh-btn-micro h-[40px] px-4 rounded-[10px] bg-[#C31C1A] text-white text-[13px] font-semibold no-underline shrink-0 hover:bg-[#a81716] inline-flex items-center gap-1.5"
            >
              <span>Directions</span>
              <ArrowRight size={14} className="smh-arrow-right" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
