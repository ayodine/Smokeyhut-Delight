import { readSavedAddress } from './onboardingProfile';
import { readSavedDeliveryZone } from '../components/DeliveryAreaSheet';

const ZONE_FEES = {
  'Abule Egba': 2000,
  'Sabo Yaba': 1500,
  'Yaba': 1500,
  'Ikeja': 2500,
  'Lekki': 3500,
  'Victoria Island': 3500,
  'Ikoyi': 3500,
  'Store Pickup': 0,
};

export const DELIVERY_PIN_ENABLED = false;

export function shouldUseMockOrderFallbacks(env = import.meta.env) {
  return Boolean(env?.DEV || env?.VITE_ENABLE_MOCK_ORDERS === 'true');
}

export const fmtNaira = (n) => '₦' + Number(n || 0).toLocaleString('en-NG');

export const fmtNairaDec = (n) =>
  '₦' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function getUnitSuffix(item) {
  const unit = String(item?.unit || '').trim();
  if (unit) return unit;
  const cat = String(item?.category_id || '').toLowerCase();
  if (cat === 'combo') return 'Pack';
  if (cat === 'foods' || cat === 'rice') return 'Bowl';
  return 'Pcs';
}

function parseStoredValue(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return trimmed;
  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
}

export function getStoredDeliveryState() {
  if (typeof window === 'undefined') {
    return { zone: 'Abule Egba', address: 'Select delivery address', fee: 2000 };
  }
  try {
    const savedAddr = readSavedAddress();
    const savedZone = readSavedDeliveryZone();

    const rawZone = parseStoredValue(localStorage.getItem('smokeyhut_delivery_zone'));
    const rawAddr = parseStoredValue(localStorage.getItem('smokeyhut_delivery_address'));
    const feeRaw = localStorage.getItem('smokeyhut_delivery_fee');

    const legacyZone =
      (rawZone && typeof rawZone === 'object'
        ? rawZone.label || rawZone.areaName || rawZone.zone || rawZone.name
        : rawZone) || '';
    const legacyAddress =
      (rawAddr && typeof rawAddr === 'object'
        ? rawAddr.address || rawAddr.formatted || rawAddr.label || rawAddr.areaName
        : rawAddr) || '';

    const isPickup = Boolean(savedAddr?.isPickup || savedZone?.isPickup);
    const zone =
      savedAddr?.areaName ||
      savedZone?.areaName ||
      savedZone?.label ||
      savedAddr?.zoneName ||
      savedZone?.zoneName ||
      legacyZone ||
      '';

    const street = String(savedAddr?.street || savedAddr?.details || '').trim();
    const state = String(savedAddr?.state || 'Lagos State').trim();

    let address = 'Select delivery address';
    if (isPickup) {
      address = 'Store Pickup — Sabo Yaba Kitchen';
    } else if (street) {
      address = [street, zone, state].filter(Boolean).join(', ');
    } else if (savedAddr?.areaName || savedZone?.areaName || savedZone?.label) {
      address = [zone, state].filter(Boolean).join(', ');
    } else if (legacyAddress) {
      address = legacyAddress;
    } else if (legacyZone) {
      address = `${legacyZone}, Lagos State`;
    }

    const parsedLegacyFee =
      rawZone && typeof rawZone === 'object' ? Number(rawZone.fee ?? rawZone.delivery_fee) : NaN;
    let fee = 2000;
    if (isPickup) {
      fee = 0;
    } else if (savedAddr && savedAddr.areaName && Number.isFinite(Number(savedAddr.price))) {
      fee = Number(savedAddr.price);
    } else if (savedZone && savedZone.label && Number.isFinite(Number(savedZone.price))) {
      fee = Number(savedZone.price);
    } else if (feeRaw != null && feeRaw !== '' && Number.isFinite(Number(feeRaw))) {
      fee = Number(feeRaw);
    } else if (Number.isFinite(parsedLegacyFee)) {
      fee = parsedLegacyFee;
    } else if (zone && ZONE_FEES[zone] != null) {
      fee = ZONE_FEES[zone];
    }

    return {
      zone: zone || 'Abule Egba',
      address,
      fee: Number.isFinite(fee) ? fee : 2000,
    };
  } catch {
    return { zone: 'Abule Egba', address: 'Select delivery address', fee: 2000 };
  }
}

