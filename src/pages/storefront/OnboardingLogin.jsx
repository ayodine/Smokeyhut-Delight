import React, { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { readSavedDeliveryZone } from '../../components/DeliveryAreaSheet';
import { DSButton, DSTextField } from '../../components/ui';
import {
  isValidNigerianPhone,
  markOnboardingSeen,
  normalizeNigerianPhone,
  readCustomerProfile,
  readSavedAddress,
  writeCustomerProfile,
} from '../../lib/onboardingProfile';
import { useToast } from '../../context/ToastContext';

export default function OnboardingLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  const existing = readCustomerProfile();
  const [phone, setPhone] = useState(location.state?.phone || existing?.phone || '');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const phoneRef = useRef(null);

  const handleContinue = (e) => {
    e.preventDefault();
    if (!isValidNigerianPhone(phone)) {
      setError('Enter a valid 11-digit Nigerian phone number (e.g. 08012345678).');
      phoneRef.current?.focus();
      return;
    }

    setSubmitting(true);
    const normalized = normalizeNigerianPhone(phone);
    writeCustomerProfile({
      ...(existing || {}),
      phone: normalized,
    });
    markOnboardingSeen();
    setSubmitting(false);

    showToast('Welcome back', `Signed in with ${normalized}`, 'success');
    const savedAddr = readSavedAddress();
    const savedZone = readSavedDeliveryZone();
    const hasFullAddress = Boolean(
      savedAddr?.areaName && (savedAddr?.isPickup || String(savedAddr?.street || savedAddr?.details || '').trim())
    );
    if (hasFullAddress) {
      navigate('/', { replace: true });
    } else if (savedZone?.areaName || savedZone?.label) {
      navigate('/onboarding/address-details', {
        replace: true,
        state: {
          areaName: savedZone.areaName || savedZone.label,
          zoneName: savedZone.zoneName || 'Lagos',
          price: Number(savedZone.price || 0),
          isPickup: Boolean(savedZone.isPickup),
        },
      });
    } else {
      navigate('/onboarding', { replace: true });
    }
  };

  const handleContinueAsGuest = () => {
    const savedAddr = readSavedAddress();
    const savedZone = readSavedDeliveryZone();
    const hasFullAddress = Boolean(
      savedAddr?.areaName && (savedAddr?.isPickup || String(savedAddr?.street || savedAddr?.details || '').trim())
    );
    if (hasFullAddress) {
      markOnboardingSeen();
      navigate('/', { replace: true });
      return;
    }
    if (savedZone?.areaName || savedZone?.label) {
      showToast('Enter your street address', 'Please fill in your delivery address to continue as guest.', 'info');
      navigate('/onboarding/address-details', {
        replace: true,
        state: {
          areaName: savedZone.areaName || savedZone.label,
          zoneName: savedZone.zoneName || 'Lagos',
          price: Number(savedZone.price || 0),
          isPickup: Boolean(savedZone.isPickup),
        },
      });
      return;
    }
    showToast('Select a delivery zone', 'Please select your delivery zone and enter your address to continue.', 'info');
    navigate('/onboarding', { replace: true });
  };

  const canContinue = Boolean(phone.trim());

  return (
    <div className="onb-screen onb-screen-full smh-sticky-parent !pt-0 !pb-[148px]">
      <div className="smh-sticky-header mb-[12px]">
        <div className="smh-sticky-header-inner">
          <header className="onb-top-nav !mb-0">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
              aria-label="Go back"
            >
              <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
            </button>
            <Link to="/onboarding/signup" state={{ phone }} className="onb-header-pill">
              <span>Sign up</span>
            </Link>
          </header>
        </div>
      </div>

      <div className="onb-auth-intro">
        <h1>Welcome back</h1>
        <p>You can log back into your account using your phone number</p>
      </div>

      <form id="onb-login-form" className="onb-form onb-login-form" onSubmit={handleContinue} noValidate>
        <div className="onb-phone-row">
          <div className="onb-country-col">
            <span className="ds-field-label">
              Country <span className="ds-field-req" aria-hidden="true">*</span>
            </span>
            <div className="onb-country-pill" aria-label="Nigeria (+234)">
              <span aria-hidden="true">🇳🇬</span>
              <span className="onb-country-chev">⌄</span>
            </div>
          </div>

          <div style={{ flex: 1 }}>
            <DSTextField
              inputRef={phoneRef}
              id="login-phone"
              name="phone"
              label="Phone number"
              required
              type="tel"
              inputMode="tel"
              prefixText="+234"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (error) setError('');
              }}
              onBlur={() => {
                if (phone.trim() && !isValidNigerianPhone(phone)) {
                  setError('Enter a valid 11-digit Nigerian phone number (e.g. 08012345678).');
                }
              }}
              placeholder="08000000000"
              autoComplete="tel-national"
              enterKeyHint="done"
              status={error ? 'error' : 'default'}
              helperText={error}
            />
          </div>
        </div>

      </form>

      <div className="fixed inset-x-0 bottom-0 z-[290] mx-auto w-full max-w-[440px] px-[20px] pt-2 pb-[max(16px,env(safe-area-inset-bottom))] bg-white flex flex-col gap-[8px]">
        <DSButton
          type="submit"
          form="onb-login-form"
          variant="solid"
          size="lg"
          fullWidth
          disabled={!canContinue || submitting}
          loading={submitting}
        >
          {submitting ? 'Continuing…' : 'Continue'}
        </DSButton>
        <DSButton type="button" variant="text" size="md" fullWidth onClick={handleContinueAsGuest}>
          Continue as guest
        </DSButton>
      </div>
    </div>
  );
}

