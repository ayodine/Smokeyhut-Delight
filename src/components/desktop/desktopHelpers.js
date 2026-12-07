import { matchDeliveryZone } from '../../lib/deliveryMatcher';

export const LAGOS_MAP_PINS = [
  // Primary covered areas (shown as full Smokey Red pills at default overview zoom)
  {
    id: 'yaba',
    name: 'Yaba',
    lat: 6.51,
    lng: 3.3792,
    tier: 'primary',
    isHub: true,
    eta: '2 to 4 hours · Kitchen Hub',
    isExtended: false,
  },
  {
    id: 'ikeja',
    name: 'Ikeja',
    lat: 6.6018,
    lng: 3.3515,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'agege',
    name: 'Agege',
    lat: 6.618,
    lng: 3.3209,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'ojodu-berger',
    name: 'Ojodu Berger',
    lat: 6.6458,
    lng: 3.3749,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'ogba',
    name: 'Ogba',
    lat: 6.6309,
    lng: 3.3404,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'surulere',
    name: 'Surulere',
    lat: 6.5015,
    lng: 3.3581,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'gbagada',
    name: 'Gbagada',
    lat: 6.554,
    lng: 3.3869,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'festac',
    name: 'Festac',
    lat: 6.4664,
    lng: 3.2835,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'ojo',
    name: 'Ojo',
    lat: 6.4614,
    lng: 3.1965,
    tier: 'primary',
    isHub: false,
    eta: 'Up to 24 hours',
    isExtended: true,
  },
  {
    id: 'ikoyi',
    name: 'Ikoyi',
    lat: 6.4549,
    lng: 3.4346,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'victoria-island',
    name: 'Victoria Island',
    lat: 6.4281,
    lng: 3.4219,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'lekki',
    name: 'Lekki',
    lat: 6.4474,
    lng: 3.4723,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'chevron',
    name: 'Chevron',
    lat: 6.4418,
    lng: 3.5356,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'ajah',
    name: 'Ajah',
    lat: 6.4698,
    lng: 3.5852,
    tier: 'primary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },

  // Secondary covered areas (crisp dot markers at overview zoom; expand to pills on zoom >= 12)
  {
    id: 'ilupeju',
    name: 'Ilupeju',
    lat: 6.5536,
    lng: 3.3627,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'maryland',
    name: 'Maryland',
    lat: 6.5718,
    lng: 3.3676,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'ogudu',
    name: 'Ogudu',
    lat: 6.5762,
    lng: 3.3905,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'somolu',
    name: 'Somolu',
    lat: 6.5392,
    lng: 3.3842,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'mushin',
    name: 'Mushin',
    lat: 6.5273,
    lng: 3.3414,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'oshodi',
    name: 'Oshodi',
    lat: 6.5568,
    lng: 3.3422,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'anthony',
    name: 'Anthony',
    lat: 6.5612,
    lng: 3.3712,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'isolo',
    name: 'Isolo',
    lat: 6.5292,
    lng: 3.322,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'egbeda',
    name: 'Egbeda',
    lat: 6.5975,
    lng: 3.2923,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'magodo',
    name: 'Magodo',
    lat: 6.6177,
    lng: 3.3802,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'apapa',
    name: 'Apapa',
    lat: 6.4488,
    lng: 3.359,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'lagos-island',
    name: 'Lagos Island',
    lat: 6.4541,
    lng: 3.3947,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'oniru',
    name: 'Oniru',
    lat: 6.4255,
    lng: 3.4465,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'ikate',
    name: 'Ikate',
    lat: 6.4347,
    lng: 3.497,
    tier: 'secondary',
    isHub: false,
    eta: '4 to 5 hours',
    isExtended: false,
  },
  {
    id: 'sangotedo',
    name: 'Sangotedo',
    lat: 6.4728,
    lng: 3.635,
    tier: 'secondary',
    isHub: false,
    eta: 'Up to 24 hours',
    isExtended: true,
  },
  {
    id: 'ikorodu',
    name: 'Ikorodu',
    lat: 6.6194,
    lng: 3.5105,
    tier: 'secondary',
    isHub: false,
    eta: 'Up to 24 hours',
    isExtended: true,
  },
];

export function resolvePinZoneInfo(pinName, zones = []) {
  const matches = matchDeliveryZone(pinName, zones);
  const top = matches[0];
  if (!top) {
    return {
      found: false,
      label: pinName,
      zoneName: 'Lagos Delivery',
      areaName: pinName,
      areaId: null,
      zoneId: null,
      price: null,
    };
  }

  return {
    found: true,
    label: top.area?.name || pinName,
    zoneName: top.zone?.name || 'Lagos Delivery',
    areaName: top.area?.name || pinName,
    areaId: top.area?.id ?? null,
    zoneId: top.zone?.id ?? null,
    price: Number(top.zone?.price || 0),
  };
}

export function getLagosOpenState(now = new Date()) {
  const lagosNow = new Date(now.toLocaleString('en-US', { timeZone: 'Africa/Lagos' }));
  const mins = lagosNow.getHours() * 60 + lagosNow.getMinutes();
  const sunday = lagosNow.getDay() === 0;
  const openHour = sunday ? 10 : 8;
  const closeHour = sunday ? 17 : 18;
  const isOpen = mins >= openHour * 60 && mins < closeHour * 60;
  return {
    isOpen,
    isSunday: sunday,
    hoursLabel: sunday ? '10:00 AM to 5:00 PM' : '8:00 AM to 6:00 PM',
  };
}

export function getCategoryDescendantIds(rootId, categories = []) {
  const normalizedRoot = String(rootId || '').toLowerCase();
  if (!normalizedRoot) return new Set();
  const scope = new Set([normalizedRoot]);
  let added = true;
  while (added) {
    added = false;
    for (const cat of categories) {
      const id = String(cat?.id || '').toLowerCase();
      const pid = String(cat?.parent_id || '').toLowerCase();
      if (pid && scope.has(pid) && !scope.has(id)) {
        scope.add(id);
        added = true;
      }
    }
  }
  return scope;
}

export function resolveRootCategoryId(categoryId, categories = []) {
  const byId = new Map();
  for (const cat of categories) {
    const id = String(cat?.id || '').toLowerCase();
    if (id) byId.set(id, String(cat?.parent_id || '').toLowerCase());
  }
  let curr = String(categoryId || '').toLowerCase();
  const visited = new Set();
  while (curr && !visited.has(curr)) {
    visited.add(curr);
    const parent = byId.get(curr);
    if (!parent) return curr;
    curr = parent;
  }
  return curr;
}

function collectCategoryPrices(list = [], scope = new Set()) {
  const prices = [];
  for (const p of list) {
    const pCat = String(p?.category_id || '').toLowerCase();
    if (!scope.has(pCat)) continue;
    const basePrice = Number(p?.price || 0);
    if (basePrice > 0) prices.push(basePrice);
    if (Array.isArray(p?.variants)) {
      for (const v of p.variants) {
        const vp = Number(v?.price || 0);
        if (vp > 0) prices.push(vp);
      }
    }
  }
  return prices;
}

export function computeCategoryStartPrices(
  products = [],
  categories = [],
  categoryIds = [],
  fallbackProducts = []
) {
  const map = {};
  for (const rawId of categoryIds) {
    const rootId = String(rawId || '').toLowerCase();
    const scope = getCategoryDescendantIds(rootId, categories);
    const activePrices = collectCategoryPrices(products, scope);
    if (activePrices.length > 0) {
      map[rootId] = Math.min(...activePrices);
      continue;
    }
    const fallbackPrices = collectCategoryPrices(fallbackProducts, scope);
    if (fallbackPrices.length > 0) {
      map[rootId] = Math.min(...fallbackPrices);
    }
  }
  return map;
}
