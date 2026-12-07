import React, { useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePwaInstall } from '../context/PwaInstallContext';

export default function PwaInstallSheet() {
  const {
    shouldShowInstallSheet,
    isIos,
    triggerNativeInstall,
    dismissInstallPrompt,
  } = usePwaInstall();
  const [installing, setInstalling] = useState(false);
  const [showManualHint, setShowManualHint] = useState(false);

  if (!shouldShowInstallSheet) return null;

  const handleInstall = async () => {
    setInstalling(true);
    try {
      const result = await triggerNativeInstall();
      if (result?.outcome === 'unavailable' || result?.outcome === 'error') {
        setShowManualHint(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[360] bg-black/50 flex items-end justify-center"
      onClick={dismissInstallPrompt}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Install Smokeyhut App"
        className="smh-tab-panel w-full max-w-[440px] bg-white rounded-t-[24px] px-[20px] pt-[18px] pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.2)] flex flex-col gap-[16px] font-[family-name:var(--font-body)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-[12px] min-w-0">
            <img
              src="/icons/icon-192.png"
              alt="Smokeyhut Delight"
              width="48"
              height="48"
              className="w-[48px] h-[48px] rounded-[12px] shrink-0 shadow-sm"
            />
            <div className="min-w-0 flex flex-col gap-[2px]">
              <h2 className="font-[family-name:var(--font-heading)] font-bold text-[18px] leading-[1.2] tracking-[-0.03em] text-[#1c1917] m-0">
                {isIos ? 'Add Smokeyhut to Home Screen' : 'Install Smokeyhut App'}
              </h2>
              <p className="text-[13px] leading-[1.35] text-[#57534e] m-0">
                {isIos
                  ? 'Order faster & unlock real-time delivery alerts on your iPhone.'
                  : 'Get 1-tap ordering & real-time rider alerts right on your phone.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissInstallPrompt}
            aria-label="Close install prompt"
            className="w-[30px] h-[30px] rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center cursor-pointer text-[#313131] shrink-0"
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        {isIos ? (
          <div className="rounded-[14px] bg-[#fafaf9] border border-[#e7e5e4] p-[14px] flex flex-col gap-[10px]">
            <div className="flex items-center gap-[10px]">
              <span className="w-[26px] h-[26px] rounded-full bg-[#ffefe9] text-[#c31c1a] text-[12px] font-bold inline-flex items-center justify-center shrink-0">
                1
              </span>
              <span className="text-[13px] text-[#313131] flex items-center gap-1.5 flex-wrap">
                Tap the <Share size={15} className="inline text-[#c31c1a]" aria-hidden="true" /> <strong>Share</strong> button in Safari&apos;s toolbar
              </span>
            </div>
            <div className="flex items-center gap-[10px]">
              <span className="w-[26px] h-[26px] rounded-full bg-[#ffefe9] text-[#c31c1a] text-[12px] font-bold inline-flex items-center justify-center shrink-0">
                2
              </span>
              <span className="text-[13px] text-[#313131] flex items-center gap-1.5 flex-wrap">
                Scroll down and tap <PlusSquare size={15} className="inline text-[#c31c1a]" aria-hidden="true" /> <strong>Add to Home Screen</strong>
              </span>
            </div>
            <div className="flex items-center gap-[10px]">
              <span className="w-[26px] h-[26px] rounded-full bg-[#ffefe9] text-[#c31c1a] text-[12px] font-bold inline-flex items-center justify-center shrink-0">
                3
              </span>
              <span className="text-[13px] text-[#313131]">
                Tap <strong>Add</strong>, then open Smokeyhut from your Home Screen
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#fafaf9] border border-[#e7e5e4] p-[14px] flex items-center gap-[12px]">
            <span className="w-[36px] h-[36px] rounded-full bg-[#ffefe9] text-[#c31c1a] inline-flex items-center justify-center shrink-0">
              <Smartphone size={18} aria-hidden="true" />
            </span>
            <p className="text-[13px] leading-[1.4] text-[#44403c] m-0">
              Opens full-screen like a native app with instant menu loading and live order push notifications.
            </p>
          </div>
        )}

        {showManualHint && !isIos && (
          <div className="rounded-[12px] bg-[#ffefe9] p-[12px] flex flex-col gap-[8px]">
            <p className="text-[12px] font-semibold leading-[1.4] text-[#c31c1a] m-0">
              Your browser blocked the automatic installer. To install manually:
            </p>
            <div className="flex items-center gap-[8px] text-[12px] text-[#313131]">
              <MoreVertical size={14} className="text-[#c31c1a] shrink-0" aria-hidden="true" />
              <span>
                Tap your browser menu in the top-right corner, then tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </span>
            </div>
          </div>
        )}

        <div className="flex items-center gap-[10px]">
          <button
            type="button"
            onClick={dismissInstallPrompt}
            className="h-[46px] px-[16px] rounded-[10px] border border-[#e7e5e4] bg-white text-[#57534e] font-semibold text-[14px] cursor-pointer"
          >
            Maybe later
          </button>
          <button
            type="button"
            disabled={installing}
            onClick={handleInstall}
            className="flex-1 h-[46px] px-[16px] rounded-[10px] border-0 bg-[#c31c1a] text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Download size={16} aria-hidden="true" />
            {installing ? 'Installing...' : 'Install App'}
          </button>
        </div>
      </div>
    </div>
  );
}
