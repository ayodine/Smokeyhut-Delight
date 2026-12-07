import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, MapPin, Store, Search, CheckCircle2, Truck } from 'lucide-react';
import { publicSupabase } from '../lib/supabase';
import { fetchDeliveryZones, getSearchableAliases } from '../lib/deliveryMatcher';

export const DELIVERY_ZONE_STORAGE_KEY = 'smokeyhut_selected_zone';
const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

function getStorage(storage) {
  if (storage) return storage;
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

export function readSavedDeliveryZone(storage) {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(DELIVERY_ZONE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.label) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeSavedDeliveryZone(zoneObj, storage) {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    if (!zoneObj) {
      store.removeItem(DELIVERY_ZONE_STORAGE_KEY);
      return null;
    }
    const normalized = {
      label: String(zoneObj.label || '').trim(),
      zoneName: zoneObj.zoneName || '',
      areaName: zoneObj.areaName || '',
      areaId: zoneObj.areaId ?? null,
      zoneId: zoneObj.zoneId ?? null,
      price: Number(zoneObj.price || 0),
      isPickup: Boolean(zoneObj.isPickup),
      updatedAt: new Date().toISOString(),
    };
    store.setItem(DELIVERY_ZONE_STORAGE_KEY, JSON.stringify(normalized));
    return normalized;
  } catch {
    return null;
  }
}

export default function DeliveryAreaSheet({ isOpen, onClose, selectedZone, onSelectZone }) {
  const dialogRef = useRef(null);
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (isOpen) {
      if (!el.open && typeof el.showModal === 'function') {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || zones.length > 0) return;
    let cancelled = false;
    setLoading(true);
    fetchDeliveryZones(publicSupabase)
      .then((rows) => {
        if (!cancelled) {
          setZones(rows || []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, zones.length]);

  const flatAreas = useMemo(() => {
    const list = [];
    for (const z of zones) {
      const slug = String(z.slug || '').toLowerCase();
      const zName = String(z.name || '').trim();
      if (slug === 'store-pickup' || zName.toLowerCase().includes('pickup')) continue;
      const areas = Array.isArray(z.delivery_areas) ? z.delivery_areas : [];
      if (areas.length === 0) {
        list.push({
          key: `zone-${z.id}`,
          label: zName,
          zoneName: zName,
          areaName: '',
          areaId: null,
          zoneId: z.id,
          price: Number(z.price || 0),
          aliases: [],
        });
      } else {
        for (const a of areas) {
          list.push({
            key: `area-${a.id}`,
            label: a.name,
            zoneName: zName,
            areaName: a.name,
            areaId: a.id,
            zoneId: z.id,
            price: Number(z.price || 0),
            aliases: Array.isArray(a.aliases) ? a.aliases : [],
          });
        }
      }
    }
    return list.sort((a, b) => a.label.localeCompare(b.label));
  }, [zones]);

  const filteredAreas = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return flatAreas.slice(0, 40);
    const rank = (item) => {
      const lbl = item.label.toLowerCase().trim();
      const aliases = getSearchableAliases(item.aliases);
      if (lbl === q) return 5;
      if (aliases.includes(q)) return 4;
      if (lbl.startsWith(q)) return 3;
      if (aliases.some((al) => al.startsWith(q))) return 2;
      if (lbl.includes(q) || aliases.some((al) => al.includes(q))) return 1;
      return 0;
    };
    return flatAreas
      .filter((item) => {
        if (item.label.toLowerCase().includes(q)) return true;
        if (item.zoneName.toLowerCase().includes(q)) return true;
        return getSearchableAliases(item.aliases).some((al) => al.includes(q));
      })
      .sort((a, b) => {
        const diff = rank(b) - rank(a);
        if (diff !== 0) return diff;
        if (a.label.length !== b.label.length) return a.label.length - b.label.length;
        return a.label.localeCompare(b.label);
      })
      .slice(0, 40);
  }, [flatAreas, query]);

  const handlePick = (choice) => {
    const saved = writeSavedDeliveryZone(choice);
    onSelectZone?.(saved || choice);
    dialogRef.current?.close();
  };

  // Safari fallback where closedby="any" is unsupported
  const handleBackdropClick = (e) => {
    const el = dialogRef.current;
    if (!el || ('closedBy' in HTMLDialogElement.prototype)) return;
    if (e.target !== el) return;
    const rect = el.getBoundingClientRect();
    const inside =
      rect.top <= e.clientY &&
      e.clientY <= rect.top + rect.height &&
      rect.left <= e.clientX &&
      e.clientX <= rect.left + rect.width;
    if (!inside) {
      el.close();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="delivery-area-sheet-title"
      className="smokey-sheet"
      onClose={onClose}
      onClick={handleBackdropClick}
    >
      <div className="smokey-sheet-inner">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#C31C1A', textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block' }}>
              Lagos Dispatch &amp; Pickup
            </span>
            <h2 id="delivery-area-sheet-title" style={{ margin: '2px 0 0', fontSize: '1.22rem', fontWeight: 800, color: '#111' }}>
              Choose Deliver Zone
            </h2>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close delivery zone selector"
            style={{
              background: '#F5F5F4',
              border: 'none',
              borderRadius: '50%',
              width: 36,
              height: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#57534E',
            }}
          >
            <X size={18} />
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            handlePick({
              label: 'Store Pickup (Yaba)',
              zoneName: 'Store Pickup',
              areaName: 'Sabo Yaba',
              price: 0,
              isPickup: true,
            })
          }
          style={{
            width: '100%',
            textAlign: 'left',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '12px 14px',
            borderRadius: 14,
            marginBottom: 12,
            cursor: 'pointer',
            border: selectedZone?.isPickup ? '2px solid #C31C1A' : '1px solid #E7E5E4',
            background: selectedZone?.isPickup ? '#FFEFE9' : '#FAFAF9',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ width: 34, height: 34, borderRadius: '50%', background: '#FFEFE9', color: '#C31C1A', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Store size={17} />
            </span>
            <span>
              <strong style={{ display: 'block', fontSize: '0.9rem', color: '#1C1917' }}>Store Pickup — Sabo Yaba</strong>
              <span style={{ fontSize: '0.77rem', color: '#78716C' }}>13 McNeil Street, Sabo Yaba • Zero delivery fee</span>
            </span>
          </span>
          <span style={{ fontWeight: 800, fontSize: '0.82rem', color: '#16a34a' }}>Free</span>
        </button>

        <div style={{ marginBottom: 12 }}>
          <label htmlFor="delivery-zone-search" style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#57534E', marginBottom: 6 }}>
            Search Lagos area
          </label>
          <div style={{ position: 'relative' }}>
            <Search size={17} color="#A8A29E" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input
              id="delivery-zone-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Abule Egba, Lekki, Ikeja, Yaba..."
              enterKeyHint="search"
              autoComplete="off"
              style={{
                width: '100%',
                padding: '12px 14px 12px 40px',
                borderRadius: 999,
                border: '1px solid #E7E5E4',
                background: '#F5F5F4',
                fontSize: '0.92rem',
                color: '#1C1917',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '44dvh', overflowY: 'auto' }}>
          {loading ? (
            <p style={{ textAlign: 'center', padding: '18px 0', color: '#78716C', fontSize: '0.88rem' }}>
              Loading Lagos delivery areas…
            </p>
          ) : filteredAreas.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '18px 12px', color: '#78716C', fontSize: '0.86rem' }}>
              <Truck size={20} style={{ marginBottom: 6, opacity: 0.5 }} />
              <div>No matching area found. You can still set your custom address at checkout.</div>
            </div>
          ) : (
            filteredAreas.map((item) => {
              const isSelected = !selectedZone?.isPickup && selectedZone?.label?.toLowerCase() === item.label.toLowerCase();
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() =>
                    handlePick({
                      label: item.label,
                      zoneName: item.zoneName,
                      areaName: item.areaName || item.label,
                      areaId: item.areaId ?? null,
                      zoneId: item.zoneId ?? null,
                      price: item.price,
                      isPickup: false,
                    })
                  }
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: isSelected ? '1.5px solid #C31C1A' : '1px solid #F5F5F4',
                    background: isSelected ? '#FFEFE9' : '#FFFFFF',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <MapPin size={16} color={isSelected ? '#C31C1A' : '#78716C'} style={{ flexShrink: 0 }} />
                    <span style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: '0.88rem', color: '#1C1917', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.label}
                      </strong>
                      <span style={{ fontSize: '0.75rem', color: '#78716C' }}>{item.zoneName}</span>
                    </span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <span style={{ fontWeight: 700, fontSize: '0.84rem', color: '#1C1917' }}>{fmt(item.price)}</span>
                    {isSelected && <CheckCircle2 size={16} color="#C31C1A" />}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
}

