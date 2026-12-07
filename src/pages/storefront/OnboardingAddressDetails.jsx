import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { DSDropdown } from '../../components/ui';
import { readSavedDeliveryZone, writeSavedDeliveryZone } from '../../components/DeliveryAreaSheet';
import {
  markOnboardingSeen,
  readSavedAddress,
  writeSavedAddress,
} from '../../lib/onboardingProfile';
import { useToast } from '../../context/ToastContext';

const STATES = ['Lagos State', 'Ogun State', 'Abuja (FCT)', 'Oyo State'];
const BUILDING_TYPES = [
  'House / Duplex',
  'Apartment / Flat',
  'Office / Commercial',
  'Estate / Gated',
];

export default function OnboardingAddressDetails() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  const existingSaved = readSavedAddress();
  const savedZone = readSavedDeliveryZone();
  const routeState = location.state || {};

  const areaId =
    routeState.areaId ??
    (!existingSaved?.isPickup ? existingSaved?.areaId : null) ??
    (!savedZone?.isPickup ? savedZone?.areaId : null) ??
    null;
  const zoneId =
    routeState.zoneId ??
    (!existingSaved?.isPickup ? existingSaved?.zoneId : null) ??
    (!savedZone?.isPickup ? savedZone?.zoneId : null) ??
    null;
  const areaName =
    routeState.areaName ||
    (!existingSaved?.isPickup ? existingSaved?.areaName : '') ||
    (!savedZone?.isPickup ? savedZone?.areaName || savedZone?.label : '') ||
    '';
  const zoneName =
    routeState.zoneName ||
    (!existingSaved?.isPickup ? existingSaved?.zoneName : '') ||
    (!savedZone?.isPickup ? savedZone?.zoneName : '') ||
    '';
  const price = Number(
    routeState.price ?? (!existingSaved?.isPickup ? existingSaved?.price : undefined) ?? (!savedZone?.isPickup ? savedZone?.price : undefined) ?? 0
  );
  const isPickup = Boolean(
    routeState.isPickup ??
      (existingSaved && !routeState.areaName ? existingSaved.isPickup : false)
  );

  const [streetAddress, setStreetAddress] = useState(
    routeState.initialStreet || existingSaved?.street || existingSaved?.details || ''
  );
  const [stateName, setStateName] = useState(existingSaved?.state || '');
  const [buildingType, setBuildingType] = useState(
    existingSaved?.buildingType || ''
  );
  const [additionalDetails, setAdditionalDetails] = useState(
    existingSaved?.additionalDetails || ''
  );

  const handleSaveAddress = (e) => {
    e.preventDefault();
    if (!isPickup && (!areaName || price <= 0)) {
      showToast('Select a delivery zone', 'Please pick your Lagos delivery area first.', 'error');
      navigate('/onboarding');
      return;
    }
    if (!isPickup && !streetAddress.trim()) {
      showToast('Street address required', 'Please enter your street address for delivery.', 'error');
      return;
    }
    writeSavedDeliveryZone({
      areaId,
      zoneId,
      areaName,
      zoneName,
      price,
      isPickup,
      label: areaName,
    });
    writeSavedAddress({
      areaId,
      zoneId,
      areaName,
      zoneName,
      price,
      isPickup,
      label: areaName,
      street: streetAddress.trim(),
      details: streetAddress.trim(),
      state: stateName || 'Lagos State',
      buildingType,
      additionalDetails: additionalDetails.trim(),
    });
    markOnboardingSeen();
    showToast('Address saved', `${areaName} delivery details saved.`, 'success');
    navigate('/', { replace: true });
  };

  return (
    <div className="fig86-address-info smh-sticky-parent bg-white min-h-dvh mx-[20px] pt-0 pb-[104px] flex flex-col gap-[24px] font-[family-name:var(--font-body)]">
      {/* Sticky Header: Back Button + Page Title */}
      <div className="smh-sticky-header">
        <div className="smh-sticky-header-inner flex flex-col gap-[12px]">
          <button
            type="button"
            onClick={() => navigate('/onboarding')}
            className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
            aria-label="Back to zone selection"
          >
            <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
          </button>

          <h1 className="font-[family-name:var(--font-heading)] font-bold text-[24px] leading-[34px] tracking-[-0.0417em] text-[#1c1917] m-0">
            Address info
          </h1>
        </div>
      </div>

      <form id="onb-fig86-address-form" onSubmit={handleSaveAddress} className="flex flex-col gap-[16px]">
        {/* Selected Zone Row (Figma 86:9716) */}
        <button
          type="button"
          onClick={() => navigate('/onboarding')}
          className="w-full bg-transparent border-0 p-0 flex items-center justify-between cursor-pointer text-left"
        >
          <div className="flex items-center gap-[10px]">
            <img src="/figma-home/header-location.svg" width="24" height="24" alt="" aria-hidden="true" className="shrink-0" />
            <div className="flex flex-col gap-[2px]">
              <span className="text-[12px] font-medium leading-[16px] text-[#78716c]">Zone</span>
              <span className="text-[16px] font-medium leading-[1.2] tracking-[-0.03em] text-[#1c1917]">
                {areaName || 'Select delivery zone'}
              </span>
            </div>
          </div>
          <span className="w-[22px] h-[22px] rounded-full border border-[#44403c] inline-flex items-center justify-center shrink-0">
            <img src="/figma-home/cat-circle-chevron.svg" width="16" height="16" alt="" aria-hidden="true" className="-rotate-90" />
          </span>
        </button>

        <hr className="border-0 border-t border-[#e7e5e4] m-0" />

        {/* Address Fields matching Figma 86:9706 */}
        <div className="flex flex-col gap-[16px]">
          <input
            type="text"
            value={streetAddress}
            onChange={(e) => setStreetAddress(e.target.value)}
            placeholder="Street Address"
            required
            aria-label="Street Address"
            className="w-full h-[54px] rounded-[8px] bg-[#f5f5f4] border-0 px-3 font-[family-name:var(--font-body)] text-[16px] tracking-[-0.04em] text-[#1c1917] placeholder:text-[#a8a29e] outline-none"
          />

          <DSDropdown
            id="onb-address-state"
            placeholder="State"
            options={STATES}
            value={stateName}
            onChange={setStateName}
            triggerClassName="!h-[54px] !rounded-[8px] !bg-[#f5f5f4] !border-0 !px-3 !text-[16px] !tracking-[-0.04em]"
          />

          <DSDropdown
            id="onb-address-building-type"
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
            aria-label="Additional Details"
            className="w-full h-[139px] rounded-[8px] bg-[#f5f5f4] border-0 p-3 font-[family-name:var(--font-body)] text-[16px] tracking-[-0.04em] text-[#1c1917] placeholder:text-[#a8a29e] outline-none resize-none"
          />
        </div>
      </form>

      {/* Fixed Bottom Save Button */}
      <div className="fixed inset-x-0 bottom-0 z-[290] mx-auto w-full max-w-[440px] px-[20px] pt-2 pb-[max(16px,env(safe-area-inset-bottom))] bg-white">
        <button
          type="submit"
          form="onb-fig86-address-form"
          disabled={!isPickup && (!streetAddress.trim() || !areaName || price <= 0)}
          className="w-full h-[54px] rounded-[8px] bg-[var(--ds-red-600)] text-white border-0 font-[family-name:var(--font-body)] font-medium text-[16px] tracking-[-0.03em] flex items-center justify-center cursor-pointer disabled:bg-[#d6d3d1] disabled:text-[#78716c] disabled:cursor-not-allowed"
        >
          Save Address
        </button>
      </div>
    </div>
  );
}