const GENERIC_ZONE_TIER_RE = /^(location\s*\d+(?:\/.*)?|₦?[\d,]+\s*zone|zone\s*\d+)$/i;
const PLACEHOLDER_RIDER_NAMES = new Set(['', 'unassigned', 'pending rider', 'assigned rider', 'none', 'null']);

export function formatOrderLocationLabel(order) {
  const rawZone = String(order?.delivery_zone || '').trim();
  const rawAddr = String(order?.delivery_address || '').trim();

  if (rawZone.toLowerCase() === 'store pickup' || /^store pickup/i.test(rawAddr)) {
    return 'Store Pickup — Sabo Yaba';
  }
  if (rawZone && !GENERIC_ZONE_TIER_RE.test(rawZone)) {
    return rawZone;
  }
  if (rawAddr) {
    const parts = rawAddr.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const lastPart = parts[parts.length - 1];
      if (!GENERIC_ZONE_TIER_RE.test(lastPart)) {
        return lastPart;
      }
    }
    return rawAddr;
  }
  return rawZone || 'Lagos Delivery';
}

export function getAssignedRiderName(order) {
  if (order?.rider_type === 'external_third_party') {
    const extName = String(order?.external_rider_name || '').trim();
    return extName ? `Your Rider (${extName})` : 'Your Dispatch Rider';
  }
  const raw = String(order?.rider_name || order?.dispatch_rider || '').trim();
  if (!raw || PLACEHOLDER_RIDER_NAMES.has(raw.toLowerCase())) return '';
  return raw;
}

export function getOrderStatusMeta(order) {
  const f = String(order?.fulfillment_status || '').trim().toLowerCase().replace(/\s+/g, '_');
  const s = String(order?.status || '').trim().toLowerCase().replace(/\s+/g, '_');
  const p = String(order?.payment_status || '').trim().toLowerCase().replace(/\s+/g, '_');
  const d = String(order?.delivery_status || '').trim().toLowerCase().replace(/\s+/g, '_');
  const pk = String(order?.packaging_status || '').trim().toLowerCase().replace(/\s+/g, '_');
  const hasAssignedRider = Boolean(getAssignedRiderName(order));

  if (s === 'cancelled' || f === 'cancelled' || p === 'failed') {
    return {
      key: 'failed',
      label: 'Failed Payment',
      pillClass: 'bg-[#FFE7E1] text-[#C31C1A]',
      inlineTextClass: 'text-[#c31c1a]',
      heroLines: ['Order', 'Cancelled'],
    };
  }
  if (s === 'delivered' || f === 'delivered' || f === 'collected' || d === 'delivered' || Boolean(order?.delivered_at)) {
    if (order?.rider_type === 'external_third_party') {
      return {
        key: 'delivered',
        label: 'Collected by Your Rider',
        pillClass: 'bg-[#DCFCE7] text-[#15803D]',
        inlineTextClass: 'text-[#15803d]',
        heroLines: ['Collected by', 'Your Rider'],
      };
    }
    return {
      key: 'delivered',
      label: 'Delivered',
      pillClass: 'bg-[#DCFCE7] text-[#15803D]',
      inlineTextClass: 'text-[#15803d]',
      heroLines: ['Order', 'Delivered'],
    };
  }
  if (order?.rider_type === 'external_third_party') {
    return {
      key: 'in_transit',
      label: 'Awaiting Your Rider',
      pillClass: 'bg-[#FEF9C3] text-[#A16207]',
      inlineTextClass: 'text-[#1c1917]',
      heroLines: ['Ready For', 'Your Rider'],
    };
  }
  if (f === 'rescheduled' || s === 'rescheduled' || d === 'rescheduled' || Boolean(order?.scheduled_delivery_date)) {
    return {
      key: 'rescheduled',
      label: 'Re-Scheduled',
      pillClass: 'bg-[#DBEAFE] text-[#2563EB]',
      inlineTextClass: 'text-[#1c1917]',
      heroLines: ['Order', 'Re-Scheduled'],
    };
  }
  if (
    f === 'out_for_delivery' ||
    f === 'ready_for_pickup' ||
    s === 'shipped' ||
    s === 'out_for_delivery' ||
    d === 'in_transit' ||
    hasAssignedRider
  ) {
    return {
      key: 'in_transit',
      label: 'In-Transit',
      pillClass: 'bg-[#FEF9C3] text-[#A16207]',
      inlineTextClass: 'text-[#1c1917]',
      heroLines: ['Order', 'In-Transit'],
    };
  }
  if (f === 'packaged' || pk === 'packaged' || f === 'in_production') {
    return {
      key: 'packaged',
      label: 'Packaged',
      pillClass: 'bg-[#FFEDD5] text-[#C2410C]',
      inlineTextClass: 'text-[#1c1917]',
      heroLines: ['Order', 'Packaged'],
    };
  }
  return {
    key: 'received',
    label: 'Order Received',
    pillClass: 'bg-[#F5F5F4] text-[#44403C]',
    inlineTextClass: 'text-[#1c1917]',
    heroLines: ['Order', 'Received'],
  };
}

