import { describe, it, expect } from 'vitest';
import { matchDeliveryZone, resolveSavedDeliveryZone, isInformationalNoticeAlias } from './deliveryMatcher';

// Exact alphabetical zone ordering from live Supabase (`delivery_zones` ordered by `name` ASC)
const LIVE_LIKE_ZONES = [
  {
    id: 10,
    name: 'Location 10',
    slug: 'location-10',
    price: 3000,
    is_active: true,
    delivery_areas: [
      { id: 104, name: 'Ojota', aliases: [] },
      { id: 78, name: 'Victoria Island', aliases: ['VI'] },
    ],
  },
  {
    id: 11,
    name: 'Location 12',
    slug: 'location-12',
    price: 4000,
    is_active: true,
    delivery_areas: [
      { id: 82, name: 'Lekki County', aliases: ['lekki county home'] },
    ],
  },
  {
    id: 16,
    name: 'Location 15',
    slug: 'location-15',
    price: 8000,
    is_active: true,
    delivery_areas: [
      { id: 101, name: 'ojo', aliases: [] },
    ],
  },
  {
    id: 4,
    name: 'Location 4',
    slug: 'location-4',
    price: 3500,
    is_active: true,
    delivery_areas: [
      { id: 121, name: 'LEKKI', aliases: [] },
    ],
  },
  {
    id: 5,
    name: 'Location 5',
    slug: 'location-5',
    price: 4000,
    is_active: true,
    delivery_areas: [
      { id: 39, name: 'Ojodu Berger', aliases: ['berger'] },
    ],
  },
  {
    id: 25,
    name: '₦10,000 Zone',
    slug: 'zone-10000-1781876044875',
    price: 10000,
    is_active: true,
    delivery_areas: [
      { id: 129, name: 'ibeju lekki', aliases: [] },
    ],
  },
  {
    id: 15,
    name: 'Store Pickup',
    slug: 'store-pickup',
    price: 0,
    is_active: true,
    delivery_areas: [
      { id: 96, name: 'Store Pickup', aliases: ['pickup'] },
    ],
  },
];

describe('matchDeliveryZone exactness & tie-breaking', () => {
  it('ranks LEKKI (₦3,500) before Lekki County (₦4,000) and ibeju lekki (₦10,000) when searching "Lekki"', () => {
    const hits = matchDeliveryZone('Lekki', LIVE_LIKE_ZONES);
    expect(hits.length).toBe(3);
    expect(hits[0].area.name).toBe('LEKKI');
    expect(hits[0].zone.price).toBe(3500);
    expect(hits[1].area.name).toBe('Lekki County');
    expect(hits[1].zone.price).toBe(4000);
    expect(hits[2].area.name).toBe('ibeju lekki');
    expect(hits[2].zone.price).toBe(10000);
  });

  it('matches Lekki County (₦4,000) cleanly when searching "Lekki County"', () => {
    const hits = matchDeliveryZone('Lekki County', LIVE_LIKE_ZONES);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].area.name).toBe('Lekki County');
    expect(hits[0].zone.price).toBe(4000);
  });

  it('ranks exact ojo (₦8,000) before Ojota (₦3,000) and Ojodu Berger (₦4,000) when searching "Ojo"', () => {
    const hits = matchDeliveryZone('Ojo', LIVE_LIKE_ZONES);
    expect(hits.length).toBe(3);
    expect(hits[0].area.name).toBe('ojo');
    expect(hits[0].zone.price).toBe(8000);
    expect(hits[1].area.name).toBe('Ojota');
    expect(hits[2].area.name).toBe('Ojodu Berger');
  });

  it('ranks Ojota (₦3,000) first when searching "Ojota"', () => {
    const hits = matchDeliveryZone('Ojota', LIVE_LIKE_ZONES);
    expect(hits[0].area.name).toBe('Ojota');
    expect(hits[0].zone.price).toBe(3000);
  });

  it('prioritizes exact alias matches cleanly', () => {
    const hits = matchDeliveryZone('VI', LIVE_LIKE_ZONES);
    expect(hits[0].area.name).toBe('Victoria Island');
    expect(hits[0].zone.price).toBe(3000);
  });
});

