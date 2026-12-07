import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function DesktopFlowFrame({ children }) {
  return (
    <div className="min-h-[calc(100vh-140px)] bg-gradient-to-b from-[#FFF0EE]/55 via-[#FAFAF8] to-[#FAFAF8] pt-[112px] pb-20 px-4 sm:px-6">
      <div className="max-w-[640px] mx-auto mb-4 flex items-center justify-between">
        <Link
          to="/menu"
          className="group inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#57534E] no-underline hover:text-[#C31C1A] transition-colors"
        >
          <ArrowLeft size={15} className="smh-arrow-left" aria-hidden="true" />
          <span>Back to Menu</span>
        </Link>
      </div>
      <div className="max-w-[640px] mx-auto bg-white rounded-[28px] border-2 border-[#141210]/10 shadow-[0_18px_48px_rgba(20,18,16,0.08)] overflow-clip desktop-flow-stage">
        {children}
      </div>
    </div>
  );
}
