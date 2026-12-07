/**
 * Fetch all active delivery zones with their areas from Supabase.
 */
export async function fetchDeliveryZones(supabaseClient) {
  const { data, error } = await supabaseClient
    .from('delivery_zones')
    .select('id, name, slug, price, is_active, delivery_areas(id, name, aliases)')
    .eq('is_active', true)
    .order('name');
  if (error) return [];
  return data || [];
}

/**
 * Fetch a flat sorted list of all delivery areas with their zone price attached.
 * Used by the Orders form and DeliveryZones admin page.
 */
export async function fetchFlatAreas(supabaseClient) {
  const zones = await fetchDeliveryZones(supabaseClient);
  const areas = [];
  for (const zone of zones) {
    if (zone.slug === 'store-pickup' || zone.name.toLowerCase().includes('pickup')) continue;
    for (const area of (zone.delivery_areas || [])) {
      areas.push({
        id: area.id,
        name: area.name,
        aliases: area.aliases || [],
        price: zone.price,
        zone_id: zone.id,
        zone_name: zone.name,
      });
    }
  }
  return areas.sort((a, b) => a.name.localeCompare(b.name));
}

const INFORMATIONAL_NOTICE_ALIAS_RE =
  /\b(within\s*24\s*hours?|picking\s*up\s*at\s*the\s*park|kindly\s*take\s*note|dispatch\s*fee\s*taking)\b/i;

/**
 * Returns true when an alias entry is actually a long customer instruction/notice
 * (e.g. "DELIVERY IS WITHIN 24HOURS/YOU ARE PICKING UP AT THE PARK") rather than
 * a short search synonym/neighborhood alias.
 */
export function isInformationalNoticeAlias(alias) {
  const trimmed = String(alias || '').trim();
  if (!trimmed) return false;
  return trimmed.length > 35 || INFORMATIONAL_NOTICE_ALIAS_RE.test(trimmed);
}

/**
 * Filters out informational customer notice sentences from area aliases so
 * typing words like "park", "2000", "dispatch", or "delivery" does not falsely
 * match unrelated inter-city park-drop zones.
 */
export function getSearchableAliases(aliases) {
  if (!Array.isArray(aliases)) return [];
  return aliases
    .map(a => String(a || '').toLowerCase().trim())
    .filter(a => a && !isInformationalNoticeAlias(a));
}

/**
 * Find matching zones given a query string.
 * Returns array of { zone, area, matchedOn, score } sorted by exactness & length, max 8 results.
 */