export function getTimelineStepIndex(order) {
  const f = String(order?.fulfillment_status || '').trim().toLowerCase().replace(/\s+/g, '_');
  const s = String(order?.status || '').trim().toLowerCase().replace(/\s+/g, '_');
  const d = String(order?.delivery_status || '').trim().toLowerCase().replace(/\s+/g, '_');
  const pk = String(order?.packaging_status || '').trim().toLowerCase().replace(/\s+/g, '_');
  const hasAssignedRider = Boolean(getAssignedRiderName(order));
  if (s === 'cancelled' || f === 'cancelled') return -1;
  if (s === 'delivered' || f === 'delivered' || f === 'collected' || d === 'delivered' || Boolean(order?.delivered_at)) return 3;
  if (
    f === 'out_for_delivery' ||
    f === 'ready_for_pickup' ||
    s === 'shipped' ||
    s === 'out_for_delivery' ||
    d === 'in_transit' ||
    hasAssignedRider
  ) return 2;
  if (f === 'packaged' || pk === 'packaged' || f === 'in_production') return 1;
  return 0;
}

export function formatOrderDate(iso) {
  if (!iso) return 'Today';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  } catch {
    return String(iso);
  }
}

export function formatOrderTime(iso) {
  if (!iso) return '10:30';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '10:30';
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  } catch {
    return '10:30';
  }
}

export function formatOrderHistoryTimestamp(iso) {
  if (!iso) return 'Today';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const datePart = d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'Africa/Lagos',
    });
    const timePart = d
      .toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Africa/Lagos',
      })
      .replace(/\s+/g, '')
      .toUpperCase();
    return `${datePart}, ${timePart}`;
  } catch {
    return String(iso);
  }
}

export function getOrderMonthGroup(iso, now = new Date()) {
  const fallbackYear = now.getFullYear();
  const fallbackMonth = now.getMonth();
  let d = iso ? new Date(iso) : now;
  if (Number.isNaN(d.getTime())) d = now;

  const year = d.getFullYear();
  const month = d.getMonth();
  const key = `${year}-${String(month + 1).padStart(2, '0')}`;

  if (year === fallbackYear && month === fallbackMonth) {
    return { key, label: 'This Month' };
  }
  const monthName = d.toLocaleDateString('en-US', { month: 'long' });
  const label = year === fallbackYear ? monthName : `${monthName} ${year}`;
  return { key, label };
}

export const MOCK_CART_ITEMS = [
  {
    id: 'mock-gf-king-1',
    name: 'King Size Smokey Guinea Fowl',
    price: 17000,
    qty: 1,
    category_id: 'guineafowl',
    unit: 'Pcs',
    image: '/figma-home/cat-guinea-fowl-new.png',
    addressLabel: '651 broad Street, Olaniyi, Abule Egba Lagos State...',
    is_mock: true,
  },
  {
    id: 'mock-gf-king-2',
    name: 'King Size Smokey Guinea Fowl',
    price: 17000,
    qty: 1,
    category_id: 'guineafowl',
    unit: 'Pcs',
    image: '/figma-home/cat-guinea-fowl-new.png',
    addressLabel: '651 broad Street, Olaniyi, Abule Egba Lagos State...',
    is_mock: true,
  },
];

