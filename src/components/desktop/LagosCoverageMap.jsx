import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Minus, Navigation, Plus } from 'lucide-react';
import './LagosCoverageMap.css';

const LAGOS_OVERVIEW_CENTER = [3.395, 6.515];
const DEFAULT_ZOOM = 11.4;
const MIN_ZOOM = 10.6;
const MAX_ZOOM = 16.5;
const DEFAULT_PITCH = 48;
const DEFAULT_BEARING = -12;
const LAGOS_MAX_BOUNDS = [
  [3.12, 6.38],
  [3.68, 6.68],
];

const LAGOS_SATELLITE_STYLE = {
  version: 8,
  sources: {
    'esri-satellite': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
    },
    'esri-labels': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
    },
  },
  layers: [
    {
      id: 'lagos-bg',
      type: 'background',
      paint: { 'background-color': '#182430' },
    },
    {
      id: 'lagos-satellite-layer',
      type: 'raster',
      source: 'esri-satellite',
      paint: {
        'raster-saturation': 0.08,
        'raster-contrast': 0.06,
      },
    },
    {
      id: 'lagos-labels-layer',
      type: 'raster',
      source: 'esri-labels',
      paint: {
        'raster-opacity': 0.85,
      },
    },
  ],
};

function renderMarkerContent(wrapper, pin, isActive, zoomBucket, onSelect) {
  const showFullPill = isActive || pin.tier !== 'secondary' || zoomBucket >= 12;
  wrapper.className = 'smh-ml-marker';
  wrapper.style.zIndex = isActive ? '30' : pin.isHub ? '20' : '10';
  wrapper.replaceChildren();

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.pinId = pin.id;
  btn.setAttribute('aria-label', `${pin.name} delivery area`);
  btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');

  if (showFullPill) {
    btn.className = `smh-map-pill${isActive ? ' smh-map-pill--active' : ''}${
      pin.isHub ? ' smh-map-pill--hub' : ''
    }`;
    if (isActive) {
      const dot = document.createElement('span');
      dot.className = 'smh-map-pill-dot';
      btn.appendChild(dot);
    } else if (pin.isHub) {
      const hubDot = document.createElement('span');
      hubDot.className = 'smh-map-pill-hub-dot';
      btn.appendChild(hubDot);
    }
    const label = document.createElement('span');
    label.textContent = pin.name;
    btn.appendChild(label);
  } else {
    btn.className = 'smh-map-dot';
  }

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onSelect(pin);
  });

  wrapper.appendChild(btn);
}