export function matchDeliveryZone(query, zones) {
  if (!query || query.trim().length < 2) return [];
  const q = query.toLowerCase().trim();
  const results = [];

  for (const zone of zones || []) {
    // Skip pickup zone from search results
    if (zone.slug === 'store-pickup' || String(zone.name || '').toLowerCase().includes('pickup')) continue;

    // Only match at the area level — never show zone names as results
    for (const area of (zone.delivery_areas || [])) {
      const areaName = String(area.name || '').toLowerCase().trim();
      const aliases = getSearchableAliases(area.aliases);
      let score = 0;

      if (areaName === q) {
        score = 6;
      } else if (aliases.includes(q)) {
        score = 5;
      } else if (areaName.startsWith(q)) {
        score = 4;
      } else if (aliases.some(a => a.startsWith(q))) {
        score = 3;
      } else if (areaName.includes(q)) {
        score = 2;
      } else if (aliases.some(a => a.includes(q))) {
        score = 1;
      }

      if (score > 0) {
        results.push({ zone, area, matchedOn: area.name, score });
      }
    }
  }

  // Deterministic tie-breakers: higher score -> shorter exact/prefix area name -> alphabetical
  const seen = new Set();
  return results
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aLen = String(a.area?.name || '').trim().length;
      const bLen = String(b.area?.name || '').trim().length;
      if (aLen !== bLen) return aLen - bLen;
      return String(a.area?.name || '').localeCompare(String(b.area?.name || ''));
    })
    .filter(r => {
      const key = `${r.zone.id}-${r.area?.id ?? 'zone'}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8);
}

/**
 * Deterministically resolve a saved delivery selection back to its exact live zone & area.
 * Priority: exact areaId -> exact (areaName, zoneId/zoneName) -> exact areaName -> exact alias -> fuzzy fallback.
 */
export function resolveSavedDeliveryZone(saved, zones) {
  if (!saved || !Array.isArray(zones) || zones.length === 0) return null;

  const isObj = typeof saved === 'object';
  const rawAreaId = isObj && saved.areaId != null ? String(saved.areaId) : '';
  const rawZoneId = isObj && saved.zoneId != null ? String(saved.zoneId) : '';
  const targetArea = (isObj ? (saved.areaName || saved.label || '') : String(saved))
    .toLowerCase()
    .trim();
  const targetZoneName = (isObj ? (saved.zoneName || '') : '').toLowerCase().trim();

  const deliverableZones = zones.filter(
    z => z && z.slug !== 'store-pickup' && !String(z.name || '').toLowerCase().includes('pickup')
  );

  // 1. Exact areaId match
  if (rawAreaId) {
    for (const zone of deliverableZones) {
      for (const area of (zone.delivery_areas || [])) {
        if (String(area.id) === rawAreaId) {
          return { zone, area, matchedOn: area.name, score: 7 };
        }
      }
    }
  }

  if (targetArea) {
    // 2. Exact (areaName + zoneId/zoneName) match
    if (rawZoneId || targetZoneName) {
      for (const zone of deliverableZones) {
        const zoneMatches =
          (rawZoneId && String(zone.id) === rawZoneId) ||
          (targetZoneName && String(zone.name || '').toLowerCase().trim() === targetZoneName);
        if (!zoneMatches) continue;
        for (const area of (zone.delivery_areas || [])) {
          if (String(area.name || '').toLowerCase().trim() === targetArea) {
            return { zone, area, matchedOn: area.name, score: 6 };
          }
        }
      }
    }

    // 3. Exact areaName match
    for (const zone of deliverableZones) {
      for (const area of (zone.delivery_areas || [])) {
        if (String(area.name || '').toLowerCase().trim() === targetArea) {
          return { zone, area, matchedOn: area.name, score: 6 };
        }
      }
    }

    // 4. Exact alias match
    for (const zone of deliverableZones) {
      for (const area of (zone.delivery_areas || [])) {
        const aliases = getSearchableAliases(area.aliases);
        if (aliases.includes(targetArea)) {
          return { zone, area, matchedOn: area.name, score: 5 };
        }
      }
    }

    // 5. Ranked fuzzy fallback for legacy custom text
    if (targetArea.length >= 2) {
      const hits = matchDeliveryZone(targetArea, zones);
      if (hits.length > 0) return hits[0];
    }
  }

  return null;
}

const STREET_KEYWORD_RE = /\b(street|st|road|rd|avenue|ave|close|crescent|way|lane|ln|drive|dr|estate|phase|flat|block|plot|off|bus\s*stop|layout|house|apt)\b/i;
const IGNORE_ADDRESS_TOKENS = new Set([
  'no', 'plot', 'block', 'flat', 'house', 'street', 'st', 'road', 'rd',
  'avenue', 'ave', 'close', 'crescent', 'way', 'lane', 'ln', 'drive', 'dr',
  'estate', 'phase', 'off', 'lagos', 'state', 'nigeria', 'bustop', 'bus', 'stop',
]);

export function isLikelyFullAddress(query) {
  const q = String(query || '').trim();
  if (!q) return false;
  if (/^\d+\b/.test(q) || STREET_KEYWORD_RE.test(q) || q.includes(',')) return true;
  return q.split(/\s+/).filter(Boolean).length >= 3;
}

export function suggestDeliveryZonesForAddress(query, liveAreas = [], zones = []) {
  const fullAddressDetected = isLikelyFullAddress(query);
  if (!fullAddressDetected) {
    return { fullAddressDetected: false, suggestions: [] };
  }

  const tokens = String(query || '')
    .toLowerCase()
    .replace(/[,./#-]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !IGNORE_ADDRESS_TOKENS.has(t));

  const seen = new Set();
  const matched = [];

  for (const token of tokens) {
    for (const area of liveAreas) {
      const aName = String(area.areaName || '').toLowerCase();
      const zName = String(area.zoneName || '').toLowerCase();
      if (aName.includes(token) || zName.includes(token)) {
        const key = `${area.zoneName || ''}-${area.areaName || ''}`.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          matched.push(area);
        }
      }
    }
    if (zones.length > 0) {
      for (const m of matchDeliveryZone(token, zones)) {
        const item = {
          areaName: m.area?.name || m.zone?.name || '',
          zoneName: m.zone?.name || '',
          price: Number(m.zone?.price || 0),
        };
        const key = `${item.zoneName}-${item.areaName}`.toLowerCase();
        if (item.areaName && !seen.has(key)) {
          seen.add(key);
          matched.push(item);
        }
      }
    }
  }

  if (matched.length > 0) {
    return { fullAddressDetected: true, suggestions: matched.slice(0, 6) };
  }

  const fallback = liveAreas.length > 0
    ? liveAreas.slice(0, 5)
    : (zones || [])
        .filter((z) => z.slug !== 'store-pickup' && !String(z.name || '').toLowerCase().includes('pickup'))
        .slice(0, 5)
        .map((z) => ({
          areaName: (z.delivery_areas?.[0]?.name) || z.name,
          zoneName: z.name,
          price: Number(z.price || 0),
        }));

  return { fullAddressDetected: true, suggestions: fallback };
}