describe('resolveSavedDeliveryZone deterministic resolution', () => {
  it('resolves legacy saved "Lekki" selection without areaId to LEKKI (₦3,500), NOT Lekki County (₦4,000)', () => {
    const hit = resolveSavedDeliveryZone(
      { areaName: 'Lekki', zoneName: 'Location 4', label: 'Lekki' },
      LIVE_LIKE_ZONES
    );
    expect(hit).not.toBeNull();
    expect(hit.area.name).toBe('LEKKI');
    expect(hit.zone.price).toBe(3500);
  });

  it('resolves saved "Lekki" with no zoneName or areaId to LEKKI (₦3,500)', () => {
    const hit = resolveSavedDeliveryZone({ areaName: 'Lekki' }, LIVE_LIKE_ZONES);
    expect(hit.area.name).toBe('LEKKI');
    expect(hit.zone.price).toBe(3500);
  });

  it('resolves saved "Lekki County" to Lekki County (₦4,000)', () => {
    const hit = resolveSavedDeliveryZone({ areaName: 'Lekki County' }, LIVE_LIKE_ZONES);
    expect(hit.area.name).toBe('Lekki County');
    expect(hit.zone.price).toBe(4000);
  });

  it('resolves saved "Ojo" to ojo (₦8,000), NOT Ojota (₦3,000)', () => {
    const hit = resolveSavedDeliveryZone({ areaName: 'Ojo' }, LIVE_LIKE_ZONES);
    expect(hit.area.name).toBe('ojo');
    expect(hit.zone.price).toBe(8000);
  });

  it('resolves by areaId first when present', () => {
    const hit = resolveSavedDeliveryZone(
      { areaId: 121, zoneId: 4, areaName: 'Lekki', zoneName: 'Location 4' },
      LIVE_LIKE_ZONES
    );
    expect(hit.area.id).toBe(121);
    expect(hit.zone.price).toBe(3500);
  });

  it('falls back to exact alias and ranked fuzzy match for legacy free text', () => {
    const aliasHit = resolveSavedDeliveryZone({ areaName: 'berger' }, LIVE_LIKE_ZONES);
    expect(aliasHit.area.name).toBe('Ojodu Berger');
    expect(aliasHit.zone.price).toBe(4000);

    const fuzzyHit = resolveSavedDeliveryZone({ areaName: 'Lekki Count' }, LIVE_LIKE_ZONES);
    expect(fuzzyHit.area.name).toBe('Lekki County');
    expect(fuzzyHit.zone.price).toBe(4000);
  });

  it('ignores informational park-drop notice strings during zone search while preserving real matches', () => {
    const noticeZones = [
      ...LIVE_LIKE_ZONES,
      {
        id: 2,
        name: 'Location 2',
        slug: 'location-2',
        price: 2000,
        is_active: true,
        delivery_areas: [
          {
            id: 201,
            name: 'SAGAMU',
            aliases: [
              'DELIVERY IS WITHIN 24HOURS/YOU ARE PICKING UP AT THE PARK',
              'KINDLY TAKE NOTE 2000 IS FOR DISPATCH FEE TAKING IT TO THE PARK',
            ],
          },
          {
            id: 202,
            name: 'AREPO/MAGBORO/IBAFO/MOWE',
            aliases: [
              'DELIVERY IS WITHIN 24HOURS/YOU ARE PICKING UP  AT THE PARK',
              'KINDLY TAKE NOTE 2000 IS FOR DISPATCH FEE  TAKING IT TO THE PARK',
            ],
          },
        ],
      },
      {
        id: 5,
        name: 'Location 5',
        slug: 'location-5',
        price: 4000,
        is_active: true,
        delivery_areas: [{ id: 501, name: 'Amuwo Odofin', aliases: [] }],
      },
      {
        id: 6,
        name: 'Location 6',
        slug: 'location-6',
        price: 4000,
        is_active: true,
        delivery_areas: [{ id: 601, name: 'ago palace', aliases: [] }],
      },
    ];

    expect(isInformationalNoticeAlias('DELIVERY IS WITHIN 24HOURS/YOU ARE PICKING UP AT THE PARK')).toBe(true);
    expect(isInformationalNoticeAlias('thomas')).toBe(false);

    // Notice keywords must NOT match park-drop zones
    expect(matchDeliveryZone('park', noticeZones)).toEqual([]);
    expect(matchDeliveryZone('2000', noticeZones)).toEqual([]);
    expect(matchDeliveryZone('dispatch', noticeZones)).toEqual([]);
    expect(matchDeliveryZone('delivery', noticeZones)).toEqual([]);

    // Real city/area queries match with exact zone table prices
    const sagamuHits = matchDeliveryZone('Sagamu', noticeZones);
    expect(sagamuHits[0].area.name).toBe('SAGAMU');
    expect(sagamuHits[0].zone.price).toBe(2000);

    const arepoHits = matchDeliveryZone('Arepo', noticeZones);
    expect(arepoHits[0].area.name).toBe('AREPO/MAGBORO/IBAFO/MOWE');
    expect(arepoHits[0].zone.price).toBe(2000);

    const amuwoHits = matchDeliveryZone('Amuwo Odofin', noticeZones);
    expect(amuwoHits[0].area.name).toBe('Amuwo Odofin');
    expect(amuwoHits[0].zone.price).toBe(4000);

    const agoHits = matchDeliveryZone('ago palace', noticeZones);
    expect(agoHits[0].area.name).toBe('ago palace');
    expect(agoHits[0].zone.price).toBe(4000);
  });
});
