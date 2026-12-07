import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { useSettings } from '../../context/SettingsContext';
import { publicSupabase, customerSupabase } from '../../lib/supabase';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { profileToPrefill } from '../../lib/customerProfile';
import { fetchDeliveryZones, matchDeliveryZone, resolveSavedDeliveryZone } from '../../lib/deliveryMatcher';
import { fetchDeliveryPromo, getPromoDeliveryFee } from '../../lib/deliveryPromo';
import { isQualifyingGuineaFowlBird, getPromoBirdCount } from '../../lib/promoOffers';
import { validateEmail } from '../../lib/emailValidation';
import { anyItemPastCutoff, getCutoffState } from '../../lib/deliveryCutoff';
import CutoffClosedSheet from '../../components/CutoffClosedSheet';
import { checkCustomerAlreadyUsedCoupon, isCustomerEligibleForCoupon, getLastCouponError, fetchCouponFromDb, isCouponExpired } from '../../lib/couponValidator';
import { trackInitiateCheckout, trackAddPaymentInfo, trackPurchase, updateSnapchatUserMatching } from '../../lib/analytics';
import { getAttribution, formatAttributionForNotes } from '../../lib/attribution';
import PromoProgressBanner from '../../components/PromoProgressBanner';
import CartUpsellRail from '../../components/CartUpsellRail';
import {
  buildCheckoutSignature,
  getOrCreateIdempotencyKey,
  clearIdempotencyKey,
  saveLastOrderForTracking,
  buildQuotePayload,
} from '../../lib/checkoutUtils';
import { readCustomerProfile, readSavedAddress } from '../../lib/onboardingProfile';
import { readSavedDeliveryZone } from '../../components/DeliveryAreaSheet';
import { verifyCartItemsAvailability } from '../../lib/productAvailability';
import {
  evaluateCartPreorders,
  validatePreorderDeliveryDate,
  formatReleaseDate,
  getLagosDateString,
  getLagosTomorrowDateString,
} from '../../lib/preorderUtils';
import ScheduledOrderConfirmModal from '../../components/ScheduledOrderConfirmModal';
import { evaluateDispatchCapacitySurcharge } from '../../lib/dispatchPricing';
import { evaluateCartFreeShipping } from '../../lib/freeShipping';
import { DSDatePicker, ToastNotification } from '../../components/ui';
import { ShoppingCart, Truck, CheckCircle, Store, Loader2, Search, MapPin, Tag, X, Copy, Banknote, Send, ClipboardList, Utensils, AlertTriangle, Clock, Lightbulb, Gift, Calendar, Plus, Minus, Trash2 } from 'lucide-react';

const SUPABASE_URL        = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY   = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Kill-switch for manual bank transfer. Set to true to re-enable if Paystack is down.
const MANUAL_TRANSFER_ENABLED = false;

