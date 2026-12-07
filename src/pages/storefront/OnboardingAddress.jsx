import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapPin, Search, Store } from 'lucide-react';
import { publicSupabase } from '../../lib/supabase';
import {
  fetchDeliveryZones,
  fetchFlatAreas,
  matchDeliveryZone,
  suggestDeliveryZonesForAddress,
} from '../../lib/deliveryMatcher';
import { readSavedDeliveryZone, writeSavedDeliveryZone } from '../../components/DeliveryAreaSheet';
import {
  markOnboardingSeen,
  readCustomerProfile,
  readSavedAddress,
  writeSavedAddress,
} from '../../lib/onboardingProfile';
import { useToast } from '../../context/ToastContext';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

const toSentenceCase = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
};

export default function OnboardingAddress() {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const { showToast } = useToast();

  const [savedZone] = useState(() => readSavedDeliveryZone());
  const [customerProfile] = useState(() => readCustomerProfile());
  const [zones, setZones] = useState([]);
  const [flatAreas, setFlatAreas] = useState([]);
  const [loadingZones, setLoadingZones] = useState(true);
  const [query, setQuery] = useState('');
  const [isSearchActive, setIsSearchActive] = useState(false);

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

  const matches = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return liveAreas;
    const q = trimmed.toLowerCase();
    const rank = (a) => {
      const n = a.areaName.toLowerCase().trim();
      if (n === q) return 4;
      if (n.startsWith(q)) return 3;
      if (n.includes(q)) return 2;
      return String(a.zoneName || '').toLowerCase().includes(q) ? 1 : 0;
    };
    const directMatches = liveAreas
      .filter((a) => a.areaName.toLowerCase().includes(q) || String(a.zoneName || '').toLowerCase().includes(q))
      .sort((a, b) => {
        const diff = rank(b) - rank(a);
        if (diff !== 0) return diff;
        if (a.areaName.length !== b.areaName.length) return a.areaName.length - b.areaName.length;
        return a.areaName.localeCompare(b.areaName);
      });
    if (directMatches.length > 0) return directMatches;
    return matchDeliveryZone(trimmed, zones).map((m) => ({
      areaId: m.area?.id ?? null,
      zoneId: m.zone?.id ?? null,
      areaName: toSentenceCase(m.area?.name || m.zone.name),
      zoneName: m.zone.name,
      price: Number(m.zone.price || 0),
    }));
  }, [query, liveAreas, zones]);

  const addressSuggestion = useMemo(
    () => suggestDeliveryZonesForAddress(query, liveAreas, zones),
    [query, liveAreas, zones]
  );

  const goToDetails = (payload, extraStreet = '') => {
    navigate('/onboarding/address-details', {
      state: {
        ...payload,
        initialStreet: extraStreet || payload.initialStreet || '',
      },
    });
  };

  const handleContinueAsGuest = () => {
    const savedAddr = readSavedAddress();
    const hasFullAddress = Boolean(
      savedAddr?.areaName && (savedAddr?.isPickup || String(savedAddr?.street || savedAddr?.details || '').trim())
    );
    if (hasFullAddress) {
      markOnboardingSeen();
      navigate('/');
      return;
    }
    if (savedZone?.areaName || savedZone?.label) {
      showToast('Enter your street address', 'Please fill in your delivery address to continue as guest.', 'info');
      goToDetails({
        areaId: savedZone.areaId ?? null,
        zoneId: savedZone.zoneId ?? null,
        areaName: savedZone.areaName || savedZone.label,
        zoneName: savedZone.zoneName || 'Lagos',
        price: Number(savedZone.price || 0),
        isPickup: Boolean(savedZone.isPickup),
      });
      return;
    }
    showToast('Select a delivery zone', 'Please choose a delivery zone and fill in your address before continuing.', 'info');
    inputRef.current?.focus();
  };

  const showSearchResults = isSearchActive || query.trim().length > 0;

  return (
    <div className="onb-screen smh-sticky-parent !pt-0">
      {/* Sticky Header + Zone Search Bar */}
      <div className="smh-sticky-header mb-[12px]">
        <div className="smh-sticky-header-inner flex flex-col gap-[14px]">
          <header className="onb-header !mb-0">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {savedZone && (
                <button
                  type="button"
                  className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
                  onClick={() => navigate('/')}
                  aria-label="Back to Home"
                >
                  <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
                </button>
              )}
              <h1 className="onb-title-left">Delivery zone</h1>
            </div>
          </header>

          {/* Zone Search Bar */}
          <search>
            <form onSubmit={(e) => e.preventDefault()} className="onb-search-wrap">
              <label htmlFor="onb-address-input" className="sr-only">
                Enter your area or delivery zone
              </label>
              <Search size={19} color="#78716C" aria-hidden="true" />
              <input
                ref={inputRef}
                id="onb-address-input"
                name="zoneQuery"
                type="search"
                value={query}
                onFocus={() => setIsSearchActive(true)}
                onClick={() => setIsSearchActive(true)}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Enter your area or delivery zone"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                className="onb-search-input"
              />
              {isSearchActive && !query.trim() && (
                <button
                  type="button"
                  onClick={() => setIsSearchActive(false)}
                  className="border-0 bg-transparent text-[13px] font-medium text-[#78716c] cursor-pointer px-1 shrink-0"
                >
                  Close
                </button>
              )}
            </form>
          </search>
        </div>
      </div>

      {/* Direct Store Pickup Row under search */}
      <div className="onb-location-actions">
        <button
          type="button"
          className="onb-pickup-row-btn"
          onClick={() => {
            writeSavedDeliveryZone({
              label: 'Store Pickup — Sabo Yaba',
              areaName: 'Store Pickup — Sabo Yaba',
              zoneName: 'Store Pickup',
              price: 0,
              isPickup: true,
            });
            writeSavedAddress({
              areaName: 'Store Pickup — Sabo Yaba',
              zoneName: 'Store Pickup',
              price: 0,
              isPickup: true,
              street: '',
              details: '',
            });
            markOnboardingSeen();
            navigate('/', { replace: true });
          }}
        >
          <Store size={18} color="#C31C1A" aria-hidden="true" />
          <span>Store Pickup — Sabo Yaba (Free)</span>
        </button>
      </div>

      {/* Results list OR Suggested Zone for Full Address OR Route Illustration */}
      {showSearchResults ? (
        <div className="onb-results-list" role="region" aria-label="Matching delivery areas">
          {loadingZones ? (
            <p className="onb-empty-msg">Searching Lagos delivery zones…</p>
          ) : (
            <>
              {matches.length > 0 && !query.trim() && (
                <div className="px-1 pb-1.5 text-[12px] font-medium text-[#78716c]">
                  Select your delivery zone
                </div>
              )}
              {matches.map((m, idx) => (
                <button
                  key={`${m.areaName}-${idx}`}
                  type="button"
                  className="onb-result-row"
                  onClick={() => goToDetails(m)}
                >
                  <div>
                    <strong>{m.areaName}</strong>
                    <span>{m.zoneName}</span>
                  </div>
                  <span className="onb-result-price">{fmt(m.price)}</span>
                </button>
              ))}

              {addressSuggestion.fullAddressDetected && addressSuggestion.suggestions.length > 0 && (
                <div className="mt-2 rounded-[12px] bg-[#fff5f4] border border-[#f8d7d6] p-3 flex flex-col gap-2">
                  <div className="flex items-start gap-2">
                    <MapPin size={16} color="#C31C1A" className="shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <strong className="block text-[13px] font-semibold text-[#1c1917]">
                        Suggested delivery zone to select
                      </strong>
                      <span className="block text-[12px] text-[#57534e]">
                        It looks like you entered a full address. Select a zone below, then enter your street address on the next screen.
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col divide-y divide-[#f3e4e3]">
                    {addressSuggestion.suggestions.map((s, idx) => (
                      <button
                        key={`suggest-${s.areaName}-${idx}`}
                        type="button"
                        onClick={() => goToDetails(s, query.trim())}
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

              {query.trim().length > 0 && matches.length === 0 && !addressSuggestion.fullAddressDetected && (
                <div className="onb-no-match">
                  <p>No exact Lagos zone matched &ldquo;{query.trim()}&rdquo;.</p>
                  <button
                    type="button"
                    className="onb-text-btn"
                    onClick={() =>
                      goToDetails({
                        areaName: toSentenceCase(query.trim()),
                        zoneName: 'Custom Lagos Area',
                        price: 0,
                      })
                    }
                  >
                    Use &ldquo;{query.trim()}&rdquo; anyway →
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="onb-pin-stage">
          <svg
            width="88"
            height="88"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            role="img"
            aria-label="Delivery route"
          >
            <path
              d="M18.7185 10.7151C18.5258 10.8979 18.2682 11 18.0001 11C17.732 11 17.4744 10.8979 17.2817 10.7151C15.5167 9.03169 13.1515 7.15111 14.305 4.42085C14.9286 2.94462 16.4257 2 18.0001 2C19.5745 2 21.0715 2.94462 21.6952 4.42085C22.8472 7.14767 20.4878 9.03749 18.7185 10.7151Z"
              strokeWidth="1.15"
              stroke="#C31C1A"
            />
            <path
              d="M18.1348 6H18.0098M18.2598 6C18.2598 6.13807 18.1478 6.25 18.0098 6.25C17.8717 6.25 17.7598 6.13807 17.7598 6C17.7598 5.86193 17.8717 5.75 18.0098 5.75C18.1478 5.75 18.2598 5.86193 18.2598 6Z"
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeLinejoin="round"
              stroke="#C31C1A"
            />
            <path
              d="M8 19C8 20.6569 6.65685 22 5 22C3.34315 22 2 20.6569 2 19C2 17.3431 3.34315 16 5 16C6.65685 16 8 17.3431 8 19Z"
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeLinejoin="round"
              stroke="#C31C1A"
            />
            <path
              d="M11 7H9.5C7.567 7 6 8.34315 6 10C6 11.6569 7.567 13 9.5 13H12.5C14.433 13 16 14.3431 16 16C16 17.6569 14.433 19 12.5 19H11"
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeLinejoin="round"
              stroke="#C31C1A"
            />
          </svg>

          {savedZone && (
            <button
              type="button"
              className="onb-text-btn"
              style={{ marginTop: 12 }}
              onClick={handleContinueAsGuest}
            >
              Keep using {savedZone.label}
            </button>
          )}
        </div>
      )}

      {/* Bottom Stack (Default state keeps location list hidden until search bar is active/clicked) */}
      <div className="onb-bottom-dock">
        <div className="onb-bottom-cta-stack">
          {customerProfile?.phone ? (
            <button
              type="button"
              className="onb-signup-bottom-btn"
              onClick={handleContinueAsGuest}
            >
              Continue to menu
            </button>
          ) : (
            <>
              <Link to="/onboarding/signup" className="onb-signup-bottom-btn">
                Sign up
              </Link>
              <button
                type="button"
                className="onb-guest-link"
                onClick={handleContinueAsGuest}
              >
                Continue as guest
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
