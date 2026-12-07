import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Flame, Plus, ShoppingCart } from 'lucide-react';
import { writeSavedDeliveryZone } from '../../DeliveryAreaSheet';
import { useDesktopShell } from '../DesktopShellContext';
import { LAGOS_MAP_PINS, resolvePinZoneInfo, resolveRootCategoryId } from '../desktopHelpers';
import LagosCoverageMap from '../LagosCoverageMap';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

function SetAreaActionButton({ resolvedInfo, activePin, isCurrentlySaved, onSetPinAsArea }) {
  return (
    <button
      type="button"
      onClick={onSetPinAsArea}
      aria-label={`Set ${resolvedInfo.label} as my area`}
      aria-pressed={isCurrentlySaved}
      className={`smh-btn-micro h-[46px] px-6 rounded-[14px] font-semibold text-[14px] whitespace-nowrap cursor-pointer inline-flex items-center gap-2 border-2 shadow-[0_10px_28px_rgba(0,0,0,0.32)] ${
        isCurrentlySaved
          ? 'border-[#C31C1A] bg-[#C31C1A] text-white hover:bg-[#a81716] hover:border-[#a81716]'
          : 'border-[#C31C1A] bg-white/92 backdrop-blur-md text-[#C31C1A] hover:bg-[#C31C1A] hover:text-white'
      }`}
    >
      {isCurrentlySaved ? (
        <>
          <Check size={15} aria-hidden="true" />
          <span>{`${activePin.name} Selected`}</span>
        </>
      ) : (
        <>
          <span>{`Set ${activePin.name} as My Area`}</span>
          {resolvedInfo.price != null && (
            <span className="opacity-85 font-bold">{`· ${fmt(resolvedInfo.price)}`}</span>
          )}
        </>
      )}
    </button>
  );
}