// Fire-and-forget — notifications are non-critical, never block the UI
async function notify(type, order) {
  try {
    await fetch(`${SUPABASE_URL}/functions/v1/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'apikey': SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ type, order }),
    });
  } catch { /* silent */ }
}

import PaystackIcon from '../../components/PaystackIcon';
import CheckoutDisclaimerModal from '../../components/CheckoutDisclaimerModal';
import { syncExistingPushSubscription } from '../../lib/pushNotifications';

export default function Checkout() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const singleItemId = searchParams.get('itemId');
  const { items: cartItems, total: cartTotal, clearCart, sessionId, cartSessionId, promoteStage, captureContact, markConverted, promoRewardItem, removeItem, updateQty, syncCartWithDbProducts } = useCart();
  const activeCartSessionId = sessionId || cartSessionId || null;

  const items = useMemo(() => {
    if (!singleItemId) return cartItems;
    const matched = (cartItems || []).filter((i) => String(i.id) === String(singleItemId));
    return matched.length > 0 ? matched : cartItems;
  }, [cartItems, singleItemId]);

  const isSingleItemMode = Boolean(singleItemId && (cartItems || []).some((i) => String(i.id) === String(singleItemId)));

  const total = useMemo(() => {
    if (!isSingleItemMode) return cartTotal;
    return items.reduce((sum, i) => sum + Number(i.price || 0) * Number(i.qty || 1), 0);
  }, [isSingleItemMode, items, cartTotal]);
  const { showToast } = useToast();
  const { settings } = useSettings();
  const fmt = (n) => '₦' + Number(n).toLocaleString();
  const fmtCta = (n) =>
    '₦' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Availability validation state
  const [unavailableItems, setUnavailableItems] = useState([]);
  const [isVerifyingAvailability, setIsVerifyingAvailability] = useState(() => Boolean(items && items.length > 0));

  useEffect(() => {
    let cancelled = false;
    if (!items || items.length === 0) {
      setUnavailableItems([]);
      setIsVerifyingAvailability(false);
      return;
    }
    setIsVerifyingAvailability(true);
    verifyCartItemsAvailability(items).then(res => {
      if (!cancelled) {
        setUnavailableItems(res.unavailableItems || []);
        if (res.dbProductsMap) syncCartWithDbProducts(res.dbProductsMap);
        setIsVerifyingAvailability(false);
      }
    }).catch(() => {
      if (!cancelled) setIsVerifyingAvailability(false);
    });
    return () => { cancelled = true; };
  }, [items, syncCartWithDbProducts]);

  const handleRemoveUnavailableItems = () => {
    const idsToRemove = new Set(unavailableItems.map(u => String(u.id)));
    items.forEach(i => {
      if (idsToRemove.has(String(i.id))) {
        removeItem(i.id);
      }
    });
    setUnavailableItems([]);
    showToast('Bag updated', 'Unavailable items have been removed.', 'success');
  };

  // Delivery state
  const [deliveryType, setDeliveryType] = useState('delivery'); // 'delivery' | 'pickup'
  const [zones, setZones] = useState([]);
  const [zonesLoaded, setZonesLoaded] = useState(false);
  const [deliveryPromo, setDeliveryPromo] = useState(null);
  const [locationQuery, setLocationQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [selectedMatch, setSelectedMatch] = useState(null); // { zone, area, matchedOn }
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef(null);

  // Order form state (prefilled from Onboarding Sign-Up & Saved Address when available)
  const [form, setForm] = useState(() => {
    const prof = readCustomerProfile();
    const addr = readSavedAddress();
    const nonPickupAddr = addr && !addr.isPickup ? addr : null;
    const rawStreet = nonPickupAddr?.street || nonPickupAddr?.details || '';
    const addressLine = rawStreet
      ? [rawStreet, nonPickupAddr?.areaName].filter(Boolean).join(', ')
      : '';
    return {
      firstName: prof?.firstName || '',
      lastName: prof?.lastName || '',
      phone: prof?.phone || '',
      email: prof?.email || '',
      address: addressLine || '',
      city: 'Lagos',
      notes: addr?.entryCode ? `Entry Code: ${addr.entryCode}` : '',
    };
  });
  const [touched, setTouched] = useState({ firstName: false, lastName: false, phone: false, email: false, address: false, city: false });
  const [riderNoteOpen, setRiderNoteOpen] = useState(Boolean(form.notes));

  // Signed-in customers write orders through the auth client (JWT reaches the
  // RPC → user_id stamped); guests keep the anon client. Prefill from Google.
  const { user } = useCustomerAuth();
  const orderClient = user ? customerSupabase : publicSupabase;
  useEffect(() => {
    if (!user) return;
    const pre = profileToPrefill(user);
    setForm(f => ({
      ...f,
      firstName: f.firstName || pre.firstName,
      lastName: f.lastName || pre.lastName,
      email: f.email || pre.email,
    }));
  }, [user]);
  const [processing, setProcessing] = useState(false);
  const [successData, setSuccessData] = useState(null);
  const [transferName, setTransferName]               = useState('');
  const [transferNameTouched, setTransferNameTouched] = useState(false);
  const [transferConfirmed, setTransferConfirmed]     = useState(false);
  // Paystack is always the active payment method while MANUAL_TRANSFER_ENABLED is false.
  // The DEV-only escape hatch lets you test locally without enabling on live site.
  const paystackEnabled = !!settings?.paystack?.enabled
    || (import.meta.env.DEV && typeof localStorage !== 'undefined' && localStorage.getItem('force_paystack') === '1');
  // When manual transfer is disabled, always use paystack regardless of UI state.
  const [payMethod, setPayMethod] = useState('paystack'); // 'paystack' | 'transfer'
  const activeMethod = (MANUAL_TRANSFER_ENABLED && paystackEnabled) ? payMethod : 'paystack';

  // Inline policy agreement (non-blocking) + same-day cutoff ack + authoritative quote
  const [disclaimerAgreed, setDisclaimerAgreed] = useState(() => {
    try { return sessionStorage.getItem('smokeyhut_checkout_disclaimer_agreed') === 'true'; } catch { return false; }
  });
  const [cutoffAck, setCutoffAck] = useState(false);
  const [cutoffDismissed, setCutoffDismissed] = useState(false);
  const [showCutoffModal, setShowCutoffModal] = useState(false);
  const [showOrderingNoticeModal, setShowOrderingNoticeModal] = useState(false);
  const [showScheduleConfirmModal, setShowScheduleConfirmModal] = useState(false);
  const [serverQuote, setServerQuote] = useState(null);
  const policyBoxRef = useRef(null);
  const scheduleSectionRef = useRef(null);

  const [stores, setStores] = useState([]);
  const [selectedStoreId, setSelectedStoreId] = useState(null);

  // Schedule Delivery for Later state
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduleDate, setScheduleDate] = useState('');
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [tempScheduleDate, setTempScheduleDate] = useState('');
  const calendarModalRef = useRef(null);

  const todayLagos = getLagosDateString();
  const tomorrowDateStr = getLagosTomorrowDateString();

  // Close calendar popup when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (calendarModalRef.current && !calendarModalRef.current.contains(event.target)) {
        setIsCalendarOpen(false);
      }
    }
    if (isCalendarOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isCalendarOpen]);

  const handleToggleDisclaimer = (checked) => {
    setDisclaimerAgreed(checked);
    try {
      if (checked) {
        sessionStorage.setItem('smokeyhut_checkout_disclaimer_agreed', 'true');
      } else {
        sessionStorage.removeItem('smokeyhut_checkout_disclaimer_agreed');
      }
    } catch { /* ignore storage errors */ }
  };

  // Coupon state
  const [couponCode, setCouponCode] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState(null); // { id, code, type, value, discount }
  const [couponError, setCouponError] = useState('');

  // Re-require acknowledgment whenever the cart contents change.
  useEffect(() => { setCutoffAck(false); }, [items]);

  // Track InitiateCheckout on page mount & promote stage
  useEffect(() => {
    if (promoteStage) {
      promoteStage('checkout');
    }
    trackInitiateCheckout({
      total,
      itemsCount: items.reduce((acc, i) => acc + i.qty, 0),
      itemIds: items.map(i => String(i.id)),
      items,
    });
  }, [promoteStage]);

  // Fetch zones and active stores on mount + apply onboarding area preference
  useEffect(() => {
    fetchDeliveryZones(publicSupabase).then((loadedZones) => {
      setZones(loadedZones);
      setZonesLoaded(true);
      const savedAddr = readSavedAddress();
      const savedZone = readSavedDeliveryZone();
      if (savedAddr?.isPickup || savedZone?.isPickup) {
        setDeliveryType('pickup');
      } else {
        const savedCandidate = {
          areaId: savedAddr?.areaId ?? savedZone?.areaId ?? null,
          zoneId: savedAddr?.zoneId ?? savedZone?.zoneId ?? null,
          areaName: savedAddr?.areaName || savedZone?.areaName || savedZone?.label || '',
          zoneName: savedAddr?.zoneName || savedZone?.zoneName || '',
          label: savedZone?.label || savedAddr?.label || '',
        };
        if ((savedCandidate.areaId != null || savedCandidate.areaName) && loadedZones?.length) {
          const hit = resolveSavedDeliveryZone(savedCandidate, loadedZones);
          if (hit) {
            setSelectedMatch(hit);
            setLocationQuery(hit.area ? hit.area.name : hit.zone.name);
          }
        }
      }
    });
    fetchDeliveryPromo(publicSupabase).then(setDeliveryPromo);
    publicSupabase
      .from('stores')
      .select('id, name, address')
      .eq('is_active', true)
      .order('id')
      .then(({ data }) => {
        if (data && data.length > 0) {
          setStores(data);
          setSelectedStoreId(data[0].id); // default to first store
        }
      });
  }, []);

  // Update suggestions as user types
  useEffect(() => {
    if (locationQuery.trim().length >= 2) {
      setSuggestions(matchDeliveryZone(locationQuery, zones));
      setShowSuggestions(true);
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  }, [locationQuery, zones]);

  const savedAddr = useMemo(() => readSavedAddress(), []);
  const savedZone = useMemo(() => readSavedDeliveryZone(), []);
  const savedNonPickupAddr = useMemo(
    () => (savedAddr && !savedAddr.isPickup ? savedAddr : null),
    [savedAddr]
  );
  const savedNonPickupZone = useMemo(
    () => (savedZone && !savedZone.isPickup && !/pickup/i.test(String(savedZone.label || '')) ? savedZone : null),
    [savedZone]
  );
  const savedAreaCandidate = savedNonPickupAddr?.areaName || savedNonPickupZone?.areaName || savedNonPickupZone?.label || '';
  const savedZoneSelection = useMemo(() => {
    if (savedNonPickupAddr?.areaName) {
      return {
        areaId: savedNonPickupAddr.areaId ?? savedNonPickupZone?.areaId ?? null,
        zoneId: savedNonPickupAddr.zoneId ?? savedNonPickupZone?.zoneId ?? null,
        areaName: savedNonPickupAddr.areaName,
        zoneName: savedNonPickupAddr.zoneName || savedNonPickupZone?.zoneName || '',
        label: savedNonPickupAddr.label || savedNonPickupAddr.areaName,
      };
    }
    if (savedNonPickupZone) {
      return {
        areaId: savedNonPickupZone.areaId ?? null,
        zoneId: savedNonPickupZone.zoneId ?? null,
        areaName: savedNonPickupZone.areaName || savedNonPickupZone.label || '',
        zoneName: savedNonPickupZone.zoneName || '',
        label: savedNonPickupZone.label || savedNonPickupZone.areaName || '',
      };
    }
    return null;
  }, [savedNonPickupAddr, savedNonPickupZone]);
  const VAT = 200;
  const isPickup = deliveryType === 'pickup';
  const matchedLiveZone = useMemo(() => {
    if (selectedMatch?.zone) return selectedMatch;
    if (isPickup || !savedZoneSelection || !zones?.length) return null;
    return resolveSavedDeliveryZone(savedZoneSelection, zones);
  }, [selectedMatch, isPickup, savedZoneSelection, zones]);
  const rawSavedPrice = Number(savedNonPickupAddr?.price || savedNonPickupZone?.price || 0);
  const baseZoneFee = isPickup
    ? 0
    : Number(matchedLiveZone?.zone?.price ?? (rawSavedPrice > 0 ? rawSavedPrice : 0));
  const resolvedAreaName =
    matchedLiveZone?.area?.name ||
    matchedLiveZone?.zone?.name ||
    savedNonPickupAddr?.areaName ||
    savedNonPickupZone?.areaName ||
    (savedNonPickupZone?.label && !/pickup/i.test(savedNonPickupZone.label) ? savedNonPickupZone.label : '') ||
    '';
  const resolvedStreetAddress =
    form.address?.trim() ||
    savedNonPickupAddr?.street?.trim() ||
    savedNonPickupAddr?.details?.trim() ||
    '';
  const hasValidDeliveryZone = Boolean(resolvedAreaName && (matchedLiveZone?.zone || baseZoneFee > 0));
  const hasValidDeliveryAddress = Boolean(resolvedStreetAddress);
  const displayZone = resolvedAreaName || 'Select delivery zone';
  const displayAddress = form.address?.trim()
    ? form.address.trim()
    : resolvedStreetAddress
      ? [resolvedStreetAddress, resolvedAreaName, savedNonPickupAddr?.state || 'Lagos State'].filter(Boolean).join(', ')
      : 'Add street address';

  const cartPreorders = useMemo(() => evaluateCartPreorders(items), [items]);
  const earliestAllowedScheduleDate = useMemo(() => {
    if (cartPreorders.hasPreorder && cartPreorders.minDeliveryDate) {
      return cartPreorders.minDeliveryDate > tomorrowDateStr
        ? cartPreorders.minDeliveryDate
        : tomorrowDateStr;
    }
    return tomorrowDateStr;
  }, [cartPreorders.hasPreorder, cartPreorders.minDeliveryDate, tomorrowDateStr]);
  const unavailableIdSet = useMemo(
    () => new Set(unavailableItems.map((u) => String(u.id))),
    [unavailableItems]
  );
  const pastCutoffItems = useMemo(
    () => items.filter((it) => !unavailableIdSet.has(String(it.id)) && getCutoffState(it).isPastCutoff),
    [items, unavailableIdSet]
  );
  const hasPastCutoffItems = pastCutoffItems.length > 0;
  const hasSameDayItemsWithCutoff = hasPastCutoffItems && items.length > pastCutoffItems.length;
  const cutoffToastShownRef = useRef(false);
  const primaryCutoffLabel = useMemo(
    () => (pastCutoffItems.length > 0 ? getCutoffState(pastCutoffItems[0]).cutoffLabel || '3:00 PM' : '3:00 PM'),
    [pastCutoffItems]
  );

  useEffect(() => {
    if (!hasPastCutoffItems || isVerifyingAvailability || cutoffToastShownRef.current) return;
    cutoffToastShownRef.current = true;
    const itemName = pastCutoffItems.length === 1
      ? pastCutoffItems[0].name
      : `${pastCutoffItems.length} items`;
    showToast(
      hasSameDayItemsWithCutoff ? 'Mixed cart — next-day delivery' : 'Available for tomorrow',
      hasSameDayItemsWithCutoff
        ? `${itemName} passed the ${primaryCutoffLabel} cutoff. Schedule the whole cart for tomorrow or remove it for same-day delivery.`
        : `${itemName} can't be delivered today (cutoff ${primaryCutoffLabel}). Schedule for tomorrow or remove it to pick another item.`,
      'info'
    );
  }, [hasPastCutoffItems, hasSameDayItemsWithCutoff, isVerifyingAvailability, pastCutoffItems, primaryCutoffLabel, showToast]);
  const cutoffRequiresResolution =
    hasPastCutoffItems && (!isScheduled || !scheduleDate || scheduleDate < earliestAllowedScheduleDate);

  // Show the bottom-pinned cutoff modal on Checkout when Lagos time has reached/passed an item's cutoff
  // without forcing scheduling before the user chooses to schedule or remove the affected item(s).
  useEffect(() => {
    if (!hasPastCutoffItems) {
      setShowCutoffModal(false);
      setCutoffDismissed(false);
      setCutoffAck(false);
      return;
    }
    if (!cutoffRequiresResolution) {
      setCutoffAck(true);
      return;
    }
    if (!isVerifyingAvailability && !cutoffDismissed) {
      setShowCutoffModal(true);
    }
  }, [hasPastCutoffItems, cutoffRequiresResolution, isVerifyingAvailability, cutoffDismissed]);

  const dispatchSurcharge = useMemo(
    () => evaluateDispatchCapacitySurcharge(items, baseZoneFee, deliveryType),
    [items, baseZoneFee, deliveryType]
  );

  const preorderRequiresFutureDate = Boolean(
    cartPreorders.hasPreorder &&
      cartPreorders.latestReleaseDate &&
      cartPreorders.latestReleaseDate > todayLagos
  );

  // Synchronize pre-order scheduling defaults when cartPreorders changes
  useEffect(() => {
    if (!cartPreorders.hasPreorder) return;
    if (preorderRequiresFutureDate && cartPreorders.effectiveSchedulingMode === 'schedule_at_checkout') {
      setIsScheduled(true);
      if (!scheduleDate || scheduleDate < earliestAllowedScheduleDate) {
        setScheduleDate(earliestAllowedScheduleDate);
        setTempScheduleDate(earliestAllowedScheduleDate);
      }
    } else if (isScheduled && scheduleDate && scheduleDate < earliestAllowedScheduleDate) {
      setScheduleDate(earliestAllowedScheduleDate);
      setTempScheduleDate(earliestAllowedScheduleDate);
    }
  }, [cartPreorders.hasPreorder, cartPreorders.effectiveSchedulingMode, preorderRequiresFutureDate, earliestAllowedScheduleDate, isScheduled, scheduleDate]);

  // Prevent stale overnight tabs or local state from ever retaining today/past as scheduled date
  useEffect(() => {
    if (isScheduled && scheduleDate && scheduleDate < earliestAllowedScheduleDate) {
      setScheduleDate(earliestAllowedScheduleDate);
      setTempScheduleDate(earliestAllowedScheduleDate);
    }
  }, [isScheduled, scheduleDate, earliestAllowedScheduleDate]);

  const canSwitchScheduledToToday = !hasPastCutoffItems && !preorderRequiresFutureDate;
  const scheduleLockedReason = hasPastCutoffItems
    ? `today's ${primaryCutoffLabel} cutoff has passed`
    : preorderRequiresFutureDate
      ? `this item releases on ${cartPreorders.formattedLatestReleaseDate || cartPreorders.latestReleaseDate}`
      : '';

  const freeShippingEval = useMemo(
    () => evaluateCartFreeShipping(items, {
      areaName: resolvedAreaName,
      zoneId: matchedLiveZone?.zone?.id ?? null,
      hasValidDeliveryZone,
    }),
    [items, resolvedAreaName, matchedLiveZone?.zone?.id, hasValidDeliveryZone]
  );
  const allFreeShipping = freeShippingEval.qualifies;
  const productCustomDeliveryFee = !isPickup && !dispatchSurcharge.triggered && freeShippingEval.hasCustomFeeOverride
    ? freeShippingEval.customDeliveryFee
    : null;
  const qualifyingBirdCount = items.reduce((acc, i) => acc + (getPromoBirdCount(i) * (Number(i.qty) || 0)), 0);
  const promoFreeDelivery = !isPickup && !dispatchSurcharge.triggered && promoRewardItem?.is_free_delivery === true && qualifyingBirdCount >= 3;
  const promoFee = !isPickup && !dispatchSurcharge.triggered && matchedLiveZone
    ? getPromoDeliveryFee(deliveryPromo, items, matchedLiveZone.area?.name || '', matchedLiveZone.zone.price)
    : null;
  const promoApplied = promoFee !== null && !allFreeShipping && productCustomDeliveryFee === null && !dispatchSurcharge.triggered;
  const isLegitFreeDelivery = allFreeShipping || promoFreeDelivery || (promoApplied && promoFee === 0);
  const deliveryFee = isPickup
    ? 0
    : dispatchSurcharge.triggered
      ? dispatchSurcharge.finalFee
      : (allFreeShipping || promoFreeDelivery
          ? 0
          : productCustomDeliveryFee !== null
            ? productCustomDeliveryFee
            : (promoApplied ? promoFee : baseZoneFee));

  // Dynamically recalculate discount based on current cart total & delivery fee
  const couponDiscount = useMemo(() => {
    if (!appliedCoupon) return 0;
    if (appliedCoupon.type === 'free_guinea_fowl') return 0;
    if (appliedCoupon.min_order_amount && total < appliedCoupon.min_order_amount) return 0;
    const base = total + deliveryFee;
    if (appliedCoupon.type === 'percent') {
      return Math.min(Math.round(base * (appliedCoupon.value / 100)), base);
    }
    return Math.min(appliedCoupon.value, base);
  }, [appliedCoupon, total, deliveryFee]);

  const amountToPayNow = Math.max(0, total + deliveryFee - couponDiscount) + VAT;

  // Authoritative server quote sync (matches `create_storefront_order` pricing 1:1)
  useEffect(() => {
    if (!items || items.length === 0) {
      setServerQuote(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const quoteInput = buildQuotePayload({
          items,
          deliveryZone: isPickup ? 'Store Pickup' : (matchedLiveZone?.zone?.name || matchedLiveZone?.area?.name || resolvedAreaName || ''),
          deliveryArea: isPickup ? '' : (matchedLiveZone?.area?.name || resolvedAreaName || ''),
          couponCode: appliedCoupon?.code || null,
          customerPhone: form.phone || null,
          customerEmail: form.email || null,
          baseDeliveryFee: baseZoneFee,
        });
        const { data, error } = await publicSupabase.rpc('quote_checkout', { p: quoteInput });
        if (!cancelled && !error && data && typeof data === 'object') {
          setServerQuote(data);
        }
      } catch {
        // Offline / pre-migration fallback uses client estimate
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [items, isPickup, matchedLiveZone, resolvedAreaName, appliedCoupon?.code, form.phone, form.email, baseZoneFee]);

  const effectiveSubtotal = serverQuote?.valid ? Number(serverQuote.subtotal) : total;
  const effectiveDeliveryFee = serverQuote?.valid ? Number(serverQuote.delivery_fee) : deliveryFee;
  const effectiveDiscount = serverQuote?.valid ? Number(serverQuote.discount_amount) : couponDiscount;
  const effectiveVat = serverQuote?.valid ? Number(serverQuote.vat_amount) : VAT;
  const effectiveTotal = serverQuote?.valid ? Number(serverQuote.total) : amountToPayNow;

  const applyCoupon = async () => {
    const code = couponCode.trim().toUpperCase();
    if (!code) return;
    setCouponError('');
    setCouponLoading(true);

    const couponData = await fetchCouponFromDb(code);
    if (!couponData) {
      setCouponLoading(false);
      setCouponError('Invalid or expired coupon code');
      return;
    }
    if (!couponData.is_active) {
      setCouponLoading(false);
      setCouponError('This coupon is currently inactive');
      return;
    }
    if (isCouponExpired(couponData.expires_at)) {
      setCouponLoading(false);
      setCouponError('This coupon has expired');
      return;
    }
    if (couponData.max_uses !== null && couponData.uses >= couponData.max_uses) {
      setCouponLoading(false);
      setCouponError('This coupon has reached its usage limit');
      return;
    }
    if (couponData.min_order_amount && total < couponData.min_order_amount) {
      setCouponLoading(false);
      setCouponError(`Minimum order of ${fmt(couponData.min_order_amount)} required for this coupon`);
      return;
    }

    let matchedCustomer = null;
    // Check customer restriction ONLY if coupon is restricted
    if (couponData.is_restricted) {
      const customerInfo = {
        name: `${form.firstName} ${form.lastName}`.trim(),
        phone: form.phone,
        email: form.email,
        address: form.address,
      };
      // For restricted coupons, customer MUST provide at least a phone number or email to verify whitelist eligibility
      if (!customerInfo.phone && !customerInfo.email) {
        setCouponLoading(false);
        setCouponError('Please enter your phone number or email first to verify eligibility');
        return;
      }
      const eligibility = isCustomerEligibleForCoupon(code, customerInfo, true);
      if (!eligibility.eligible) {
        setCouponLoading(false);
        setCouponError(eligibility.error || 'This coupon is valid only for eligible customers');
        return;
      }
      matchedCustomer = eligibility.matchedCustomer;
    }

    if (form.phone || form.email) {
      const alreadyUsed = await checkCustomerAlreadyUsedCoupon(code, form.phone, form.email, matchedCustomer);
      if (alreadyUsed) {
        setCouponLoading(false);
        setCouponError(getLastCouponError() || 'You have already used this coupon code on a previous order');
        return;
      }
    }

    setCouponLoading(false);
    setAppliedCoupon({
      id: couponData.id,
      code: couponData.code,
      type: couponData.type,
      value: couponData.value,
      min_order_amount: couponData.min_order_amount,
      is_restricted: Boolean(couponData.is_restricted),
    });
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode('');
    setCouponError('');
  };

  const incrementCouponUse = async () => {
    if (!appliedCoupon?.id) return;
    await publicSupabase.rpc('increment_coupon_uses', { coupon_id: appliedCoupon.id });
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const handleSelectSuggestion = (match) => {
    setSelectedMatch(match);
    setLocationQuery(match.area ? match.area.name : match.zone.name);
    setShowSuggestions(false);
    inputRef.current?.blur();
  };

  const handleDeliveryTypeChange = (type) => {
    setDeliveryType(type);
    if (type === 'pickup') {
      setSelectedMatch(null);
      setLocationQuery('');
      if (stores.length > 0) setSelectedStoreId(stores[0].id);
    } else if (type === 'delivery' && !selectedMatch && savedZoneSelection && zones.length > 0) {
      const hit = resolveSavedDeliveryZone(savedZoneSelection, zones);
      if (hit) {
        setSelectedMatch(hit);
        setLocationQuery(hit.area ? hit.area.name : hit.zone.name);
      }
    }
  };

  const handleContactBlur = (field) => {
    setTouched(t => ({ ...t, [field]: true }));
    if (appliedCoupon?.code && appliedCoupon?.is_restricted) {
      const hasPhone = form.phone && form.phone.trim().length >= 10;
      const hasEmail = form.email && form.email.trim().length >= 5;
      if (hasPhone || hasEmail) {
        const customerInfo = {
          name: `${form.firstName} ${form.lastName}`.trim(),
          phone: form.phone,
          email: form.email,
          address: form.address,
        };
        const eligibility = isCustomerEligibleForCoupon(appliedCoupon.code, customerInfo, true);
        // Only strip coupon if customer has entered BOTH phone and email and neither is qualified
        if (!eligibility.eligible && hasPhone && hasEmail) {
          removeCoupon();
          setCouponError(eligibility.error || 'This coupon is valid only for eligible customers');
        } else if (eligibility.eligible && (hasPhone || hasEmail)) {
          checkCustomerAlreadyUsedCoupon(appliedCoupon.code, form.phone, form.email, eligibility.matchedCustomer).then(used => {
            if (used) {
              removeCoupon();
              setCouponError(getLastCouponError() || 'You have already used this coupon code on a previous order');
            }
          });
        }
      }
    }
    if (captureContact) {
      const customerName = `${form.firstName} ${form.lastName}`.trim();
      const pickupStore = stores.find(s => s.id === selectedStoreId);
      const deliveryAddress = isPickup
        ? `Store Pickup — ${pickupStore?.name || 'Store'}`
        : `${form.address}, ${matchedLiveZone?.area?.name || matchedLiveZone?.zone?.name || resolvedAreaName || form.city}`;
      const deliveryZoneName = isPickup ? 'Store Pickup' : (matchedLiveZone?.area?.name || matchedLiveZone?.zone?.name || resolvedAreaName || '');

      captureContact({
        name: customerName,
        phone: form.phone,
        email: form.email,
        deliveryAddress: hasValidDeliveryAddress ? deliveryAddress : null,
        deliveryZone: deliveryZoneName || null,
      });

      if (form.phone || form.email) {
        updateSnapchatUserMatching({
          firstName: form.firstName,
          lastName: form.lastName,
          phone: form.phone,
          email: form.email,
          city: form.city,
          address: form.address,
        });
        syncExistingPushSubscription({
          customerPhone: form.phone,
          customerEmail: form.email,
          customer: user,
        }).catch(() => {});
      }
    }
  };

  const buildOrderPayload = (method, currentItems = items, idempotencyKey = null, freshQuote = null) => {
    const customerName = `${form.firstName} ${form.lastName}`.trim();
    const pickupStore = stores.find(s => s.id === selectedStoreId);
    const deliveryAddress = isPickup
      ? `Store Pickup — ${pickupStore?.name || 'Store'}`
      : displayAddress;
    const deliveryZoneName = isPickup
      ? 'Store Pickup'
      : resolvedAreaName;
    const deliveryAreaName = isPickup
      ? ''
      : (matchedLiveZone?.area?.name || resolvedAreaName);
    const isPromoFreeDeliveryActive = promoFreeDelivery && promoRewardItem?.is_free_delivery;
    const effectivePromoReward = isPromoFreeDeliveryActive ? promoRewardItem : (promoRewardItem?.is_free_delivery ? null : promoRewardItem);

    const attr = getAttribution();
    const attrNote = formatAttributionForNotes(attr);

    let orderNotes = (promoApplied ? '[via Website] [Delivery Promo]' : '[via Website]') + (effectivePromoReward ? ` [Promo: ${effectivePromoReward.name}]` : '');
    if (cartPreorders.hasPreorder) {
      orderNotes += ` [Pre-Order: Release ${cartPreorders.latestReleaseDate}]`;
    }
    if (!isPickup && dispatchSurcharge.triggered) {
      orderNotes += ` [Dedicated Dispatch ${dispatchSurcharge.appliedMultiplier}x]`;
    }
    if (isScheduled && scheduleDate) {
      orderNotes += ` [Scheduled Delivery: ${scheduleDate}]`;
    }
    if (attrNote) {
      orderNotes += ` ${attrNote}`;
    }
    if (form.notes) {
      orderNotes += '\n' + form.notes;
    }

    const q = freshQuote?.valid ? freshQuote : (serverQuote?.valid ? serverQuote : null);

    return {
      customer_name: customerName,
      customer_email: form.email || null,
      customer_phone: form.phone,
      delivery_address: deliveryAddress,
      delivery_zone: deliveryZoneName || null,
      delivery_area: deliveryAreaName || null,
      store_id: selectedStoreId,
      payment_method: method,
      total: q ? Number(q.total) : effectiveTotal,
      delivery_fee: q ? Number(q.delivery_fee) : effectiveDeliveryFee,
      base_delivery_fee: baseZoneFee,
      coupon_code: appliedCoupon?.code || null,
      coupon_discount: q ? Number(q.discount_amount) : effectiveDiscount,
      promo_id: effectivePromoReward?.promo_id || null,
      status: 'pending',
      session_id: activeCartSessionId || null,
      idempotency_key: idempotencyKey || null,
      insert_items_atomically: true,
      traffic_source: attr?.traffic_source || null,
      utm_source: attr?.utm_source || null,
      utm_medium: attr?.utm_medium || null,
      utm_campaign: attr?.utm_campaign || null,
      ad_click_id: attr?.ad_click_id || null,
      scheduled_delivery_date: isScheduled && scheduleDate ? scheduleDate : null,
      delivery_status: isScheduled && scheduleDate ? 'Scheduled' : null,
      is_preorder: cartPreorders.hasPreorder,
      preorder_release_date: cartPreorders.latestReleaseDate || null,
      items: currentItems.map(i => ({
        id: i.variant_id || i.id || null,
        product_id: i.variant_id || i.id || null,
        variant_id: i.variant_id || i.id || null,
        parent_group_key: i.parent_group_key || null,
        group_id: i.parent_group_key || i.group_id || null,
        parent_name: i.parent_name || null,
        variant_label: i.variant_label || null,
        name: i.name,
        price: i.price,
        qty: i.qty,
        is_promo_reward: Boolean(i.is_promo_reward || (!i.variant_id && !i.id)),
        is_preorder: Boolean(i.preorder_enabled || i.is_preorder),
        preorder_release_date: i.preorder_release_date || null,
        preorder_scheduling_mode: i.preorder_scheduling_mode || null,
      })),
      notes: orderNotes,
    };
  };

  const validateForm = () => {
    // Mark all fields touched so inline errors appear
    setTouched({ firstName: true, lastName: true, phone: true, email: true, address: true, city: true });
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showToast('You are offline', 'Please connect to the internet before placing your order.', 'error');
      return false;
    }
    if (!form.firstName.trim() || !form.phone.trim() || !form.email.trim()) {
      showToast('Contact details required', 'Please enter your name, phone number, and email for payment.', 'error');
      return false;
    }
    const digitsPhone = form.phone.replace(/\D/g, '');
    if (digitsPhone.length < 10) {
      showToast('Invalid phone number', 'Please enter a valid 11-digit Nigerian phone number.', 'error');
      return false;
    }
    const emailCheck = validateEmail(form.email);
    if (!emailCheck.isValid) {
      showToast('Invalid email', emailCheck.error || 'Please enter a valid email address', 'error');
      return false;
    }
    if (!isPickup && !zonesLoaded && zones.length === 0) {
      showToast('Loading delivery zones', 'Please wait a moment while we load live delivery fees.', 'info');
      return false;
    }
    if (!isPickup && !hasValidDeliveryZone) {
      showToast('Delivery zone required', 'Please select your Lagos delivery zone to calculate your delivery fee.', 'error');
      return false;
    }
    if (!isPickup && !isLegitFreeDelivery && baseZoneFee <= 0) {
      showToast('Delivery fee unavailable', 'Please re-select your delivery zone so we can calculate your delivery fee.', 'error');
      return false;
    }
    if (!isPickup && !hasValidDeliveryAddress) {
      showToast('Street address required', 'Please enter your full street address for delivery.', 'error');
      return false;
    }
    if (items.length === 0) {
      showToast('Cart is empty', 'Add items to your cart first', 'error');
      return false;
    }
    const liveTomorrowLagos = getLagosTomorrowDateString();
    if (cartPreorders.hasPreorder) {
      const preorderCheck = validatePreorderDeliveryDate(isScheduled ? scheduleDate : '', cartPreorders);
      if (!preorderCheck.isValid) {
        showToast('Pre-Order Delivery Date', preorderCheck.error, 'error');
        return false;
      }
      if (isScheduled && (!scheduleDate || scheduleDate < liveTomorrowLagos)) {
        showToast('Invalid Date', 'Scheduled delivery is only available for tomorrow and future dates. For same-day delivery, please turn off scheduling.', 'error');
        return false;
      }
    } else if (isScheduled) {
      if (!scheduleDate) {
        showToast('Delivery Date required', 'Please select a delivery date for your scheduled order', 'error');
        return false;
      }
      if (scheduleDate < liveTomorrowLagos) {
        showToast('Invalid Date', 'Scheduled delivery is only available for tomorrow and future dates. For same-day delivery, please turn off scheduling.', 'error');
        return false;
      }
    }
    return true;
  };



  const checkStock = async (itemsSnapshot) => {
    const res = await verifyCartItemsAvailability(itemsSnapshot);
    if (!res.isValid) {
      setUnavailableItems(res.unavailableItems || []);
      return res.unavailableItems;
    }
    setUnavailableItems([]);
    return null;
  };

  const handleBankTransfer = async (skipCutoffGate = false) => {
    if (skipCutoffGate !== true && cutoffRequiresResolution) {
      setShowCutoffModal(true);
      return;
    }
    if (!validateForm()) return;

    if (appliedCoupon?.code) {
      let matchedCust = null;
      if (appliedCoupon.is_restricted) {
        const customerInfo = {
          name: `${form.firstName} ${form.lastName}`.trim(),
          phone: form.phone,
          email: form.email,
          address: form.address,
        };
        const eligibility = isCustomerEligibleForCoupon(appliedCoupon.code, customerInfo, true);
        if (!eligibility.eligible) {
          showToast('Invalid Coupon', eligibility.error || 'This coupon is valid only for eligible customers.', 'error');
          removeCoupon();
          return;
        }
        matchedCust = eligibility.matchedCustomer;
      }
      const alreadyUsed = await checkCustomerAlreadyUsedCoupon(appliedCoupon.code, form.phone, form.email, matchedCust);
      if (alreadyUsed) {
        const msg = getLastCouponError() || 'You have already used this coupon code on a previous order.';
        showToast('Coupon Error', msg, 'error');
        removeCoupon();
        return;
      }
    }

    const itemsSnapshot = [...items];
    if (promoRewardItem && !promoRewardItem.is_free_delivery) {
      itemsSnapshot.push({ id: promoRewardItem.productId || null, name: promoRewardItem.name, price: 0, qty: promoRewardItem.qty, is_promo_reward: true });
    }
    if (appliedCoupon?.type === 'free_guinea_fowl') {
      itemsSnapshot.push({ id: null, name: 'Free Guinea Fowl (Promo)', price: 0, qty: 1, is_promo_reward: true });
    }
    setProcessing(true);

    const stockFailures = await checkStock(itemsSnapshot);
    if (stockFailures?.length) {
      const msg = stockFailures
        .map(i => i.message || (i.availableStock === 0 ? `${i.name} is out of stock` : `Only ${i.availableStock} left of ${i.name}`))
        .join(' · ');
      showToast('Cannot place order', msg, 'error');
      setProcessing(false);
      return;
    }

    let freshQuote = null;
    try {
      const { data: qData } = await publicSupabase.rpc('quote_checkout', {
        p: buildQuotePayload({
          items: itemsSnapshot,
          deliveryZone: isPickup ? 'Store Pickup' : (matchedLiveZone?.zone?.name || matchedLiveZone?.area?.name || resolvedAreaName || ''),
          deliveryArea: isPickup ? '' : (matchedLiveZone?.area?.name || resolvedAreaName || ''),
          couponCode: appliedCoupon?.code || null,
          customerPhone: form.phone || null,
          customerEmail: form.email || null,
          baseDeliveryFee: baseZoneFee,
        }),
      });
      if (qData && typeof qData === 'object') {
        if (qData.valid === false) {
          showToast('Order validation failed', qData.errors?.[0] || 'Please review your basket.', 'error');
          setProcessing(false);
          return;
        }
        freshQuote = qData;
        setServerQuote(qData);
      }
    } catch { /* fallback to verified local quote */ }

    const amountSnapshot = freshQuote?.valid ? Number(freshQuote.total) : effectiveTotal;
    const signature = buildCheckoutSignature({
      items: itemsSnapshot,
      deliveryType,
      deliveryZone: isPickup ? 'Store Pickup' : (matchedLiveZone?.zone?.name || matchedLiveZone?.area?.name || resolvedAreaName || ''),
      deliveryArea: isPickup ? '' : (matchedLiveZone?.area?.name || resolvedAreaName || ''),
      storeId: selectedStoreId,
      couponCode: appliedCoupon?.code || '',
      scheduleDate: isScheduled ? scheduleDate : '',
    });
    const idempotencyKey = getOrCreateIdempotencyKey(signature);

    let orderId;
    try {
      const payload = buildOrderPayload('bank_transfer', itemsSnapshot, idempotencyKey, freshQuote);
      payload.notes = payload.notes + `\nTransfer Name: ${transferName.trim()}`;
      const { data, error } = await orderClient.rpc('create_storefront_order', { p: payload });
      if (error) throw error;
      orderId = data;
    } catch (err) {
      showToast('Failed to place order', err.message, 'error');
      setProcessing(false);
      return;
    }

    const customerName = `${form.firstName} ${form.lastName}`.trim();
    const deliveryLine = isPickup
      ? `Store Pickup — ${stores.find(s => s.id === selectedStoreId)?.name || 'Store'}`
      : displayAddress;

    saveLastOrderForTracking({
      orderId,
      contact: form.phone || form.email,
      total: Number(amountSnapshot),
    });
    clearIdempotencyKey();

    trackPurchase({
      orderId,
      total: Number(amountSnapshot),
      itemsCount: itemsSnapshot.reduce((acc, i) => acc + i.qty, 0),
      items: itemsSnapshot,
      currency: 'NGN',
      customer: {
        email: form.email,
        phone: form.phone,
        firstName: form.firstName,
        lastName: form.lastName,
        postalCode: '100001',
        city: form.city,
        address: form.address,
      },
    });

    if (markConverted) {
      markConverted(orderId);
    }

    if (isSingleItemMode && singleItemId) {
      removeItem(singleItemId);
    } else {
      clearCart();
    }
    await incrementCouponUse();
    setTransferName('');
    setTransferConfirmed(false);
    setTransferNameTouched(false);
    notify('order_confirmed', {
      id: orderId,
      customer_name: customerName,
      customer_email: form.email || null,
      customer_phone: form.phone,
      delivery_address: deliveryLine,
      total: amountSnapshot,
    });
    setSuccessData({ orderId, amount: amountSnapshot, itemCount: itemsSnapshot.reduce((acc, i) => acc + i.qty, 0), deliveryLine });
    setProcessing(false);
  };

  const handlePaystack = async (skipCutoffGate = false) => {
    if (skipCutoffGate !== true && cutoffRequiresResolution) {
      setShowCutoffModal(true);
      return;
    }
    if (!validateForm()) return;

    if (appliedCoupon?.code) {
      let matchedCust = null;
      if (appliedCoupon.is_restricted) {
        const customerInfo = {
          name: `${form.firstName} ${form.lastName}`.trim(),
          phone: form.phone,
          email: form.email,
          address: form.address,
        };
        const eligibility = isCustomerEligibleForCoupon(appliedCoupon.code, customerInfo, true);
        if (!eligibility.eligible) {
          showToast('Invalid Coupon', eligibility.error || 'This coupon is valid only for eligible customers.', 'error');
          removeCoupon();
          return;
        }
        matchedCust = eligibility.matchedCustomer;
      }
      const alreadyUsed = await checkCustomerAlreadyUsedCoupon(appliedCoupon.code, form.phone, form.email, matchedCust);
      if (alreadyUsed) {
        const msg = getLastCouponError() || 'You have already used this coupon code on a previous order.';
        showToast('Coupon Error', msg, 'error');
        removeCoupon();
        return;
      }
    }

    const itemsSnapshot = [...items];
    if (promoRewardItem && !promoRewardItem.is_free_delivery) {
      itemsSnapshot.push({ id: promoRewardItem.productId || null, name: promoRewardItem.name, price: 0, qty: promoRewardItem.qty, is_promo_reward: true });
    }
    if (appliedCoupon?.type === 'free_guinea_fowl') {
      itemsSnapshot.push({ id: null, name: 'Free Guinea Fowl (Promo)', price: 0, qty: 1, is_promo_reward: true });
    }
    setProcessing(true);

    const stockFailures = await checkStock(itemsSnapshot);
    if (stockFailures?.length) {
      const msg = stockFailures
        .map(i => i.message || (i.availableStock === 0 ? `${i.name} is out of stock` : `Only ${i.availableStock} left of ${i.name}`))
        .join(' · ');
      showToast('Cannot place order', msg, 'error');
      setProcessing(false);
      return;
    }

    try {
      let freshQuote = null;
      try {
        const { data: qData } = await publicSupabase.rpc('quote_checkout', {
          p: buildQuotePayload({
            items: itemsSnapshot,
            deliveryZone: isPickup ? 'Store Pickup' : (matchedLiveZone?.zone?.name || matchedLiveZone?.area?.name || resolvedAreaName || ''),
            deliveryArea: isPickup ? '' : (matchedLiveZone?.area?.name || resolvedAreaName || ''),
            couponCode: appliedCoupon?.code || null,
            customerPhone: form.phone || null,
            customerEmail: form.email || null,
            baseDeliveryFee: baseZoneFee,
          }),
        });
        if (qData && typeof qData === 'object') {
          if (qData.valid === false) {
            showToast('Order validation failed', qData.errors?.[0] || 'Please review your basket.', 'error');
            setProcessing(false);
            return;
          }
          freshQuote = qData;
          setServerQuote(qData);
        }
      } catch { /* fallback to verified local quote */ }

      const quotedAmount = freshQuote?.valid ? Number(freshQuote.total) : effectiveTotal;

      trackAddPaymentInfo({
        total: quotedAmount,
        itemsCount: itemsSnapshot.reduce((acc, i) => acc + i.qty, 0),
        items: itemsSnapshot,
      });

      const signature = buildCheckoutSignature({
        items: itemsSnapshot,
        deliveryType,
        deliveryZone: isPickup ? 'Store Pickup' : (matchedLiveZone?.zone?.name || matchedLiveZone?.area?.name || resolvedAreaName || ''),
        deliveryArea: isPickup ? '' : (matchedLiveZone?.area?.name || resolvedAreaName || ''),
        storeId: selectedStoreId,
        couponCode: appliedCoupon?.code || '',
        scheduleDate: isScheduled ? scheduleDate : '',
      });
      const idempotencyKey = getOrCreateIdempotencyKey(signature);

      // Hidden until paid: the webhook flips pending_payment -> processing.
      // No notify() and no clearCart() here — email fires on payment,
      // cart clears on the success page.
      const payload = buildOrderPayload('paystack', itemsSnapshot, idempotencyKey, freshQuote);
      payload.status = 'pending_payment';
      const { data: orderId, error } = await orderClient.rpc('create_storefront_order', { p: payload });
      if (error) throw error;

      const correlationId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `chk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

      const res = await fetch(`${SUPABASE_URL}/functions/v1/initialize-payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'apikey': SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ order_id: orderId, origin: window.location.origin, correlation_id: correlationId }),
      });
      const data = await res.json();
      if (!res.ok || !data.authorization_url) throw new Error(data.error || 'Could not start payment');

      const customerData = {
        email: form.email,
        phone: form.phone,
        firstName: form.firstName,
        lastName: form.lastName,
        postalCode: '100001',
        city: form.city,
        address: form.address,
      };

      const compactOrderItems = itemsSnapshot.map((i) => ({
        id: i.id,
        name: i.name,
        category_id: i.category_id || i.category || '',
        price: Number(i.price) || 0,
        qty: Math.max(1, Number(i.qty) || 1),
      }));

      try {
        sessionStorage.setItem('pending_paystack_order', JSON.stringify({
          orderId,
          amount: quotedAmount,
          numItems: itemsSnapshot.reduce((acc, i) => acc + i.qty, 0),
          customer: customerData,
          items: compactOrderItems,
          singleItemId: isSingleItemMode ? singleItemId : null,
        }));
        localStorage.setItem(`pending_snap_customer_${orderId}`, JSON.stringify(customerData));
        localStorage.setItem(`pending_order_items_${orderId}`, JSON.stringify(compactOrderItems));
        saveLastOrderForTracking({
          orderId,
          contact: form.phone || form.email,
          total: quotedAmount,
        });
      } catch {}

      await syncExistingPushSubscription({
        customerPhone: form.phone,
        customerEmail: form.email,
        customer: user,
      }).catch(() => {});

      // Coupon redemption is recorded only when payment is confirmed successful
      window.location.assign(data.authorization_url);
    } catch (err) {
      showToast('Could not start card payment', `${err.message} — you can pay by bank transfer instead.`, 'error');
      setProcessing(false);
    }
  };




  const totalItemCount = items.reduce((sum, i) => sum + Number(i.qty || 1), 0);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/cart");
    }
  };

  if (items.length === 0 && !successData) {
    return (
      <div className="fig67-checkout-page smh-sticky-parent bg-white min-h-dvh mx-[20px] pt-0 pb-[24px] px-0 flex flex-col font-[family-name:var(--font-body)]">
        <div className="smh-sticky-header">
          <div className="smh-sticky-header-inner flex items-center">
            <button
              type="button"
              onClick={handleBack}
              className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer"
              aria-label="Go back"
            >
              <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-3">
          <ShoppingCart size={52} color="#a8a29e" />
          <h2 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#1c1917] m-0">
            Cart is <span>Empty</span>
          </h2>
          <Link
            to="/menu"
            className="mt-2 h-[48px] px-7 rounded-[8px] bg-[var(--ds-red-600)] text-white font-medium text-[15px] inline-flex items-center justify-center no-underline"
          >
            Browse Menu
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
    <div className="fig67-checkout-page smh-sticky-parent bg-white min-h-dvh mx-[20px] pt-0 pb-[104px] px-0 flex flex-col gap-[16px] font-[family-name:var(--font-body)]">
      {/* Sticky Header: Back Button + Checkout Title */}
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

          <h1 className="font-[family-name:var(--font-heading)] font-bold text-[22px] leading-[28px] tracking-[-0.03em] text-[#1c1917] m-0">
            Checkout
          </h1>
        </div>
      </div>

      {/* Single Prioritized Design System Notice */}
      {unavailableItems.length > 0 ? (
        <ToastNotification
          type="error"
          title={
            unavailableItems.length === 1
              ? `${unavailableItems[0].name} is currently unavailable`
              : `${unavailableItems.length} items are currently unavailable`
          }
          message="Remove unavailable items using the trash icon below to place your order."
        />
      ) : hasPastCutoffItems ? (
        <ToastNotification
          type={cutoffRequiresResolution ? "warning" : "info"}
          title={
            hasSameDayItemsWithCutoff
              ? `Mixed cart: ${pastCutoffItems.length === 1 ? pastCutoffItems[0].name : `${pastCutoffItems.length} items`} available tomorrow`
              : pastCutoffItems.length === 1
                ? `${pastCutoffItems[0].name} is available for tomorrow`
                : `${pastCutoffItems.length} items are available for tomorrow`
          }
          message={
            cutoffRequiresResolution
              ? hasSameDayItemsWithCutoff
                ? `Cutoff (${primaryCutoffLabel}) passed. Keeping ${
                    pastCutoffItems.length === 1 ? 'this' : 'these'
                  } schedules your entire mixed cart for tomorrow.`
                : `Closed at ${primaryCutoffLabel}. Schedule for tomorrow or remove.`
              : `Closed at ${primaryCutoffLabel}. Scheduled for ${scheduleDate}.`
          }
        />
      ) : dispatchSurcharge.triggered && !isPickup ? (
        <ToastNotification
          type="info"
          title={`Dedicated Dispatch (${dispatchSurcharge.appliedMultiplier}× Delivery Fee)`}
          message={dispatchSurcharge.customerMessage}
        />
      ) : null}

      {/* Delivery / Store Pickup Segmented Pill */}
      <div
        className="w-full rounded-full bg-[#f9efef] p-[4px] flex items-center gap-[4px]"
        role="tablist"
        aria-label="Fulfillment method"
      >
        {[
          ["delivery", "Delivery"],
          ["pickup", "Store Pickup"],
        ].map(([val, label]) => {
          const active = deliveryType === val;
          return (
            <button
              key={val}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleDeliveryTypeChange(val)}
              className={`flex-1 h-[40px] rounded-full border-0 font-[family-name:var(--font-body)] text-[14px] font-medium tracking-[-0.02em] cursor-pointer transition-all duration-200 active:scale-[0.98] ${
                active ? "bg-[var(--ds-red-600)] text-white shadow-[0_2px_8px_rgba(195,28,26,0.22)]" : "bg-transparent text-[#676767]"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Cart Item Cards + Add another item (matching PNG) */}
      <div className="flex flex-col gap-[10px]">
        {items.map((item) => (
          <div
            key={item.id}
            className="rounded-[8px] bg-[#fafaf9] p-[12px] flex items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {item.image ? (
                <img
                  src={item.image}
                  alt={item.name}
                  className="w-[56px] h-[56px] rounded-[6px] object-cover shrink-0 bg-[#f5f5f4]"
                />
              ) : (
                <div className="w-[56px] h-[56px] rounded-[6px] bg-[#f5f5f4] flex items-center justify-center shrink-0 text-[#a8a29e]">
                  <Utensils size={18} />
                </div>
              )}
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-[13px] font-medium leading-[1.25] tracking-[-0.02em] text-[#57534e] line-clamp-2">
                  {item.name}
                </span>
                <span className="text-[13px] font-semibold tracking-[-0.02em] text-[#1c1917]">
                  {fmt(item.price)} <span className="font-normal text-[#78716c]">/ {item.unit || "Pcs"}</span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="h-[32px] rounded-full bg-[#f5f5f4] px-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateQty?.(item.id, item.qty - 1)}
                  aria-label={`Decrease ${item.name}`}
                  className="w-5 h-5 border-0 bg-transparent inline-flex items-center justify-center text-[#1c1917] cursor-pointer"
                >
                  <Minus size={12} strokeWidth={2.2} />
                </button>
                <span className="text-[13px] font-semibold text-[#1c1917] min-w-[12px] text-center">
                  {item.qty}
                </span>
                <button
                  type="button"
                  onClick={() => updateQty?.(item.id, item.qty + 1)}
                  aria-label={`Increase ${item.name}`}
                  className="w-5 h-5 border-0 bg-transparent inline-flex items-center justify-center text-[#1c1917] cursor-pointer"
                >
                  <Plus size={12} strokeWidth={2.2} />
                </button>
              </div>
              <button
                type="button"
                onClick={() => removeItem?.(item.id)}
                aria-label={`Remove ${item.name}`}
                className="w-[32px] h-[32px] rounded-full border-0 bg-[#fff1f2] text-[var(--ds-red-600)] inline-flex items-center justify-center cursor-pointer"
              >
                <Trash2 size={14} strokeWidth={1.9} />
              </button>
            </div>
          </div>
        ))}

        <CartUpsellRail variant="checkout" />

        <div className="pt-0.5">
          <Link
            to="/menu"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] py-[8px] px-[14px] text-[13px] font-medium text-[#1c1917] no-underline"
          >
            <Plus size={14} strokeWidth={2} />
            <span>Add another item</span>
          </Link>
        </div>
      </div>

      <hr className="border-0 border-t border-[#e7e5e4] m-0" />

      {/* Delivery Section */}
      <div key={deliveryType} className="smh-tab-panel flex flex-col gap-[12px]">
        <h2 className="font-[family-name:var(--font-heading)] font-bold text-[15px] leading-[1.2] tracking-[-0.02em] text-[#1c1917] m-0">
          {isPickup ? "Store Pickup" : "Delivery"}
        </h2>

        {!isPickup ? (
          <>
            <div className="rounded-[8px] bg-[#fafaf9] p-[16px] flex flex-col gap-[16px]">
              <Link to="/address?pick=zone" className="flex items-center justify-between gap-3 no-underline">
                <div className="flex items-center gap-[10px] min-w-0">
                  <img src="/figma-home/header-location.svg" width="22" height="22" alt="" aria-hidden="true" className="shrink-0" />
                  <div className="flex flex-col gap-[2px] min-w-0">
                    <span className="text-[12px] font-medium leading-[16px] text-[#78716c]">Zone</span>
                    <span
                      className={`text-[15px] font-medium leading-[1.25] tracking-[-0.02em] truncate ${
                        hasValidDeliveryZone ? "text-[#1c1917]" : "text-[#c31c1a]"
                      }`}
                    >
                      {displayZone}
                    </span>
                  </div>
                </div>
                <span className="w-[24px] h-[24px] rounded-full border border-[#44403c] inline-flex items-center justify-center shrink-0">
                  <img src="/figma-home/cat-circle-chevron.svg" width="18" height="18" alt="" aria-hidden="true" className="-rotate-90" />
                </span>
              </Link>

              <hr className="border-0 border-t border-[#e7e5e4] m-0" />

              <Link to="/address" className="flex items-center justify-between gap-3 no-underline">
                <div className="flex items-center gap-[10px] min-w-0">
                  <img src="/figma-home/header-location.svg" width="22" height="22" alt="" aria-hidden="true" className="shrink-0" />
                  <div className="flex flex-col gap-[2px] min-w-0">
                    <span className="text-[12px] font-medium leading-[16px] text-[#78716c]">Address</span>
                    <span
                      className={`text-[15px] font-medium leading-[1.3] tracking-[-0.02em] ${
                        hasValidDeliveryAddress ? "text-[#1c1917]" : "text-[#c31c1a]"
                      }`}
                    >
                      {displayAddress}
                    </span>
                  </div>
                </div>
                <span className="w-[24px] h-[24px] rounded-full border border-[#44403c] inline-flex items-center justify-center shrink-0">
                  <img src="/figma-home/cat-circle-chevron.svg" width="18" height="18" alt="" aria-hidden="true" className="-rotate-90" />
                </span>
              </Link>
            </div>
          </>
        ) : (
          <div className="rounded-[8px] bg-[#fafaf9] p-[16px] flex items-center gap-[10px]">
            <Store size={22} color="#c31c1a" className="shrink-0" />
            <div className="flex flex-col gap-[2px]">
              <span className="text-[12px] font-medium text-[#78716c]">Pickup Hub</span>
              <span className="text-[15px] font-medium text-[#1c1917]">
                Smokeyhut Delight Kitchen, Sabo Yaba, Lagos
              </span>
            </div>
          </div>
        )}

        {/* Schedule delivery or pickup for later */}
        <div
          ref={scheduleSectionRef}
          className="rounded-[8px] bg-[#fafaf9] p-[16px] flex flex-col gap-[12px]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-[10px] min-w-0">
              <Calendar size={20} color="#c31c1a" className="shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-[2px] min-w-0">
                <span className="text-[14px] font-medium leading-[1.2] tracking-[-0.02em] text-[#1c1917]">
                  {isPickup ? 'Schedule pickup for later' : 'Schedule delivery for later'}
                </span>
                <span className="text-[12px] text-[#78716c] truncate">
                  {isScheduled && scheduleDate
                    ? `Scheduled for ${formatReleaseDate(scheduleDate, true)}`
                    : isPickup
                      ? 'Standard same-day / next-batch pickup'
                      : 'Standard same-day / next-batch delivery'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (isScheduled && hasPastCutoffItems) {
                  setShowCutoffModal(true);
                  return;
                }
                if (isScheduled && preorderRequiresFutureDate) {
                  showToast(
                    'Pre-order requires future date',
                    `This pre-order releases ${cartPreorders.formattedLatestReleaseDate || cartPreorders.latestReleaseDate}, so it cannot be delivered today.`,
                    'info'
                  );
                  return;
                }
                setIsScheduled((prev) => {
                  const next = !prev;
                  if (next && (!scheduleDate || scheduleDate < earliestAllowedScheduleDate)) {
                    setScheduleDate(earliestAllowedScheduleDate);
                  }
                  if (!next) setScheduleDate('');
                  return next;
                });
              }}
              className={`h-[34px] px-[14px] rounded-full border-0 text-[13px] font-medium cursor-pointer shrink-0 transition-all duration-150 ${
                isScheduled
                  ? 'bg-[var(--ds-red-600)] text-white'
                  : 'bg-[#f5f5f4] text-[#313131]'
              }`}
            >
              {isScheduled ? 'Scheduled' : 'Schedule'}
            </button>
          </div>

          {isScheduled && (
            <div className="pt-1">
              <DSDatePicker
                id="checkout-schedule-date"
                placeholder={isPickup ? 'Select scheduled pickup date' : 'Select scheduled delivery date'}
                value={scheduleDate}
                minDate={earliestAllowedScheduleDate}
                todayDate={todayLagos}
                formatDisplayValue={(val) => formatReleaseDate(val, true)}
                onChange={(val) => {
                  if (val && val < earliestAllowedScheduleDate) {
                    showToast(
                      'Select a future date',
                      'Scheduled orders cannot be set for today. Turn off scheduling if you want same-day delivery.',
                      'info'
                    );
                    setScheduleDate(earliestAllowedScheduleDate);
                    return;
                  }
                  setScheduleDate(val);
                }}
                triggerClassName="!h-[48px] !rounded-[8px] !bg-white !border !border-[#e7e5e4] !text-[14px]"
              />
            </div>
          )}
        </div>
      </div>

      <hr className="border-0 border-t border-[#e7e5e4] m-0" />

      {/* Contact Details */}
      <div className="flex flex-col gap-[10px]">
        <h2 className="font-[family-name:var(--font-heading)] font-bold text-[15px] leading-[1.2] tracking-[-0.02em] text-[#1c1917] m-0">
          Contact Details
        </h2>
        <div className="grid grid-cols-2 gap-[8px]">
          <input
            type="text"
            value={form.firstName}
            onChange={set('firstName')}
            onBlur={() => handleContactBlur('firstName')}
            placeholder="First name"
            aria-label="First name"
            className="h-[46px] rounded-[8px] bg-[#fafaf9] border-0 px-[14px] text-[14px] text-[#1c1917] placeholder:text-[#a8a29e] outline-none"
          />
          <input
            type="text"
            value={form.lastName}
            onChange={set('lastName')}
            onBlur={() => handleContactBlur('lastName')}
            placeholder="Last name"
            aria-label="Last name"
            className="h-[46px] rounded-[8px] bg-[#fafaf9] border-0 px-[14px] text-[14px] text-[#1c1917] placeholder:text-[#a8a29e] outline-none"
          />
        </div>
        <input
          type="tel"
          inputMode="tel"
          value={form.phone}
          onChange={set('phone')}
          onBlur={() => handleContactBlur('phone')}
          placeholder="Phone number (e.g. 08012345678)"
          aria-label="Phone number"
          className="h-[46px] rounded-[8px] bg-[#fafaf9] border-0 px-[14px] text-[14px] text-[#1c1917] placeholder:text-[#a8a29e] outline-none"
        />
        <input
          type="email"
          inputMode="email"
          value={form.email}
          onChange={set('email')}
          onBlur={() => handleContactBlur('email')}
          placeholder="Email address"
          aria-label="Email address"
          className="h-[46px] rounded-[8px] bg-[#fafaf9] border-0 px-[14px] text-[14px] text-[#1c1917] placeholder:text-[#a8a29e] outline-none"
        />
      </div>

      <hr className="border-0 border-t border-[#e7e5e4] m-0" />

      {/* Note for the rider */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-[2px]">
            <span className="text-[15px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#1c1917]">
              Note for the rider
            </span>
            <span className="text-[13px] font-normal leading-[18px] text-[#a8a29e]">
              Delivery instruction (optional)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRiderNoteOpen((v) => !v)}
            className="h-[36px] px-[14px] rounded-full bg-[#f5f5f4] text-[#313131] border-0 inline-flex items-center gap-[6px] text-[14px] font-medium tracking-[-0.02em] leading-none cursor-pointer shrink-0"
          >
            <Plus size={14} strokeWidth={2} />
            <span>Add</span>
          </button>
        </div>

        {riderNoteOpen && (
          <textarea
            id="checkout-notes"
            value={form.notes}
            onChange={set("notes")}
            placeholder="Delivery instruction (optional)"
            rows={2}
            className="w-full rounded-[8px] bg-[#fafaf9] border-0 p-3 font-[family-name:var(--font-body)] text-[14px] text-[#1c1917] placeholder:text-[#a8a29e] outline-none resize-none"
          />
        )}
      </div>

      <hr className="border-0 border-t border-[#e7e5e4] m-0" />

      {/* Discount Code Row */}
      {appliedCoupon ? (
        <div className="flex items-center justify-between px-3.5 py-3 rounded-[8px] bg-[#f0fdf4] border border-[#86efac]">
          <div className="flex items-center gap-2 text-[14px]">
            <Tag size={15} color="#16a34a" />
            <span className="font-bold text-[#16a34a]">{appliedCoupon.code}</span>
            <span className="text-[#57534e]">
              {appliedCoupon.type === "free_guinea_fowl" ? "1 Free Guinea Fowl" : `−${fmt(couponDiscount)}`}
            </span>
          </div>
          <button type="button" onClick={removeCoupon} className="border-0 bg-transparent text-[#78716c] cursor-pointer p-1">
            <X size={16} />
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-[8px]">
            <label htmlFor="checkout-coupon-code" className="sr-only">Discount code</label>
            <input
              id="checkout-coupon-code"
              value={couponCode}
              onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponError(""); }}
              onKeyDown={(e) => e.key === "Enter" && applyCoupon()}
              placeholder="Discount code"
              className="flex-1 h-[48px] rounded-[8px] bg-[#fafaf9] border-0 px-[14px] text-[14px] tracking-[-0.02em] text-[#1c1917] placeholder:text-[#a8a29e] outline-none"
            />
            <button
              type="button"
              onClick={applyCoupon}
              disabled={couponLoading || !couponCode.trim()}
              className="w-[96px] h-[48px] rounded-[8px] bg-[var(--ds-red-600)] text-white border-0 text-[14px] font-medium tracking-[-0.02em] flex items-center justify-center cursor-pointer shrink-0"
            >
              {couponLoading ? <Loader2 size={16} className="animate-spin" /> : "Apply"}
            </button>
          </div>
          {couponError && <span className="text-[12px] text-[var(--ds-red-600)]">{couponError}</span>}
        </div>
      )}

      {/* Order Summary Card */}
      <div className="rounded-[8px] bg-[#fafaf9] p-[16px] flex flex-col gap-[14px]">
        <div className="flex items-center justify-between text-[14px] leading-[1.2] tracking-[-0.02em] text-[#1c1917]">
          <span>Subtotal ({totalItemCount} {totalItemCount === 1 ? "item" : "items"})</span>
          <span>{fmtCta(effectiveSubtotal)}</span>
        </div>
        {!isPickup && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[14px] leading-[1.2] tracking-[-0.02em] text-[#1c1917]">
              <span>Delivery Fee</span>
              <span className={!hasValidDeliveryZone && !isLegitFreeDelivery ? "font-medium text-[#c31c1a]" : ""}>
                {!hasValidDeliveryZone && !isLegitFreeDelivery
                  ? "Select zone"
                  : effectiveDeliveryFee === 0 && isLegitFreeDelivery
                    ? "Free"
                    : productCustomDeliveryFee !== null && baseZoneFee > effectiveDeliveryFee
                      ? (
                        <>
                          <span className="line-through text-[#a8a29e] text-[12px] mr-1.5">{fmt(baseZoneFee)}</span>
                          <span className="font-medium text-[#1c1917]">{fmt(effectiveDeliveryFee)}</span>
                        </>
                      )
                      : fmt(effectiveDeliveryFee)}
              </span>
            </div>
            {productCustomDeliveryFee !== null && effectiveDeliveryFee > 0 ? (
              <span className="text-[12px] text-[#78716c] leading-[1.35]">
                Reduced delivery fee applied for {resolvedAreaName}
                {baseZoneFee > effectiveDeliveryFee ? ` (was ${fmt(baseZoneFee)}).` : '.'}
              </span>
            ) : freeShippingEval.excludedByLocation ? (
              <span className="text-[12px] text-[#78716c] leading-[1.35]">
                Free delivery promo does not cover {resolvedAreaName} — standard delivery fee applies.
              </span>
            ) : freeShippingEval.hasFreeShippingCoverage && freeShippingEval.hasLocationRestrictions && !hasValidDeliveryZone ? (
              <span className="text-[12px] text-[#78716c] leading-[1.35]">
                Free delivery applies to eligible Lagos areas — select your zone above.
              </span>
            ) : null}
          </div>
        )}
        {effectiveDiscount > 0 && (
          <div className="flex items-center justify-between text-[14px] leading-[1.2] tracking-[-0.02em] text-[#16a34a]">
            <span>Discount</span>
            <span>−{fmt(effectiveDiscount)}</span>
          </div>
        )}
        <div className="flex items-center justify-between text-[14px] leading-[1.2] tracking-[-0.02em] text-[#1c1917]">
          <span>Tax</span>
          <span>{fmtCta(effectiveVat)}</span>
        </div>
        <div className="flex items-center justify-between text-[15px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#1c1917]">
          <span>Total</span>
          <span>{fmtCta(effectiveTotal)}</span>
        </div>
      </div>

      {/* Payment Method */}
      <div className="flex flex-col gap-[12px]">
        <h2 className="font-[family-name:var(--font-heading)] font-bold text-[15px] leading-[1.2] tracking-[-0.02em] text-[#1c1917] m-0">
          Payment Method
        </h2>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-[8px] text-[#00c3f7]">
            <PaystackIcon size={18} />
            <span className="text-[14px] font-medium leading-[1.2] tracking-[-0.02em] text-[#1c1917]">
              Pay with Paystack
            </span>
          </div>
          <span className="w-[18px] h-[18px] rounded-full border border-[#313131] inline-flex items-center justify-center shrink-0">
            <span className="w-[10px] h-[10px] rounded-full bg-[var(--ds-red-600)]" />
          </span>
        </div>
      </div>

      {/* Fixed Bottom Place Order CTA */}
      <div className="fixed inset-x-0 bottom-0 z-[290] mx-auto w-full max-w-[440px] px-[20px] pt-2 pb-[max(16px,env(safe-area-inset-bottom))] bg-white">
        <button
          type="button"
          onClick={() => {
            if (cutoffRequiresResolution) {
              setShowCutoffModal(true);
              return;
            }
            if (!validateForm()) return;
            if (isScheduled && scheduleDate) {
              setShowScheduleConfirmModal(true);
              return;
            }
            if (!disclaimerAgreed) {
              setShowOrderingNoticeModal(true);
              return;
            }
            handlePaystack(false);
          }}
          disabled={processing}
          className="w-full h-[54px] rounded-[8px] bg-[var(--ds-red-600)] text-white border-0 font-[family-name:var(--font-body)] font-medium text-[16px] tracking-[-0.02em] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {processing ? (
            <>
              <Loader2 size={18} className="animate-spin" /> Processing…
            </>
          ) : (
            "Place Order"
          )}
        </button>
      </div>

      <CutoffClosedSheet
        isOpen={showCutoffModal}
        items={pastCutoffItems}
        hasSameDayItems={hasSameDayItemsWithCutoff}
        onClose={() => {
          setCutoffDismissed(true);
          setShowCutoffModal(false);
        }}
        onProceedNextDay={() => {
          setCutoffAck(true);
          setCutoffDismissed(true);
          setShowCutoffModal(false);
          setIsScheduled(true);
          setScheduleDate((prev) =>
            !prev || prev < earliestAllowedScheduleDate ? earliestAllowedScheduleDate : prev
          );
          requestAnimationFrame(() => {
            scheduleSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            document.getElementById('checkout-schedule-date')?.focus?.();
          });
        }}
        onRemoveAffectedItems={() => {
          const removedCount = pastCutoffItems.length;
          const remainingCount = Math.max(0, items.length - removedCount);
          pastCutoffItems.forEach((it) => removeItem(it.id));
          setShowCutoffModal(false);
          setCutoffAck(false);
          setCutoffDismissed(false);
          if (!cartPreorders.hasPreorder) {
            setIsScheduled(false);
            setScheduleDate('');
          }
          showToast(
            'Bag updated',
            remainingCount > 0
              ? `${removedCount === 1 ? 'Affected item' : 'Affected items'} removed. You can continue with same-day delivery.`
              : `${removedCount === 1 ? 'Affected item' : 'Affected items'} removed. Browse other available items.`,
            'success'
          );
          if (remainingCount === 0) {
            navigate('/menu');
          }
        }}
      />

      <ScheduledOrderConfirmModal
        isOpen={showScheduleConfirmModal}
        scheduleDate={scheduleDate}
        isPickup={isPickup}
        canSwitchToSameDay={canSwitchScheduledToToday}
        lockedReason={scheduleLockedReason}
        onProceed={() => {
          setShowScheduleConfirmModal(false);
          if (!disclaimerAgreed) {
            setShowOrderingNoticeModal(true);
            return;
          }
          handlePaystack(false);
        }}
        onSwitchToToday={() => {
          setShowScheduleConfirmModal(false);
          if (!canSwitchScheduledToToday) return;
          setIsScheduled(false);
          setScheduleDate('');
          setTempScheduleDate('');
          requestAnimationFrame(() => {
            scheduleSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
          showToast(
            'Switched to today',
            isPickup
              ? 'Scheduled pickup turned off. Your order is now set for pickup today. Tap Place Order to continue.'
              : 'Scheduled delivery turned off. Your order is now set for delivery today. Tap Place Order to continue.',
            'success'
          );
        }}
        onClose={() => {
          setShowScheduleConfirmModal(false);
          requestAnimationFrame(() => {
            scheduleSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        }}
      />

      <CheckoutDisclaimerModal
        isOpen={showOrderingNoticeModal}
        onAgree={() => {
          handleToggleDisclaimer(true);
          setShowOrderingNoticeModal(false);
          handlePaystack(false);
        }}
        onClose={() => setShowOrderingNoticeModal(false)}
      />
    </div>

      {/* Success overlay */}
      {successData && (
        <div className="cart-overlay open" onClick={() => setSuccessData(null)} />
      )}

      {/* Success drawer */}
      {successData && (
      <div
        className="dash-drawer checkout-drawer-premium open"
        style={{ width: '100%', maxWidth: 480, display: 'flex', flexDirection: 'column', boxShadow: '-12px 0 48px rgba(0,0,0,0.1)' }}
      >
        <div className="dash-drawer-header" style={{ padding: '24px 28px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--white)' }}>
          <span style={{ fontWeight: 800, fontSize: '1.2rem', color: 'var(--text)' }}>Order</span>
          <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => setSuccessData(null)}><X size={24} /></button>
        </div>

        <div className="dash-drawer-content" style={{ flex: 1, overflowY: 'auto', padding: '28px' }}>
          {successData && (
            <>
              <div style={{ textAlign: 'center', marginBottom: 28 }}>
                <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(34,197,94,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                  <CheckCircle size={32} color="#22c55e" />
                </div>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 900, marginBottom: 8, color: 'var(--text)' }}>Order received!</h2>
                <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Your order has been saved and will be processed shortly.
                </p>
              </div>

              <div style={{ padding: '16px', background: 'var(--black2)', border: '1px solid var(--border-subtle)', borderRadius: 12, marginBottom: 16 }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginBottom: 8 }}>Your Order Reference</div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                  <code style={{ color: 'var(--text)', fontWeight: 800, fontSize: '1.1rem', letterSpacing: '0.05em' }}>{successData.orderId}</code>
                  <button
                    onClick={() => { navigator.clipboard.writeText(successData.orderId); showToast('Copied!', 'Order reference copied', 'success'); }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', fontSize: '0.8rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}
                  ><Copy size={14} /> Copy</button>
                </div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Save this reference. Quote it if you need to follow up.</div>
              </div>

              <div style={{ padding: '16px', background: 'var(--white)', border: '1px solid var(--border-subtle)', borderRadius: 12, marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Items</span>
                  <span style={{ fontWeight: 600, color: 'var(--text)' }}>{successData.itemCount}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Delivery to</span>
                  <span style={{ fontWeight: 600, color: 'var(--text)', textAlign: 'right' }}>{successData.deliveryLine}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Payment</span>
                  <span style={{ fontWeight: 600, color: '#16a34a' }}>Confirmed by you</span>
                </div>
                <div style={{ height: 1, background: 'var(--border-subtle)', margin: '12px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text)' }}>Total Paid</span>
                  <span style={{ fontWeight: 900, fontSize: '1.1rem', color: 'var(--text)' }}>{fmt(successData.amount)}</span>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="dash-drawer-footer" style={{ padding: '0 28px 28px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {successData?.orderId && (
            <Link
              to={`/orders?order=${encodeURIComponent(successData.orderId)}`}
              style={{ width: '100%', padding: '14px', borderRadius: 12, background: '#111', color: '#fff', textDecoration: 'none', fontWeight: 800, fontSize: '0.95rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              Track Order Live
            </Link>
          )}
          <button
            type="button"
            onClick={() => window.location.href = '/shop'}
            style={{ width: '100%', padding: '15px', borderRadius: 12, background: '#c0201f', color: '#fff', border: 'none', fontWeight: 800, fontSize: '1rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            Done — Back to Shop
          </button>
        </div>
      </div>
      )}
    </>
  );
}
