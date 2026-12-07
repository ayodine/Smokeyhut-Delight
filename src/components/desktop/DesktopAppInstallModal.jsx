import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';
import { usePwaInstall } from '../../context/PwaInstallContext';

const STOREFRONT_URL = 'https://smokeyhutdelight.com';

export default function DesktopAppInstallModal({ isOpen, onClose }) {
  const { canPromptNative, triggerNativeInstall, isInstalled } = usePwaInstall();
  const [copied, setCopied] = useState(false);
  const [qrFailed, setQrFailed] = useState(false);
  const [installing, setInstalling] = useState(false);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(STOREFRONT_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      /* clipboard unavailable */
    }
  };

  const handleDesktopInstall = async () => {
    setInstalling(true);
    try {
      await triggerNativeInstall();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[450] bg-black/55 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Get the Smokeyhut Mobile App"
        className="w-full max-w-[460px] bg-white rounded-[28px] p-7 shadow-[var(--elev-12)] border-2 border-[#141210]/12 flex flex-col gap-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/icons/icon-192.png"
              alt="Smokeyhut Delight"
              width="48"
              height="48"
              className="w-12 h-12 rounded-[12px] shadow-sm shrink-0"
            />
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#c31c1a] block">
                Mobile Web App
              </span>
              <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] leading-[1.2] tracking-[-0.03em] text-[#141210] m-0">
                Get Smokeyhut on your phone
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close mobile app modal"
            className="w-9 h-9 rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center cursor-pointer text-[#141210] hover:bg-[#e7e5e4]"
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <p className="text-[14px] leading-[1.55] text-[#57534e] m-0">
          Scan with your phone camera to open Smokeyhut Delight on iPhone or Android and add it to your Home Screen for one tap ordering and live rider alerts.
        </p>

        <div className="rounded-[20px] bg-[#fafaf8] border border-[#e7e5e4] p-5 flex items-center gap-5">
          <div className="w-[124px] h-[124px] rounded-[14px] bg-white border border-[#e7e5e4] p-2 flex items-center justify-center shrink-0">
            {!qrFailed ? (
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(STOREFRONT_URL)}`}
                alt="QR code to open Smokeyhut Delight mobile app"
                width="108"
                height="108"
                className="w-full h-full object-contain rounded-[6px]"
                onError={() => setQrFailed(true)}
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center gap-1.5 text-[#57534e]">
                <Smartphone size={28} className="text-[#c31c1a]" />
                <span className="text-[11px] font-semibold">smokeyhutdelight.com</span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 text-[13px] text-[#44403c]">
            <div className="font-semibold text-[#141210]">Quick mobile setup</div>
            <div>1. Open {STOREFRONT_URL.replace('https://', '')} on Safari or Chrome</div>
            <div>2. Tap Share or browser menu</div>
            <div>3. Tap Add to Home Screen</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleCopy}
            className="smh-btn-micro flex-1 h-[46px] rounded-[12px] border border-[#cbd5e1] bg-white text-[#141210] font-semibold text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-[#fafaf8]"
          >
            {copied ? <Check size={16} className="text-[#16a34a]" /> : <Copy size={16} />}
            <span>{copied ? 'Link copied' : 'Copy store link'}</span>
          </button>

          {canPromptNative && !isInstalled && (
            <button
              type="button"
              disabled={installing}
              onClick={handleDesktopInstall}
              className="smh-btn-micro flex-1 h-[46px] rounded-[12px] border-0 bg-[#c31c1a] text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-[#a81716] disabled:opacity-60"
            >
              <Download size={16} />
              <span>{installing ? 'Installing...' : 'Install on Chrome'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