export default function LagosCoverageSection({ zones = [], products = [], categories = [], onQuickOrder }) {
  const { selectedZone, setSelectedZone } = useDesktopShell();
  const [activePinId, setActivePinId] = useState('yaba');
  const [isExpanded, setIsExpanded] = useState(false);

  const activePin = useMemo(
    () => LAGOS_MAP_PINS.find((p) => p.id === activePinId) || LAGOS_MAP_PINS[0],
    [activePinId]
  );

  const resolvedInfo = useMemo(
    () => resolvePinZoneInfo(activePin.name, zones),
    [activePin.name, zones]
  );

  const isCurrentlySaved = Boolean(
    selectedZone &&
      !selectedZone.isPickup &&
      String(selectedZone.label || '').toLowerCase().includes(activePin.name.toLowerCase())
  );

  useEffect(() => {
    if (!isExpanded) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExpanded]);

  const quickOrderItems = useMemo(() => {
    const priorityOrder = new Map([
      ['guineafowl', 0],
      ['foods', 1],
      ['combo', 2],
      ['chicken', 3],
      ['drinks', 4],
      ['sides', 5],
    ]);
    const isUtilityItem = (p) =>
      /\b(extra\s*bag|packaging|takeaway\s*pack)\b/i.test(String(p?.name || ''));

    return [...products]
      .filter((p) => !isUtilityItem(p))
      .sort((a, b) => {
        const ra = priorityOrder.get(resolveRootCategoryId(a?.category_id, categories)) ?? 99;
        const rb = priorityOrder.get(resolveRootCategoryId(b?.category_id, categories)) ?? 99;
        return ra - rb;
      })
      .slice(0, 10);
  }, [products, categories]);

  const handleSetPinAsArea = () => {
    const saved = writeSavedDeliveryZone({
      label: resolvedInfo.label,
      zoneName: resolvedInfo.zoneName,
      areaName: resolvedInfo.areaName,
      areaId: resolvedInfo.areaId,
      zoneId: resolvedInfo.zoneId,
      price: Number(resolvedInfo.price || 0),
      isPickup: false,
    });
    setSelectedZone(saved);
  };

  return (
    <section id="delivery-areas" className="bg-white py-16 sm:py-24 scroll-mt-24">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
        <div className="rounded-[24px] sm:rounded-[28px] border-[3px] border-[#141210] bg-white shadow-[var(--elev-8)] overflow-hidden grid grid-cols-1 lg:grid-cols-[1.35fr_1fr]">
          {/* Left Column (~58%): Full-Bleed 3D Lagos Satellite Map + Controls + Set Area Action */}
          <div className="relative bg-[#182430] border-b-[3px] lg:border-b-0 lg:border-r-[3px] border-[#141210] min-h-[480px] lg:min-h-[600px] overflow-hidden">
            {!isExpanded && (
              <LagosCoverageMap
                pins={LAGOS_MAP_PINS}
                activePinId={activePinId}
                onSelectPin={setActivePinId}
                isExpanded={false}
                onToggleExpand={() => setIsExpanded(true)}
                className="w-full h-full min-h-[480px] lg:min-h-[600px]"
              />
            )}

            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[440] pointer-events-auto">
              <SetAreaActionButton
                resolvedInfo={resolvedInfo}
                activePin={activePin}
                isCurrentlySaved={isCurrentlySaved}
                onSetPinAsArea={handleSetPinAsArea}
              />
            </div>
          </div>

          {/* Right Column (~42%): Live Bestsellers & Quick Order List */}
          <div className="flex flex-col bg-white max-h-[600px]">
            <div className="px-6 py-5 border-b-[3px] border-[#141210] flex items-center">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C31C1A]" aria-hidden="true" />
                <span className="font-[family-name:var(--font-heading)] font-bold text-[19px] text-[#141210]">
                  Live Grill Menu
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#E7E5E4]">
              {quickOrderItems.length > 0 ? (
                quickOrderItems.map((item) => (
                  <div
                    key={item.id}
                    className="px-6 py-4 flex items-center justify-between gap-3.5 hover:bg-[#FAFAF8] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <img
                        src={item.image || '/HERO.png'}
                        alt={item.name}
                        className="w-12 h-12 rounded-[10px] object-cover bg-[#F5F5F4] border-[3px] border-[#141210] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[14.5px] font-semibold text-[#1C1917] truncate">
                          {item.name}
                        </div>
                        <div className="text-[13px] font-bold text-[#C31C1A] mt-0.5">
                          {fmt(item.price)}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onQuickOrder?.(item)}
                      aria-label={`Order ${item.name}`}
                      className="smh-btn-micro w-9 h-9 rounded-full bg-[#FFF0EE] border border-[#f8b4b3] text-[#C31C1A] inline-flex items-center justify-center cursor-pointer hover:bg-[#C31C1A] hover:text-white shrink-0"
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-[#78716C] flex flex-col items-center gap-3">
                  <Flame size={28} className="text-[#C31C1A]" />
                  <p className="text-[14px] m-0">Loading fresh menu items...</p>
                </div>
              )}
            </div>

            <div className="p-5 border-t-[3px] border-[#141210] bg-[#FAFAF8]">
              <Link
                to="/menu"
                className="smh-btn-micro w-full h-[46px] rounded-[12px] bg-[#C31C1A] text-white font-semibold text-[14.5px] no-underline inline-flex items-center justify-center gap-2 hover:bg-[#a81716]"
              >
                <ShoppingCart size={16} aria-hidden="true" />
                <span>Explore Full Menu</span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Expanded Fullscreen Lagos Coverage Map Overlay */}
      {isExpanded && (
        <div
          className="fixed inset-0 z-[480] bg-black/55 backdrop-blur-xs p-4 sm:p-6 flex items-stretch justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Expanded Lagos delivery area map"
          onClick={() => setIsExpanded(false)}
        >
          <div
            className="relative w-full h-full rounded-[28px] overflow-hidden border-[3px] border-[#141210] bg-[#182430] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <LagosCoverageMap
              pins={LAGOS_MAP_PINS}
              activePinId={activePinId}
              onSelectPin={setActivePinId}
              isExpanded
              onToggleExpand={() => setIsExpanded(false)}
              className="w-full h-full"
            />

            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[450] pointer-events-auto">
              <SetAreaActionButton
                resolvedInfo={resolvedInfo}
                activePin={activePin}
                isCurrentlySaved={isCurrentlySaved}
                onSetPinAsArea={handleSetPinAsArea}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
