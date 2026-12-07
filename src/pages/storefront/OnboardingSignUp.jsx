import React, { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Info } from 'lucide-react';
import { validateEmail } from '../../lib/emailValidation';
import { readSavedDeliveryZone } from '../../components/DeliveryAreaSheet';
import { DSButton, DSCheckbox, DSDatePicker, DSTextField } from '../../components/ui';
import {
  isValidNigerianPhone,
  markOnboardingSeen,
  normalizeNigerianPhone,
  readCustomerProfile,
  readSavedAddress,
  writeCustomerProfile,
} from '../../lib/onboardingProfile';
import { useToast } from '../../context/ToastContext';

export default function OnboardingSignUp() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  const existing = readCustomerProfile();
  const [phone, setPhone] = useState(location.state?.phone || existing?.phone || '');
  const [email, setEmail] = useState(existing?.email || '');
  const [firstName, setFirstName] = useState(existing?.firstName || '');
  const [lastName, setLastName] = useState(existing?.lastName || '');
  const [birthday, setBirthday] = useState(existing?.birthday || '');
  const [referralCode, setReferralCode] = useState(existing?.referralCode || '');
  const [marketingOptIn, setMarketingOptIn] = useState(existing?.marketingOptIn !== false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const phoneRef = useRef(null);
  const emailRef = useRef(null);
  const firstRef = useRef(null);
  const lastRef = useRef(null);

  const validateField = (field, val) => {
    if (field === 'phone') {
      return isValidNigerianPhone(val) ? '' : 'Enter a valid 11-digit Nigerian phone number (e.g. 08012345678).';
    }
    if (field === 'email') {
      const check = validateEmail(val);
      return check.isValid ? '' : check.error || 'Enter a valid email address.';
    }
    if (field === 'firstName') return String(val || '').trim() ? '' : 'First name is required.';
    if (field === 'lastName') return String(val || '').trim() ? '' : 'Last name is required.';
    return '';
  };

  const handleBlur = (field, value) => {
    const err = validateField(field, value);
    setErrors((prev) => ({ ...prev, [field]: err }));
  };

  const clearFieldError = (field) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const nextErrors = {
      phone: validateField('phone', phone),
      email: validateField('email', email),
      firstName: validateField('firstName', firstName),
      lastName: validateField('lastName', lastName),
    };
    setErrors(nextErrors);

    if (nextErrors.phone) {
      phoneRef.current?.focus();
      return;
    }
    if (nextErrors.email) {
      emailRef.current?.focus();
      return;
    }
    if (nextErrors.firstName) {
      firstRef.current?.focus();
      return;
    }
    if (nextErrors.lastName) {
      lastRef.current?.focus();
      return;
    }

    setSubmitting(true);
    const saved = writeCustomerProfile({
      phone: normalizeNigerianPhone(phone),
      email,
      firstName,
      lastName,
      birthday,
      referralCode,
      marketingOptIn,
    });
    markOnboardingSeen();
    setSubmitting(false);

    showToast('Welcome to Smokeyhut', `Profile saved for ${saved?.firstName || firstName}`, 'success');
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

  const canContinue = Boolean(phone.trim() && email.trim() && firstName.trim() && lastName.trim());

  return (
    <div className="onb-screen smh-sticky-parent !pt-0 !pb-[132px]">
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
            <Link to="/onboarding/login" state={{ phone }} className="onb-header-pill">
              <span>Login</span>
            </Link>
          </header>
        </div>
      </div>

      <div className="onb-auth-intro">
        <h1>Let&apos;s get started</h1>
        <p>We just need a bit more information. Please enter your details to get started.</p>
      </div>

      <form id="onb-signup-form" className="onb-form" onSubmit={handleSubmit} noValidate>
        {/* Country + Phone Row */}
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
              id="signup-phone"
              name="phone"
              label="Phone number"
              required
              type="tel"
              inputMode="tel"
              prefixText="+234"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                clearFieldError('phone');
              }}
              onBlur={() => handleBlur('phone', phone)}
              placeholder="08000000000"
              autoComplete="tel-national"
              enterKeyHint="next"
              status={errors.phone ? 'error' : 'default'}
              helperText={errors.phone || ''}
            />
          </div>
        </div>

        {/* Email */}
        <DSTextField
          inputRef={emailRef}
          id="signup-email"
          name="email"
          label="Email address"
          required
          type="email"
          inputMode="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            clearFieldError('email');
          }}
          onBlur={() => handleBlur('email', email)}
          placeholder="example@email.com"
          autoComplete="email"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          status={errors.email ? 'error' : 'default'}
          helperText={errors.email || ''}
        />

        {/* First name + Last name */}
        <div className="onb-two-col">
          <DSTextField
            inputRef={firstRef}
            id="signup-first-name"
            name="firstName"
            label="First name"
            required
            value={firstName}
            onChange={(e) => {
              setFirstName(e.target.value);
              clearFieldError('firstName');
            }}
            onBlur={() => handleBlur('firstName', firstName)}
            placeholder="e.g John"
            autoComplete="given-name"
            enterKeyHint="next"
            status={errors.firstName ? 'error' : 'default'}
            helperText={errors.firstName || ''}
          />

          <DSTextField
            inputRef={lastRef}
            id="signup-last-name"
            name="lastName"
            label="Last name"
            required
            value={lastName}
            onChange={(e) => {
              setLastName(e.target.value);
              clearFieldError('lastName');
            }}
            onBlur={() => handleBlur('lastName', lastName)}
            placeholder="e.g Doe"
            autoComplete="family-name"
            enterKeyHint="next"
            status={errors.lastName ? 'error' : 'default'}
            helperText={errors.lastName || ''}
          />
        </div>

        {/* Birthday + Info Callout */}
        <div className="onb-field">
          <DSDatePicker
            id="signup-birthday"
            label="Birthday"
            placeholder="Select month and day"
            value={birthday}
            onChange={setBirthday}
            monthDayOnly
          />

          <div className="onb-perk-banner">
            <Info size={15} color="#C31C1A" style={{ flexShrink: 0 }} />
            <span>Get free delivery and discounts on your birthday</span>
          </div>
        </div>

        {/* Referral Code */}
        <DSTextField
          id="signup-referral"
          name="referralCode"
          label="Referral code"
          optional
          value={referralCode}
          onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
          placeholder="e.g. SH-JOHN67"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="done"
        />

        {/* Marketing Opt-in */}
        <DSCheckbox
          id="signup-marketing"
          name="marketingOptIn"
          checked={marketingOptIn}
          onChange={setMarketingOptIn}
          label="I want to receive emails and other marketing and promotional communications from Smokeyhut"
        />
      </form>

      <div className="fixed inset-x-0 bottom-0 z-[290] mx-auto w-full max-w-[440px] px-[20px] pt-2 pb-[max(16px,env(safe-area-inset-bottom))] bg-white flex flex-col gap-[6px]">
        <DSButton
          type="submit"
          form="onb-signup-form"
          variant="solid"
          size="lg"
          fullWidth
          disabled={!canContinue || submitting}
          loading={submitting}
        >
          {submitting ? 'Saving details…' : 'Continue'}
        </DSButton>

        <p className="onb-legal">
          By signing up, you agree to Smokeyhut&apos;s{' '}
          <Link to="/store-rules">Terms of use</Link> and{' '}
          <Link to="/privacy">Privacy Policy</Link>
        </p>
      </div>
    </div>
  );
}