export const MOCK_ORDER_HISTORY = [
  {
    id: 'SHD-111656',
    status: 'shipped',
    fulfillment_status: 'out_for_delivery',
    payment_status: 'paid',
    delivery_zone: 'Abule Egba',
    delivery_address: '651 broad Street, Olaniyi, Abule Egba Lagos State',
    delivery_fee: 2000,
    total: 14000,
    rider_name: 'Aminu',
    created_at: '2026-11-19T02:30:00Z',
    is_mock: true,
    order_items: [
      {
        id: 'mock-oi-1',
        product_id: 'mock-gf-king-1',
        name: 'King Size Smokey Guinea Fowl',
        qty: 1,
        price: 12000,
        image: '/figma-home/cat-guinea-fowl-new.png',
      },
    ],
  },
  {
    id: 'SHD-111657',
    status: 'delivered',
    fulfillment_status: 'delivered',
    payment_status: 'paid',
    delivery_zone: 'Abule Egba',
    delivery_address: '651 broad Street, Olaniyi, Abule Egba Lagos State',
    delivery_fee: 2000,
    total: 14000,
    rider_name: 'Aminu',
    created_at: '2026-11-18T10:30:00Z',
    is_mock: true,
    order_items: [
      {
        id: 'mock-oi-2',
        product_id: 'mock-gf-king-1',
        name: 'King Size Smokey Guinea Fowl',
        qty: 1,
        price: 12000,
        image: '/figma-home/cat-guinea-fowl-new.png',
      },
    ],
  },
  {
    id: 'SHD-111658',
    status: 'rescheduled',
    fulfillment_status: 'rescheduled',
    payment_status: 'paid',
    delivery_zone: 'Abule Egba',
    delivery_address: '651 broad Street, Olaniyi, Abule Egba Lagos State',
    scheduled_delivery_date: '2026-11-23',
    delivery_fee: 2000,
    total: 14000,
    rider_name: 'Aminu',
    created_at: '2026-11-15T10:30:00Z',
    is_mock: true,
    order_items: [
      {
        id: 'mock-oi-3',
        product_id: 'mock-gf-king-1',
        name: 'King Size Smokey Guinea Fowl',
        qty: 1,
        price: 12000,
        image: '/figma-home/cat-guinea-fowl-new.png',
      },
    ],
  },
  {
    id: 'SHD-111659',
    status: 'cancelled',
    fulfillment_status: 'cancelled',
    payment_status: 'failed',
    delivery_zone: 'Abule Egba',
    delivery_address: '651 broad Street, Olaniyi, Abule Egba Lagos State',
    delivery_fee: 2000,
    total: 14000,
    rider_name: 'Aminu',
    created_at: '2026-11-01T10:30:00Z',
    is_mock: true,
    order_items: [
      {
        id: 'mock-oi-4',
        product_id: 'mock-gf-king-1',
        name: 'King Size Smokey Guinea Fowl',
        qty: 1,
        price: 12000,
        image: '/figma-home/cat-guinea-fowl-new.png',
      },
    ],
  },
  {
    id: 'SHD-111540',
    status: 'delivered',
    fulfillment_status: 'delivered',
    payment_status: 'paid',
    delivery_zone: 'Lekki Phase 1',
    delivery_address: '14 Admiralty Way, Lekki Phase 1, Lagos',
    delivery_fee: 3500,
    total: 20500,
    rider_name: 'Tunde',
    created_at: '2026-10-28T16:00:00Z',
    is_mock: true,
    order_items: [
      {
        id: 'mock-oi-5',
        product_id: 'mock-gf-king-1',
        name: 'King Size Smokey Guinea Fowl',
        qty: 1,
        price: 17000,
        image: '/figma-home/cat-guinea-fowl-new.png',
      },
    ],
  },
];

export function findMockOrderById(orderId) {
  const clean = String(orderId || '').trim().toUpperCase();
  return MOCK_ORDER_HISTORY.find((o) => String(o.id).toUpperCase() === clean) || null;
}
