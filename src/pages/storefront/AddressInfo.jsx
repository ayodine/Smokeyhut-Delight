import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MapPin, Search } from 'lucide-react';
import { publicSupabase } from '../../lib/supabase';
import {
  fetchDeliveryZones,
  fetchFlatAreas,
  matchDeliveryZone,
  suggestDeliveryZonesForAddress,
} from '../../lib/deliveryMatcher';
import { readSavedDeliveryZone, writeSavedDeliveryZone } from '../../components/DeliveryAreaSheet';
import { readSavedAddress, writeSavedAddress } from '../../lib/onboardingProfile';
import { useToast } from '../../context/ToastContext';
import { DSDropdown } from '../../components/ui';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

const toSentenceCase = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
};

const STATES = ['Lagos State', 'Ogun State', 'Abuja (FCT)', 'Oyo State'];
const BUILDING_TYPES = ['Apartment / Flat', 'House / Duplex', 'Office / Commercial', 'Estate / Gated'];

export default function AddressInfo() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const initialAddr = useMemo(() => readSavedAddress() || {}, []);
  const initialZone = useMemo(() => readSavedDeliveryZone() || {}, []);
  const forceZonePicker = searchParams.get('pick') === 'zone';

  const [zones, setZones] = useState([]);
  const [flatAreas, setFlatAreas] = useState([]);
  const [loadingZones, setLoadingZones] = useState(true);

  const [selectedZone, setSelectedZone] = useState(() => {
    const isInitialPickup = Boolean(initialAddr.isPickup || initialZone.isPickup || /pickup/i.test(String(initialZone.label || '')));
    if (isInitialPickup) return null;
    const label = initialAddr.areaName || initialZone.areaName || initialZone.label || '';
    if (!label) return null;
    return {
      areaId: initialAddr.areaId ?? initialZone.areaId ?? null,
      zoneId: initialAddr.zoneId ?? initialZone.zoneId ?? null,
      areaName: label,
      zoneName: initialAddr.zoneName || initialZone.zoneName || '',
      price: Number(initialAddr.price || initialZone.price || 0),
    };
  });

  const [isSearchingZone, setIsSearchingZone] = useState(() => Boolean(forceZonePicker || !selectedZone));
  const [isSearchFieldActive, setIsSearchFieldActive] = useState(() => Boolean(forceZonePicker || !selectedZone));
  const [zoneQuery, setZoneQuery] = useState('');
  const [streetAddress, setStreetAddress] = useState(
    !initialAddr.isPickup ? (initialAddr.street || initialAddr.details || '') : ''
  );
  const [stateName, setStateName] = useState(initialAddr.state || '');
  const [buildingType, setBuildingType] = useState(initialAddr.buildingType || '');
  const [additionalDetails, setAdditionalDetails] = useState(initialAddr.additionalDetails || '');

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchDeliveryZones(publicSupabase),
      fetchFlatAreas(publicSupabase),
    ])
      .then(([zoneRows, areaRows]) => {
        if (!cancelled) {
          setZones(zoneRows || []);
          setFlatAreas(areaRows || []);
          setLoadingZones(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingZones(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const liveAreas = useMemo(() => {
    return flatAreas
      .filter((a) => {
        const name = String(a?.name || '').trim();
        return name.length > 0 && !/zone$/i.test(name) && !/^₦/.test(name);
      })
      .map((a) => ({
        areaId: a.id ?? null,
        zoneId: a.zone_id ?? null,
        areaName: toSentenceCase(a.name),
        zoneName: a.zone_name,
        price: Number(a.price || 0),
      }));
  }, [flatAreas]);

  // Refresh selectedZone price from live DB zones so stale 0 fees never linger
  useEffect(() => {
    if (!selectedZone?.areaName || liveAreas.length === 0) return;
    const target = selectedZone.areaName.trim().toLowerCase();
    const targetZone = String(selectedZone.zoneName || '').trim().toLowerCase();
    const liveHit =
      (selectedZone.areaId != null && liveAreas.find((a) => String(a.areaId) === String(selectedZone.areaId))) ||
      (targetZone && liveAreas.find((a) => a.areaName.trim().toLowerCase() === target && String(a.zoneName || '').trim().toLowerCase() === targetZone)) ||
      liveAreas.find((a) => a.areaName.trim().toLowerCase() === target);
    if (
      liveHit &&
      (Number(liveHit.price) !== Number(selectedZone.price) ||
        liveHit.zoneName !== selectedZone.zoneName ||
        liveHit.areaId !== selectedZone.areaId)
    ) {
      setSelectedZone((prev) =>
        prev
          ? {
              ...prev,
              areaId: liveHit.areaId,
              zoneId: liveHit.zoneId,
              zoneName: liveHit.zoneName,
              price: liveHit.price,
            }
          : prev
      );
    }
  }, [liveAreas, selectedZone?.areaId, selectedZone?.areaName, selectedZone?.price, selectedZone?.zoneName]);

  const filteredAreas = useMemo(() => {
    const q = zoneQuery.trim().toLowerCase();
    if (!q) return liveAreas;
    const rank = (a) => {
      const n = a.areaName.toLowerCase().trim();
      if (n === q) return 4;
      if (n.startsWith(q)) return 3;
      if (n.includes(q)) return 2;
      return String(a.zoneName || '').toLowerCase().includes(q) ? 1 : 0;
    };
    const exact = liveAreas
      .filter((a) => a.areaName.toLowerCase().includes(q) || String(a.zoneName || '').toLowerCase().includes(q))
      .sort((a, b) => {
        const diff = rank(b) - rank(a);
        if (diff !== 0) return diff;
        if (a.areaName.length !== b.areaName.length) return a.areaName.length - b.areaName.length;
        return a.areaName.localeCompare(b.areaName);
      });
    if (exact.length > 0) return exact;
    const matched = matchDeliveryZone(q, zones);
    if (matched.length > 0) {
      return matched.map((m) => ({
        areaId: m.area?.id ?? null,
        zoneId: m.zone?.id ?? null,
        areaName: toSentenceCase(m.area?.name || m.zone.name),
        zoneName: m.zone.name,
        price: Number(m.zone.price || 0),
      }));
    }
    return [];
  }, [zoneQuery, liveAreas, zones]);

  const addressSuggestion = useMemo(
    () => suggestDeliveryZonesForAddress(zoneQuery, liveAreas, zones),
    [zoneQuery, liveAreas, zones]
  );

  const handleSelectZone = (item, prefillStreet = '') => {
    setSelectedZone(item);
    if (prefillStreet) {
      setStreetAddress(prefillStreet);
    }
    setIsSearchingZone(false);
    setZoneQuery('');
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (!selectedZone?.areaName || Number(selectedZone.price || 0) <= 0) {
      setIsSearchingZone(true);
      setIsSearchFieldActive(true);
      showToast('Delivery zone required', 'Please select your Lagos delivery zone first.', 'error');
      return;
    }
    if (!streetAddress.trim() || streetAddress.trim().length < 3) {
      showToast('Street address required', 'Please enter your full street address for delivery.', 'error');
      return;
    }

    const addressPayload = {
      areaId: selectedZone.areaId ?? null,
      zoneId: selectedZone.zoneId ?? null,
      areaName: selectedZone.areaName,
      zoneName: selectedZone.zoneName,
      price: Number(selectedZone.price),
      isPickup: false,
      street: streetAddress.trim(),
      details: streetAddress.trim(),
      state: stateName || 'Lagos State',
      buildingType,
      additionalDetails: additionalDetails.trim(),
      label: selectedZone.areaName,
    };

    writeSavedDeliveryZone({
      areaId: selectedZone.areaId ?? null,
      zoneId: selectedZone.zoneId ?? null,
      areaName: selectedZone.areaName,
      zoneName: selectedZone.zoneName,
      price: Number(selectedZone.price),
      isPickup: false,
      label: selectedZone.areaName,
    });
    writeSavedAddress(addressPayload);
    showToast('Address saved', `${selectedZone.areaName} delivery details updated.`, 'success');

    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  return (
    <div className="fig67-address-page smh-sticky-parent bg-white min-h-dvh mx-[20px] pt-0 pb-[104px] px-0 flex flex-col gap-[24px] font-[family-name:var(--font-body)]">
      {/* Sticky Header: Back + Address Info + Zone Search Bar (when searching zones) */}
      <div className="smh-sticky-header">
        <div className="smh-sticky-header-inner flex flex-col gap-[12px]">
          <button
            type="button"
            onClick={handleBack}
            className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
            aria-label="Go back"
          >
            <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
          </button>

          <h1 className="font-[family-name:var(--font-heading)] font-bold text-[24px] leading-[34px] tracking-[-0.0417em] text-[#1c1917] m-0">
            Address info
          </h1>

          {(isSearchingZone || !selectedZone) && (
            <div className="h-[52px] rounded-[8px] bg-[#f5f5f4] px-4 flex items-center gap-2 border-[1.5px] border-transparent focus-within:border-[var(--ds-red-600)] transition-colors">
              <Search size={20} color="#57534E" strokeWidth={1.9} aria-hidden="true" />
              <label htmlFor="delivery-zone-search" className="sr-only">
                Enter your area or delivery zone
              </label>
              <input
                id="delivery-zone-search"
                type="search"
                value={zoneQuery}
                onFocus={() => setIsSearchFieldActive(true)}
                onClick={() => setIsSearchFieldActive(true)}
                onChange={(e) => setZoneQuery(e.target.value)}
                placeholder="Enter your area or delivery zone"
                autoFocus
                className="flex-1 min-w-0 border-0 bg-transparent font-[family-name:var(--font-body)] text-[16px] tracking-[-0.03em] text-[#1c1917] placeholder:text-[#a8a29e] !outline-none focus:!outline-none focus:!shadow-none"
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-[20px]">
        {isSearchingZone || !selectedZone ? (
          /* Search State (matching PNG) */
          <div className="flex flex-col gap-3">
            {(isSearchFieldActive || zoneQuery.trim().length > 0) && (
              <div className="flex flex-col gap-3">
                {loadingZones ? (
                  <p className="text-[14px] text-[#78716c] py-3 m-0">Loading Lagos delivery zones...</p>
                ) : (
                  <>
                    {filteredAreas.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[12px] font-medium text-[#78716c] px-1">
                          {zoneQuery.trim() ? 'Matching delivery zones' : 'Select your delivery zone'}
                        </span>
                        <div className="flex flex-col divide-y divide-[#f5f5f4]">
                          {filteredAreas.map((item) => (
                            <button
                              key={`${item.zoneName}-${item.areaName}`}
                              type="button"
                              onClick={() => handleSelectZone(item)}
                              className="w-full py-3.5 px-1 bg-transparent border-0 flex items-center justify-between text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5">
                                <img src="/figma-home/header-location.svg" width="18" height="18" alt="" aria-hidden="true" />
                                <div>
                                  <div className="text-[15px] font-medium text-[#1c1917]">{item.areaName}</div>
                                  {item.zoneName && (
                                    <div className="text-[12px] text-[#78716c]">{item.zoneName}</div>
                                  )}
                                </div>
                              </div>
                              <span className="text-[14px] font-semibold text-[#1c1917]">
                                {item.price > 0 ? fmt(item.price) : 'Free'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {addressSuggestion.fullAddressDetected && addressSuggestion.suggestions.length > 0 && (
                      <div className="rounded-[12px] bg-[#fff5f4] border border-[#f8d7d6] p-3 flex flex-col gap-2">
                        <div className="flex items-start gap-2">
                          <MapPin size={16} color="#C31C1A" className="shrink-0 mt-0.5" aria-hidden="true" />
                          <div>
                            <strong className="block text-[13px] font-semibold text-[#1c1917]">
                              Suggested delivery zone to select
                            </strong>
                            <span className="block text-[12px] text-[#57534e]">
                              Tap your zone below — we will keep your street address ready on the next step.
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-col divide-y divide-[#f3e4e3]">
                          {addressSuggestion.suggestions.map((s, idx) => (
                            <button
                              key={`addr-suggest-${s.areaName}-${idx}`}
                              type="button"
                              onClick={() => handleSelectZone(s, zoneQuery.trim())}
                              className="w-full py-2.5 px-1 bg-transparent border-0 flex items-center justify-between text-left cursor-pointer"
                            >
                              <div>
                                <div className="text-[14px] font-medium text-[#1c1917]">{s.areaName}</div>
                                {s.zoneName && <div className="text-[12px] text-[#78716c]">{s.zoneName}</div>}
                              </div>
                              <span className="text-[13px] font-semibold text-[#c31c1a]">
                                {s.price > 0 ? fmt(s.price) : 'Free'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {filteredAreas.length === 0 && !addressSuggestion.fullAddressDetected && (
                      <p className="text-[14px] text-[#78716c] py-3 m-0">
                        No matching delivery zone found. Try Abule Egba, Yaba, Ikeja, Lekki, or Surulere.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Expanded Form State (matching PNG) */
          <form id="fig67-address-form" onSubmit={handleSave} className="flex flex-col gap-[16px]">
            {/* Selected Zone Row */}
            <button
              type="button"
              onClick={() => {
                setIsSearchingZone(true);
                setIsSearchFieldActive(true);
              }}
              className="w-full bg-transparent border-0 p-0 flex items-center justify-between cursor-pointer text-left"
            >
              <div className="flex items-center gap-[10px]">
                <img src="/figma-home/header-location.svg" width="24" height="24" alt="" aria-hidden="true" className="shrink-0" />
                <div className="flex flex-col gap-[2px]">
                  <span className="text-[12px] font-medium leading-[16px] text-[#78716c]">Zone</span>
                  <span className="text-[16px] font-medium leading-[1.2] tracking-[-0.03em] text-[#1c1917]">
                    {selectedZone.areaName}
                  </span>
                </div>
              </div>
              <span className="w-[22px] h-[22px] rounded-full border border-[#44403c] inline-flex items-center justify-center shrink-0">
                <img src="/figma-home/cat-circle-chevron.svg" width="16" height="16" alt="" aria-hidden="true" className="-rotate-90" />
              </span>
            </button>

            <hr className="border-0 border-t border-[#e7e5e4] m-0" />

            {/* Address Fields */}
            <div className="flex flex-col gap-[16px]">
              <input
                type="text"
                value={streetAddress}
                onChange={(e) => setStreetAddress(e.target.value)}
                placeholder="Street Address"
                required
                className="w-full h-[54px] rounded-[8px] bg-[#f5f5f4] border-0 px-3 font-[family-name:var(--font-body)] text-[16px] tracking-[-0.04em] text-[#1c1917] placeholder:text-[#a8a29e] outline-none"
              />

              <DSDropdown
                id="address-state"
                placeholder="State"
                options={STATES}
                value={stateName}
                onChange={setStateName}
                triggerClassName="!h-[54px] !rounded-[8px] !bg-[#f5f5f4] !border-0 !px-3 !text-[16px] !tracking-[-0.04em]"
              />

              <DSDropdown
                id="address-building-type"
                placeholder="Building type"
                options={BUILDING_TYPES}
                value={buildingType}
                onChange={setBuildingType}
                triggerClassName="!h-[54px] !rounded-[8px] !bg-[#f5f5f4] !border-0 !px-3 !text-[16px] !tracking-[-0.04em]"
              />

              <textarea
                value={additionalDetails}
                onChange={(e) => setAdditionalDetails(e.target.value)}
                placeholder="Additional Details"
                className="w-full h-[139px] rounded-[8px] bg-[#f5f5f4] border-0 p-3 font-[family-name:var(--font-body)] text-[16px] tracking-[-0.04em] text-[#1c1917] placeholder:text-[#a8a29e] outline-none resize-none"
              />
            </div>
          </form>
        )}
      </div>

      {/* Fixed Bottom Save Button */}
      {selectedZone && !isSearchingZone && (
        <div className="fixed inset-x-0 bottom-0 z-[290] mx-auto w-full max-w-[440px] px-[20px] pt-2 pb-[max(16px,env(safe-area-inset-bottom))] bg-white">
          <button
            type="submit"
            form="fig67-address-form"
            className="w-full h-[54px] rounded-[8px] bg-[var(--ds-red-600)] text-white border-0 font-[family-name:var(--font-body)] font-medium text-[16px] tracking-[-0.03em] flex items-center justify-center cursor-pointer"
          >
            Save Address
          </button>
        </div>
      )}
    </div>
  );
}
