import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Flame, MapPin, MessageCircle, ShoppingBag, Store } from 'lucide-react';
import { writeSavedDeliveryZone } from '../DeliveryAreaSheet';
import { useDesktopShell } from './DesktopShellContext';

const POPULAR_LAGOS_AREAS = [
  'Yaba',
  'Surulere',
  'Ikeja',
  'Lekki',
  'Victoria Island',
  'Gbagada',
  'Festac',
  'Ajah',
];

export default function DesktopFooter() {
  const navigate = useNavigate();
  const { setSelectedZone } = useDesktopShell();

  const handleAreaSelect = (areaName) => {
    const saved = writeSavedDeliveryZone({
      label: areaName,
      zoneName: areaName,
      areaName,
      price: 0,
      isPickup: false,
    });
    setSelectedZone(saved);
    navigate('/menu');
  };

  return (
    <footer className="bg-[#141210] text-white border-t border-white/12">
      <div className="max-w-[1280px] mx-auto px-6">
        {/* Top Hours & Direct Concierge Strip */}
        <div className="py-10 border-b border-white/12 flex flex-wrap items-center justify-between gap-6">
          <div className="flex flex-col gap-1.5">
            <div className="inline-flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-[#f8b4b3]">
              <Flame size={15} className="text-[#c31c1a]" aria-hidden="true" />
              <span>Fresh Firewood Grill Daily</span>
            </div>
            <p className="font-[family-name:var(--font-heading)] font-bold text-[26px] leading-[1.2] tracking-[-0.02em] m-0">
              Open Mon to Sat 8:00 AM to 6:00 PM · Sun 10:00 AM to 5:00 PM
            </p>
          </div>

          <a
            href="https://wa.me/2348141748281"
            target="_blank"
            rel="noopener noreferrer"
            className="smh-btn-micro h-[52px] px-6 rounded-[12px] bg-[#25D366] text-white font-semibold text-[15px] inline-flex items-center gap-2.5 no-underline hover:bg-[#1DA851] shrink-0 shadow-[0_6px_18px_rgba(37,211,102,0.28)]"
          >
            <MessageCircle size={18} aria-hidden="true" />
            <span>Chat on WhatsApp</span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </div>

        {/* 4-Column Hairline Directory Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-b border-white/12">
          {/* Column 1: Brand Lockup */}
          <div className="py-10 lg:py-12 pr-0 sm:pr-6 lg:pr-8 border-b lg:border-b-0 sm:border-r border-white/12 flex flex-col justify-between gap-8">
            <div className="flex flex-col gap-4">
              <Link to="/" className="inline-flex items-center gap-3 no-underline text-white">
                <img src="/logo.svg" alt="Smokeyhut Delight" width="38" height="38" className="w-[38px] h-[38px] object-contain" />
                <span className="font-[family-name:var(--font-heading)] font-bold text-[22px] tracking-[-0.03em]">
                  Smokeyhut <span className="text-[#e25553]">Delight</span>
                </span>
              </Link>
              <p className="text-[14px] leading-[1.6] text-white/70 m-0">
                Authentic firewood grilled guineafowl, smoky rice bowls, palm wine, and chilled drinks prepared fresh every day in Lagos.
              </p>
            </div>

            <div className="flex items-start gap-2.5 text-[13.5px] text-white/80">
              <MapPin size={16} className="text-[#e25553] shrink-0 mt-0.5" aria-hidden="true" />
              <span>13 McNeil Street, Sabo Yaba, Lagos State</span>
            </div>
          </div>

          {/* Column 2: Menu */}
          <div className="py-10 lg:py-12 px-0 sm:pl-6 lg:px-8 border-b lg:border-b-0 lg:border-r border-white/12 flex flex-col gap-4">
            <h3 className="text-[12px] font-bold uppercase tracking-[0.12em] text-white/50 m-0">
              Menu
            </h3>
            <ul className="list-none p-0 m-0 flex flex-col gap-3 text-[14.5px]">
              <li><Link to="/menu" className="text-white/85 no-underline hover:text-[#e25553]">All Menu Items</Link></li>
              <li><Link to="/menu?category=guineafowl" className="text-white/85 no-underline hover:text-[#e25553]">Guinea Fowl</Link></li>
              <li><Link to="/menu?category=foods" className="text-white/85 no-underline hover:text-[#e25553]">Smoky Rice Bowls</Link></li>
              <li><Link to="/menu?category=combo" className="text-white/85 no-underline hover:text-[#e25553]">Combo Packs</Link></li>
              <li><Link to="/menu?category=sides" className="text-white/85 no-underline hover:text-[#e25553]">Sides &amp; Extras</Link></li>
              <li><Link to="/menu?category=drinks" className="text-white/85 no-underline hover:text-[#e25553]">Fresh Drinks</Link></li>
            </ul>
          </div>

          {/* Column 3: Company */}
          <div className="py-10 lg:py-12 px-0 sm:pr-6 lg:px-8 border-b sm:border-b-0 sm:border-r border-white/12 flex flex-col gap-4">
            <h3 className="text-[12px] font-bold uppercase tracking-[0.12em] text-white/50 m-0">
              Company
            </h3>
            <ul className="list-none p-0 m-0 flex flex-col gap-3 text-[14.5px]">
              <li><Link to="/about" className="text-white/85 no-underline hover:text-[#e25553]">Our Story</Link></li>
              <li><Link to="/store-rules" className="text-white/85 no-underline hover:text-[#e25553]">Store Rules</Link></li>
              <li><Link to="/faq" className="text-white/85 no-underline hover:text-[#e25553]">FAQs</Link></li>
              <li><Link to="/contact" className="text-white/85 no-underline hover:text-[#e25553]">Contact Us</Link></li>
              <li><Link to="/orders" className="text-white/85 no-underline hover:text-[#e25553]">Track Orders</Link></li>
              <li><Link to="/privacy" className="text-white/85 no-underline hover:text-[#e25553]">Privacy Policy</Link></li>
              <li><Link to="/refund" className="text-white/85 no-underline hover:text-[#e25553]">Refund Policy</Link></li>
            </ul>
          </div>

          {/* Column 4: Popular Lagos Areas */}
          <div className="py-10 lg:py-12 pl-0 sm:pl-6 lg:pl-8 flex flex-col gap-4">
            <h3 className="text-[12px] font-bold uppercase tracking-[0.12em] text-white/50 m-0">
              Popular Lagos Areas
            </h3>
            <ul className="list-none p-0 m-0 flex flex-col gap-3 text-[14.5px]">
              {POPULAR_LAGOS_AREAS.map((area) => (
                <li key={area}>
                  <button
                    type="button"
                    onClick={() => handleAreaSelect(area)}
                    className="bg-transparent border-0 p-0 text-white/85 text-[14.5px] cursor-pointer hover:text-[#e25553] text-left"
                  >
                    Delivery to {area}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* 2x2 Hairline Social / Action Matrix */}
        <div className="grid grid-cols-1 lg:grid-cols-4 border-b border-white/12">
          <div className="py-5 lg:py-7 lg:pr-8 border-b lg:border-b-0 lg:border-r border-white/12 flex items-center text-[13px] text-white/50">
            Quick Links
          </div>
          <div className="lg:col-span-3 grid grid-cols-1 sm:grid-cols-2">
            <a
              href="https://www.instagram.com/smokeyhut_delight/"
              target="_blank"
              rel="noopener noreferrer"
              className="h-[64px] sm:h-[68px] sm:border-r border-b border-white/12 flex items-center justify-center gap-2.5 text-white no-underline font-medium text-[15px] hover:bg-white/5 transition-colors"
            >
              <span>Instagram · @smokeyhut_delight</span>
              <ArrowUpRight size={15} className="text-white/60" />
            </a>
            <a
              href="https://wa.me/2348141748281"
              target="_blank"
              rel="noopener noreferrer"
              className="h-[64px] sm:h-[68px] border-b border-white/12 flex items-center justify-center gap-2.5 text-white no-underline font-medium text-[15px] hover:bg-white/5 transition-colors"
            >
              <MessageCircle size={16} className="text-[#25D366]" />
              <span>WhatsApp Order Support</span>
            </a>
            <Link
              to="/menu"
              className="h-[64px] sm:h-[68px] border-b sm:border-b-0 sm:border-r border-white/12 flex items-center justify-center gap-2.5 text-white no-underline font-medium text-[15px] hover:bg-white/5 transition-colors"
            >
              <ShoppingBag size={16} className="text-[#e25553]" />
              <span>Order Online Now</span>
            </Link>
            <Link
              to="/contact"
              className="h-[64px] sm:h-[68px] flex items-center justify-center gap-2.5 text-white no-underline font-medium text-[15px] hover:bg-white/5 transition-colors"
            >
              <Store size={16} className="text-[#e25553]" />
              <span>Yaba Store Pickup</span>
            </Link>
          </div>
        </div>

        {/* Bottom Copyright Line */}
        <div className="py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-center text-[13px] text-white/55">
          <span>© {new Date().getFullYear()} Smokeyhut Delight. All rights reserved.</span>
          <span className="inline-flex items-center gap-1.5">
            Grilled fresh over firewood in Lagos, Nigeria <Flame size={14} className="text-[#c31c1a]" aria-hidden="true" />
          </span>
        </div>
      </div>
    </footer>
  );
}