export default function LagosCoverageMap({
  pins = [],
  activePinId,
  onSelectPin,
  isExpanded = false,
  onToggleExpand,
  className = '',
}) {
  const containerRef = useRef(null);
  const mapCtrlRef = useRef(null);
  const latestPropsRef = useRef({ pins, activePinId, onSelectPin });
  const is3DRef = useRef(true);
  const zoomBucketRef = useRef(Math.floor(DEFAULT_ZOOM));
  const lastFlownPinRef = useRef(activePinId);

  const [zoomBucket, setZoomBucket] = useState(Math.floor(DEFAULT_ZOOM));
  const [is3D, setIs3D] = useState(true);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);

  latestPropsRef.current = { pins, activePinId, onSelectPin };
  is3DRef.current = is3D;
  zoomBucketRef.current = zoomBucket;

  useEffect(() => {
    let cancelled = false;
    let map = null;
    let resizeObserver = null;
    const markers = new Map();

    const initMap = async () => {
      const el = containerRef.current;
      if (!el || cancelled) return;

      try {
        const [mod, workerMod] = await Promise.all([
          import('maplibre-gl'),
          import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
        ]);
        const maplibregl = mod.default || mod;
        if (typeof maplibregl.setWorkerUrl === 'function' && workerMod?.default) {
          maplibregl.setWorkerUrl(workerMod.default);
        }
        if (cancelled || !containerRef.current) return;

        map = new maplibregl.Map({
          container: el,
          style: LAGOS_SATELLITE_STYLE,
          center: LAGOS_OVERVIEW_CENTER,
          zoom: DEFAULT_ZOOM,
          minZoom: MIN_ZOOM,
          maxZoom: MAX_ZOOM,
          maxBounds: LAGOS_MAX_BOUNDS,
          pitch: DEFAULT_PITCH,
          bearing: DEFAULT_BEARING,
          maxPitch: 65,
          dragRotate: true,
          touchPitch: true,
          attributionControl: { compact: true },
        });

        const handlePinClick = (pin) => {
          latestPropsRef.current.onSelectPin?.(pin.id);
          lastFlownPinRef.current = pin.id;
          map?.flyTo({
            center: [pin.lng, pin.lat],
            zoom: Math.max(map.getZoom(), 12.6),
            pitch: is3DRef.current ? 52 : 0,
            duration: 700,
            essential: true,
          });
        };

        const syncMarkers = () => {
          if (!map) return;
          const { pins: nextPins, activePinId: curActiveId } = latestPropsRef.current;
          const curZoomBucket = zoomBucketRef.current;
          const seenIds = new Set();

          for (const pin of nextPins) {
            seenIds.add(pin.id);
            const isActive = pin.id === curActiveId;
            let entry = markers.get(pin.id);
            if (!entry) {
              const wrapper = document.createElement('div');
              renderMarkerContent(wrapper, pin, isActive, curZoomBucket, handlePinClick);
              const marker = new maplibregl.Marker({ element: wrapper, anchor: 'center' })
                .setLngLat([pin.lng, pin.lat])
                .addTo(map);
              entry = { marker, wrapper };
              markers.set(pin.id, entry);
            } else {
              entry.marker.setLngLat([pin.lng, pin.lat]);
              renderMarkerContent(entry.wrapper, pin, isActive, curZoomBucket, handlePinClick);
            }
          }

          for (const [id, entry] of markers.entries()) {
            if (!seenIds.has(id)) {
              entry.marker.remove();
              markers.delete(id);
            }
          }
        };

        map.on('zoomend', () => {
          const nextBucket = Math.floor(map.getZoom());
          setZoomBucket((prev) => (prev === nextBucket ? prev : nextBucket));
        });

        map.on('error', () => {
          // Non-fatal tile load failures should not blank an initialized canvas
        });

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            map?.resize();
          });
          resizeObserver.observe(el);
        }

        mapCtrlRef.current = {
          sync: syncMarkers,
          resize: () => map?.resize(),
          zoomIn: () => map?.zoomIn({ duration: 280 }),
          zoomOut: () => map?.zoomOut({ duration: 280 }),
          recenter: () => {
            latestPropsRef.current.onSelectPin?.('yaba');
            lastFlownPinRef.current = 'yaba';
            map?.flyTo({
              center: LAGOS_OVERVIEW_CENTER,
              zoom: DEFAULT_ZOOM,
              pitch: is3DRef.current ? DEFAULT_PITCH : 0,
              bearing: is3DRef.current ? DEFAULT_BEARING : 0,
              duration: 750,
              essential: true,
            });
          },
          togglePitch: (next3D) => {
            map?.easeTo({
              pitch: next3D ? DEFAULT_PITCH : 0,
              bearing: next3D ? DEFAULT_BEARING : 0,
              duration: 450,
            });
          },
          flyToPin: (pin) => {
            if (!pin) return;
            map?.flyTo({
              center: [pin.lng, pin.lat],
              zoom: Math.max(map.getZoom(), 12.6),
              pitch: is3DRef.current ? 52 : 0,
              duration: 700,
              essential: true,
            });
          },
        };

        syncMarkers();
        if (!cancelled) {
          setMapError(false);
          setMapReady(true);
        }
      } catch {
        if (!cancelled) {
          setMapError(true);
        }
      }
    };

    initMap();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      for (const entry of markers.values()) {
        entry.marker.remove();
      }
      markers.clear();
      map?.remove();
      mapCtrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    mapCtrlRef.current?.sync?.();
  }, [activePinId, pins, zoomBucket, mapReady]);

  useEffect(() => {
    if (!mapReady || !activePinId || activePinId === lastFlownPinRef.current) return;
    lastFlownPinRef.current = activePinId;
    const pin = pins.find((p) => p.id === activePinId);
    if (pin) {
      mapCtrlRef.current?.flyToPin?.(pin);
    }
  }, [activePinId, pins, mapReady]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      mapCtrlRef.current?.resize?.();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isExpanded]);

  const handleToggle3D = () => {
    const next = !is3D;
    setIs3D(next);
    mapCtrlRef.current?.togglePitch?.(next);
  };

  return (
    <div className={`relative w-full h-full ${className}`}>
      <div
        ref={containerRef}
        className="smh-map-canvas"
        role="region"
        aria-label="Interactive 3D Lagos satellite delivery area map"
      />

      {/* Subtle atmospheric inner vignette over the 3D Lagos satellite frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] shadow-[inset_0_0_48px_rgba(12,18,28,0.28)]"
      />

      {mapError && (
        <div className="absolute inset-0 z-[5] flex items-center justify-center bg-[#182430] text-white/85 px-6 text-center text-[14px]">
          Interactive 3D Lagos map requires WebGL. All Lagos Mainland and Island delivery areas remain active at checkout.
        </div>
      )}

      {/* Top-Right Floating Map Controls */}
      <div className="absolute top-4 right-4 z-[450] flex flex-col items-end pointer-events-auto">
        {typeof onToggleExpand === 'function' && (
          <button
            type="button"
            onClick={onToggleExpand}
            aria-label={isExpanded ? 'Collapse map' : 'Expand map'}
            className="w-10 h-10 rounded-full bg-white text-[#1C1917] border border-[#E7E5E4] shadow-[0_4px_14px_rgba(0,0,0,0.22)] inline-flex items-center justify-center cursor-pointer hover:text-[#C31C1A] hover:border-[#C31C1A]/40 transition-colors"
          >
            {isExpanded ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
          </button>
        )}

        <div className="mt-2.5 w-10 rounded-full bg-white text-[#1C1917] border border-[#E7E5E4] shadow-[0_4px_14px_rgba(0,0,0,0.22)] flex flex-col divide-y divide-[#F0EEEC] overflow-hidden">
          <button
            type="button"
            onClick={() => mapCtrlRef.current?.recenter?.()}
            aria-label="Recenter map"
            title="Recenter on Sabo Yaba Kitchen Hub"
            className="w-10 h-10 bg-transparent border-0 text-[#1C1917] inline-flex items-center justify-center cursor-pointer hover:bg-[#FFF0EE] hover:text-[#C31C1A] transition-colors"
          >
            <Navigation size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleToggle3D}
            aria-label={is3D ? 'Switch to 2D map view' : 'Switch to 3D map view'}
            aria-pressed={is3D}
            title={is3D ? 'Flat 2D view' : 'Tilted 3D Lagos view'}
            className="w-10 h-10 bg-transparent border-0 text-[#1C1917] text-[11px] font-extrabold tracking-tight inline-flex items-center justify-center cursor-pointer hover:bg-[#FFF0EE] hover:text-[#C31C1A] transition-colors"
          >
            {is3D ? '3D' : '2D'}
          </button>
          <button
            type="button"
            onClick={() => mapCtrlRef.current?.zoomIn?.()}
            aria-label="Zoom in"
            className="w-10 h-10 bg-transparent border-0 text-[#1C1917] inline-flex items-center justify-center cursor-pointer hover:bg-[#FFF0EE] hover:text-[#C31C1A] transition-colors"
          >
            <Plus size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => mapCtrlRef.current?.zoomOut?.()}
            aria-label="Zoom out"
            className="w-10 h-10 bg-transparent border-0 text-[#1C1917] inline-flex items-center justify-center cursor-pointer hover:bg-[#FFF0EE] hover:text-[#C31C1A] transition-colors"
          >
            <Minus size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
