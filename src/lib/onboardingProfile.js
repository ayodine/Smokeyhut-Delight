import { writeSavedDeliveryZone } from '../components/DeliveryAreaSheet';

export const SAVED_ADDRESS_STORAGE_KEY = 'smokeyhut_saved_address';
export const CUSTOMER_PROFILE_STORAGE_KEY = 'smokeyhut_customer_profile';
export const ONBOARDING_SEEN_STORAGE_KEY = 'smokeyhut_onboarding_seen';

function getStorage(storage) {
  if (storage) return storage;
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

/**
 * Normalizes Nigerian numbers (+234 / 234 / 080...) into 11-digit local format (`08012345678`)
 * compatible with Checkout phone validation. Returns empty string if empty or unparseable.
 */
export function normalizeNigerianPhone(raw) {
  const digits = String(raw || '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+234')) {
    const rest = digits.slice(4).replace(/\D/g, '');
    return rest.length === 10 ? `0${rest}` : `0${rest}`.slice(0, 11);
  }
  if (digits.startsWith('234') && digits.length >= 13) {
    const rest = digits.slice(3).replace(/\D/g, '');
    return rest.length === 10 ? `0${rest}` : `0${rest}`.slice(0, 11);
  }
  const clean = digits.replace(/\D/g, '');
  if (clean.length === 10 && /^[789]/.test(clean)) {
    return `0${clean}`;
  }
  return clean;
}

export function isValidNigerianPhone(raw) {
  const normalized = normalizeNigerianPhone(raw);
  return /^\d{11}$/.test(normalized);
}

export function readSavedAddress(storage) {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(SAVED_ADDRESS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSavedAddress(addrObj, storage) {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    if (!addrObj) {
      store.removeItem(SAVED_ADDRESS_STORAGE_KEY);
      return null;
    }
    const payload = {
      areaName: String(addrObj.areaName || addrObj.label || '').trim(),
      zoneName: String(addrObj.zoneName || '').trim(),
      areaId: addrObj.areaId ?? null,
      zoneId: addrObj.zoneId ?? null,
      price: Number(addrObj.price || 0),
      isPickup: Boolean(addrObj.isPickup),
      categoryId: addrObj.categoryId || 'home',
      label: String(addrObj.label || '').trim(),
      street: String(addrObj.street || addrObj.details || '').trim(),
      state: String(addrObj.state || 'Lagos State').trim(),
      buildingType: String(addrObj.buildingType || 'House').trim(),
      entryCode: String(addrObj.entryCode || '').trim(),
      details: String(addrObj.details || '').trim(),
      additionalDetails: String(addrObj.additionalDetails || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    store.setItem(SAVED_ADDRESS_STORAGE_KEY, JSON.stringify(payload));
    if (payload.label || payload.areaName || payload.isPickup) {
      writeSavedDeliveryZone(
        {
          label: payload.label || payload.areaName || 'Store Pickup (Yaba)',
          zoneName: payload.zoneName,
          areaName: payload.areaName,
          areaId: payload.areaId,
          zoneId: payload.zoneId,
          price: payload.price,
          isPickup: payload.isPickup,
        },
        store
      );
    }
    return payload;
  } catch {
    return null;
  }
}

export function readCustomerProfile(storage) {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(CUSTOMER_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeCustomerProfile(profileObj, storage) {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    if (!profileObj) {
      store.removeItem(CUSTOMER_PROFILE_STORAGE_KEY);
      return null;
    }
    const payload = {
      phone: normalizeNigerianPhone(profileObj.phone || ''),
      email: String(profileObj.email || '').trim(),
      firstName: String(profileObj.firstName || '').trim(),
      lastName: String(profileObj.lastName || '').trim(),
      birthday: String(profileObj.birthday || '').trim(),
      referralCode: String(profileObj.referralCode || '').trim().toUpperCase(),
      marketingOptIn: profileObj.marketingOptIn !== false,
      updatedAt: new Date().toISOString(),
    };
    store.setItem(CUSTOMER_PROFILE_STORAGE_KEY, JSON.stringify(payload));
    return payload;
  } catch {
    return null;
  }
}

export function hasCompletedOnboarding(storage) {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(ONBOARDING_SEEN_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markOnboardingSeen(storage) {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.setItem(ONBOARDING_SEEN_STORAGE_KEY, 'true');
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('smokeyhut:onboarding-completed'));
    }
  } catch {
    // ignore quota errors
  }
}

