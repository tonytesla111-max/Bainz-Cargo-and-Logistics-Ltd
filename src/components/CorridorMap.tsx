import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  ColorScheme,
  ControlPosition,
  InfoWindow,
  Map as GoogleMap,
  MapControl,
  Polyline,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import L from 'leaflet';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { lookupCityCoords, SHIPMENT_STATUS_META } from '../lib/format';

export interface MapShipmentPoint {
  id: string;
  trackingNumber: string;
  originCity: string;
  destCity: string;
  status: string;
  lat?: number | null;
  lng?: number | null;
  vehicleReg?: string | null;
  lastLocation?: string | null;
  locationSource?: 'GPS' | 'MILESTONE' | 'ROUTE' | string | null;
  locationUpdatedAt?: string | null;
}

export interface UserLocationState {
  lat: number;
  lng: number;
  label: string;
  isDeviceGps: boolean;
}

const HUB_LOCATIONS: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Kampala', lat: 0.3136, lng: 32.5811 },
  { name: 'Entebbe', lat: 0.0512, lng: 32.4637 },
  { name: 'Mombasa Port', lat: -4.0435, lng: 39.6682 },
  { name: 'Nairobi', lat: -1.2921, lng: 36.8219 },
  { name: 'Kigali', lat: -1.9441, lng: 30.0619 },
  { name: 'Juba', lat: 4.8594, lng: 31.5713 },
  { name: 'Dar es Salaam', lat: -6.7924, lng: 39.2083 },
];

const FALLBACK_CURRENT_LOCATION: UserLocationState = {
  lat: 0.3136,
  lng: 32.5811,
  label: 'Kampala Hub',
  isDeviceGps: false,
};

const LOCAL_ZOOM = 8;
const CORRIDOR_DEFAULT_ZOOM = 5;

const ENV_GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

let cachedMapsKeyPromise: Promise<string> | null = null;
function fetchRuntimeMapsKey(): Promise<string> {
  if (ENV_GOOGLE_MAPS_API_KEY) return Promise.resolve(ENV_GOOGLE_MAPS_API_KEY);
  if (!cachedMapsKeyPromise) {
    cachedMapsKeyPromise = fetch('/api/public/maps-config')
      .then((r) => (r.ok ? r.json() : { googleMapsApiKey: '' }))
      .then((d: { googleMapsApiKey?: string }) => (d.googleMapsApiKey || '').trim())
      .catch(() => '');
  }
  return cachedMapsKeyPromise;
}

if (typeof window !== 'undefined' && !ENV_GOOGLE_MAPS_API_KEY) {
  void fetchRuntimeMapsKey();
}

function isValidLatLng(lat: unknown, lng: unknown): boolean {
  const nLat = Number(lat);
  const nLng = Number(lng);
  return Number.isFinite(nLat) && Number.isFinite(nLng) && nLat >= -90 && nLat <= 90 && nLng >= -180 && nLng <= 180;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBoundsLiteral(points: Array<{ lat: number; lng: number }>) {
  let north = -90;
  let south = 90;
  let east = -180;
  let west = 180;
  points.forEach((pt) => {
    if (pt.lat > north) north = pt.lat;
    if (pt.lat < south) south = pt.lat;
    if (pt.lng > east) east = pt.lng;
    if (pt.lng < west) west = pt.lng;
  });
  return { north, south, east, west };
}

function getMarkerAccent(status?: string): string {
  if (status === 'DELIVERED') return '#4ADE80';
  if (status === 'EXCEPTION_REPORTED') return '#F87171';
  if (status === 'CUSTOMS_PROCESSING' || status === 'DELAYED') return '#FBBF24';
  return '#FF6B00';
}

function createLeafletOriginIcon(label?: string) {
  const safeLabel = label ? escapeHtml(label) : '';
  return L.divIcon({
    className: 'bcl-pilo-origin',
    html: `<div style="position:relative;display:flex;align-items:center;">
      <span style="width:10px;height:10px;border-radius:9999px;background:#ffffff;box-shadow:0 0 0 4px rgba(255,255,255,0.22),0 0 14px rgba(255,255,255,0.7);display:block;"></span>
      ${
        safeLabel
          ? `<span style="position:absolute;left:16px;top:50%;transform:translateY(-50%);white-space:nowrap;font-family:'Plus Jakarta Sans',sans-serif;font-size:10px;font-weight:600;color:rgba(255,255,255,0.9);text-shadow:0 1px 5px rgba(0,0,0,0.95);letter-spacing:-0.01em;">${safeLabel}</span>`
          : ''
      }
    </div>`,
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

function createLeafletTeardropIcon(label?: string, color = '#FF6B00') {
  const safeLabel = label ? escapeHtml(label) : '';
  return L.divIcon({
    className: 'bcl-pilo-pin',
    html: `<div style="position:relative;width:28px;height:34px;display:flex;align-items:flex-end;justify-content:center;">
      ${
        safeLabel
          ? `<span style="position:absolute;bottom:37px;left:50%;transform:translateX(-50%);white-space:nowrap;font-family:'Plus Jakarta Sans',sans-serif;font-size:10px;font-weight:600;color:${color};text-shadow:0 1px 6px rgba(0,0,0,0.95);letter-spacing:-0.01em;">${safeLabel}</span>`
          : ''
      }
      <svg width="26" height="32" viewBox="0 0 28 34" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 0 12px rgba(255,107,0,0.48));display:block;">
        <path d="M14 1C6.82 1 1 6.82 1 14C1 22.9 11.4 31.3 13.3 32.75C13.72 33.07 14.28 33.07 14.7 32.75C16.6 31.3 27 22.9 27 14C27 6.82 21.18 1 14 1Z" fill="${color}" stroke="#0B1A2E" stroke-width="1.5"/>
        <circle cx="14" cy="13.5" r="4.5" fill="#0B1A2E"/>
      </svg>
    </div>`,
    iconSize: [28, 34],
    iconAnchor: [14, 33],
  });
}

function PiloBeaconPin({ label, color = '#FF6B00' }: { label?: string; color?: string }) {
  return (
    <div className="relative flex flex-col items-center cursor-pointer select-none">
      {label && (
        <span
          className="mb-1 whitespace-nowrap font-display text-[10px] font-semibold tracking-tight drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]"
          style={{ color }}
        >
          {label}
        </span>
      )}
      <svg
        width="26"
        height="32"
        viewBox="0 0 28 34"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="drop-shadow-[0_0_12px_rgba(255,107,0,0.45)]"
        aria-hidden="true"
      >
        <path
          d="M14 1C6.82 1 1 6.82 1 14C1 22.9 11.4 31.3 13.3 32.75C13.72 33.07 14.28 33.07 14.7 32.75C16.6 31.3 27 22.9 27 14C27 6.82 21.18 1 14 1Z"
          fill={color}
          stroke="#0B1A2E"
          strokeWidth="1.5"
        />
        <circle cx="14" cy="13.5" r="4.5" fill="#0B1A2E" />
      </svg>
    </div>
  );
}

function PiloOriginDot({ label }: { label?: string }) {
  return (
    <div className="relative flex items-center select-none">
      <span className="w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,255,255,0.22),0_0_14px_rgba(255,255,255,0.7)] block" />
      {label && (
        <span className="ml-2 whitespace-nowrap font-display text-[10px] font-semibold text-white/90 tracking-tight drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]">
          {label}
        </span>
      )}
    </div>
  );
}

function LeafletCorridorMap({
  points,
  sizeStyle,
  focusOrigin,
  focusDest,
  trail,
  currentLocation,
  onRequestLocate,
}: {
  points: MapShipmentPoint[];
  sizeStyle: CSSProperties;
  focusOrigin?: string;
  focusDest?: string;
  trail?: Array<{ lat: number; lng: number; label: string; time?: string }>;
  currentLocation: UserLocationState;
  onRequestLocate: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const boundsRef = useRef<Array<[number, number]>>([]);
  const hasShipmentRef = useRef(false);

  const fitLeafletView = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!hasShipmentRef.current) {
      map.setView([currentLocation.lat, currentLocation.lng], LOCAL_ZOOM, { animate: true });
      return;
    }
    const b = boundsRef.current;
    if (b.length > 1) {
      map.fitBounds(L.latLngBounds(b), { padding: [56, 56], maxZoom: 6 });
    } else if (b.length === 1) {
      map.setView(b[0], 6);
    } else {
      map.setView([currentLocation.lat, currentLocation.lng], CORRIDOR_DEFAULT_ZOOM);
    }
  }, [currentLocation]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const hasShipment =
      points.length > 0 || Boolean(focusOrigin && focusDest) || Boolean(trail && trail.length > 0);
    hasShipmentRef.current = hasShipment;

    const map = L.map(el, {
      center: [currentLocation.lat, currentLocation.lng],
      zoom: hasShipment ? CORRIDOR_DEFAULT_ZOOM : LOCAL_ZOOM,
      zoomControl: false,
      scrollWheelZoom: false,
      dragging: !L.Browser.mobile,
      tapHold: true,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const bounds: Array<[number, number]> = [];

    HUB_LOCATIONS.forEach((hub) => {
      L.circleMarker([hub.lat, hub.lng], {
        radius: 2.5,
        color: 'rgba(255,255,255,0.28)',
        fillColor: 'rgba(255,255,255,0.22)',
        fillOpacity: 1,
        weight: 1,
      })
        .bindTooltip(hub.name, { direction: 'top', offset: [0, -4] })
        .addTo(map);
    });

    if (!hasShipment) {
      // No active shipment: zoom tightly into current location with clean local Pilo halo + beacon
      const pos: [number, number] = [currentLocation.lat, currentLocation.lng];
      L.circle(pos, {
        radius: 1800,
        color: '#FF6B00',
        weight: 1,
        opacity: 0.32,
        fillColor: '#FF6B00',
        fillOpacity: 0.08,
      }).addTo(map);
      L.marker(pos, {
        icon: createLeafletTeardropIcon(currentLocation.label, '#FF6B00'),
        interactive: false,
      }).addTo(map);
      map.setView(pos, LOCAL_ZOOM);
    }

    if (focusOrigin && focusDest) {
      const oCoords = lookupCityCoords(focusOrigin);
      const dCoords = lookupCityCoords(focusDest);
      if (oCoords && dCoords) {
        L.polyline([oCoords, dCoords], { color: '#FF6B00', weight: 8, opacity: 0.18 }).addTo(map);
        L.polyline([oCoords, dCoords], { color: '#FF6B00', weight: 2.5, opacity: 0.92 }).addTo(map);
        L.marker(oCoords, { icon: createLeafletOriginIcon(focusOrigin), interactive: false }).addTo(map);
        L.marker(dCoords, { icon: createLeafletTeardropIcon(focusDest, '#FF6B00'), interactive: false }).addTo(map);
        bounds.push(oCoords, dCoords);
      }
    }

    if (trail && trail.length > 0) {
      const validTrail = trail.filter((t) => isValidLatLng(t.lat, t.lng));
      const latLngs: Array<[number, number]> = validTrail.map((t) => [Number(t.lat), Number(t.lng)]);
      if (latLngs.length > 1) {
        L.polyline(latLngs, { color: '#FF6B00', weight: 8, opacity: 0.2 }).addTo(map);
        L.polyline(latLngs, { color: '#FF6B00', weight: 3 }).addTo(map);
      }
      validTrail.forEach((t, idx) => {
        const pos: [number, number] = [Number(t.lat), Number(t.lng)];
        if (idx === 0) {
          L.marker(pos, { icon: createLeafletTeardropIcon(t.label, '#FF6B00') })
            .bindPopup(`<strong>${escapeHtml(t.label)}</strong>${t.time ? `<br/><span>${escapeHtml(t.time)}</span>` : ''}`, { maxWidth: 220 })
            .addTo(map);
        } else {
          L.marker(pos, { icon: createLeafletOriginIcon() })
            .bindPopup(`<strong>${escapeHtml(t.label)}</strong>${t.time ? `<br/><span>${escapeHtml(t.time)}</span>` : ''}`, { maxWidth: 220 })
            .addTo(map);
        }
        bounds.push(pos);
      });
    }

    points.forEach((p) => {
      const oCoords = lookupCityCoords(p.originCity);
      const dCoords = lookupCityCoords(p.destCity);
      if (oCoords && dCoords) {
        L.polyline([oCoords, dCoords], { color: '#FF6B00', weight: 6, opacity: 0.15 }).addTo(map);
        L.polyline([oCoords, dCoords], { color: '#E2E8F0', weight: 2, opacity: 0.78 }).addTo(map);
        L.marker(oCoords, { icon: createLeafletOriginIcon(p.originCity), interactive: false }).addTo(map);
        bounds.push(oCoords, dCoords);
      }

      // Do not represent a route endpoint as the current vehicle location.
      const pos: [number, number] | null = p.lat != null && p.lng != null && isValidLatLng(p.lat, p.lng)
        ? [Number(p.lat), Number(p.lng)]
        : null;

      if (pos) {
        const statusLabel = SHIPMENT_STATUS_META[p.status]?.label || p.status;
        const fill = getMarkerAccent(p.status);
        const label = p.destCity || p.trackingNumber;

        L.marker(pos, { icon: createLeafletTeardropIcon(label, fill) })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.4;color:#0B1A2E">
              <strong>${escapeHtml(p.trackingNumber)}</strong><br/>
              ${escapeHtml(p.originCity)} → ${escapeHtml(p.destCity)}<br/>
              Status: <b>${escapeHtml(statusLabel)}</b>
              ${p.vehicleReg ? `<br/>Vehicle: ${escapeHtml(p.vehicleReg)}` : ''}
              ${p.lastLocation ? `<br/>Last recorded location: ${escapeHtml(p.lastLocation)}` : ''}<br/>
              <b>${p.locationSource === 'GPS' ? (p.locationUpdatedAt && Date.now() - new Date(p.locationUpdatedAt).getTime() < 120000 ? 'Live GPS position' : 'Last GPS fix — may be stale') : p.locationSource === 'MILESTONE' ? 'Recorded checkpoint' : 'Route only — no GPS fix yet'}</b>
              ${p.locationUpdatedAt ? `<br/>Updated: ${escapeHtml(new Date(p.locationUpdatedAt).toLocaleString())}` : ''}
            </div>`,
            { maxWidth: 220 }
          )
          .addTo(map);
        bounds.push(pos);
      }
    });

    boundsRef.current = bounds;
    if (hasShipment) {
      if (bounds.length > 1) {
        map.fitBounds(L.latLngBounds(bounds), { padding: [56, 56], maxZoom: 6 });
      } else if (bounds.length === 1) {
        map.setView(bounds[0], 6);
      }
    }

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.invalidateSize())
        : null;
    observer?.observe(el);

    return () => {
      window.clearTimeout(resizeTimer);
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [points, focusOrigin, focusDest, trail, currentLocation]);

  return (
    <div className="bcl-dark-map relative">
      <div
        ref={containerRef}
        style={sizeStyle}
        className="w-full h-[var(--map-mh)] sm:h-[var(--map-h)]"
        aria-label="Freight corridor and live location map"
      />
      <div className="absolute top-3 right-3 z-[395] flex items-center gap-1 rounded-full bg-[#0B1A2E]/80 border border-white/12 p-1 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          className="w-7 h-7 rounded-full text-white/90 hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Zoom in"
        >
          <Plus size={12} />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          className="w-7 h-7 rounded-full text-white/90 hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Zoom out"
        >
          <Minus size={12} />
        </button>
        <button
          type="button"
          onClick={() => {
            onRequestLocate();
            fitLeafletView();
          }}
          className="w-7 h-7 rounded-full text-[#FF6B00] hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Center on current location or route"
          title="Center map"
        >
          <LocateFixed size={12} />
        </button>
      </div>
    </div>
  );
}

function GoogleHubMarker({ hub }: { hub: { name: string; lat: number; lng: number } }) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: hub.lat, lng: hub.lng }}
        title={hub.name}
        onClick={() => setOpen((v) => !v)}
      >
        <div className="w-2 h-2 rounded-full bg-white/30 border border-white/40 cursor-pointer" />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} maxWidth={180} onCloseClick={() => setOpen(false)}>
          <div className="text-xs font-semibold text-[#0B1A2E] px-0.5">{hub.name}</div>
        </InfoWindow>
      )}
    </>
  );
}

function GoogleShipmentMarker({
  point,
  position,
}: {
  point: MapShipmentPoint;
  position: { lat: number; lng: number };
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  const statusLabel = SHIPMENT_STATUS_META[point.status]?.label || point.status;
  const fill = getMarkerAccent(point.status);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={`${point.trackingNumber} · ${point.originCity} → ${point.destCity}`}
        onClick={() => setOpen(true)}
      >
        <PiloBeaconPin label={point.destCity || point.trackingNumber} color={fill} />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} maxWidth={210} onCloseClick={() => setOpen(false)}>
          <div className="text-xs leading-relaxed text-[#0B1A2E]">
            <p className="font-mono font-bold">{point.trackingNumber}</p>
            <p>
              {point.originCity} → {point.destCity}
            </p>
            <p className="font-semibold">Status: {statusLabel}</p>
            {point.vehicleReg && <p>Vehicle: {point.vehicleReg}</p>}
            {point.lastLocation && <p>Last recorded location: {point.lastLocation}</p>}
            <p className="font-semibold">{point.locationSource === 'GPS' ? (point.locationUpdatedAt && Date.now() - new Date(point.locationUpdatedAt).getTime() < 120000 ? 'Live GPS position' : 'Last GPS fix — may be stale') : point.locationSource === 'MILESTONE' ? 'Recorded checkpoint' : 'Route only — no GPS fix yet'}</p>
            {point.locationUpdatedAt && <p>Updated: {new Date(point.locationUpdatedAt).toLocaleString()}</p>}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function GoogleBoundsSync({
  boundsPoints,
  hasShipment,
  currentLocation,
  onRequestLocate,
}: {
  boundsPoints: Array<{ lat: number; lng: number }>;
  hasShipment: boolean;
  currentLocation: UserLocationState;
  onRequestLocate: () => void;
}) {
  const map = useMap();
  const isLoaded = useApiIsLoaded();

  const fitViewport = useCallback(() => {
    if (!map || !isLoaded) return;
    if (!hasShipment) {
      map.setCenter({ lat: currentLocation.lat, lng: currentLocation.lng });
      map.setZoom(LOCAL_ZOOM);
      return;
    }
    if (boundsPoints.length === 0) {
      map.setCenter({ lat: currentLocation.lat, lng: currentLocation.lng });
      map.setZoom(CORRIDOR_DEFAULT_ZOOM);
      return;
    }
    if (boundsPoints.length === 1) {
      map.setCenter(boundsPoints[0]);
      map.setZoom(6);
      return;
    }
    map.fitBounds(getBoundsLiteral(boundsPoints), 56);
  }, [map, isLoaded, boundsPoints, hasShipment, currentLocation]);

  useEffect(() => {
    fitViewport();
  }, [fitViewport]);

  if (!map) return null;

  return (
    <MapControl position={ControlPosition.TOP_RIGHT}>
      <div className="m-3 flex items-center gap-1 rounded-full bg-[#0B1A2E]/80 border border-white/12 p-1 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => map.setZoom(Math.min(19, (map.getZoom() ?? LOCAL_ZOOM) + 1))}
          className="w-7 h-7 rounded-full text-white/90 hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Zoom in"
        >
          <Plus size={12} />
        </button>
        <button
          type="button"
          onClick={() => map.setZoom(Math.max(3, (map.getZoom() ?? LOCAL_ZOOM) - 1))}
          className="w-7 h-7 rounded-full text-white/90 hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Zoom out"
        >
          <Minus size={12} />
        </button>
        <button
          type="button"
          onClick={() => {
            onRequestLocate();
            fitViewport();
          }}
          className="w-7 h-7 rounded-full text-[#FF6B00] hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Center on current location or route"
          title="Center map"
        >
          <LocateFixed size={12} />
        </button>
      </div>
    </MapControl>
  );
}

function GoogleCorridorMapInner({
  points,
  sizeStyle,
  focusOrigin,
  focusDest,
  trail,
  currentLocation,
  onRequestLocate,
  gestureHandling,
  onFallback,
}: {
  points: MapShipmentPoint[];
  sizeStyle: CSSProperties;
  focusOrigin?: string;
  focusDest?: string;
  trail?: Array<{ lat: number; lng: number; label: string; time?: string }>;
  currentLocation: UserLocationState;
  onRequestLocate: () => void;
  gestureHandling: 'cooperative' | 'greedy';
  onFallback: () => void;
}) {
  const status = useApiLoadingStatus();

  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
      onFallback();
    }
  }, [status, onFallback]);

  const {
    focusPath,
    focusOriginPos,
    focusDestPos,
    shipmentPaths,
    originDots,
    resolvedMarkers,
    boundsPoints,
    validTrail,
    hasShipment,
  } = useMemo(() => {
    const bp: Array<{ lat: number; lng: number }> = [];
    let fPath: Array<{ lat: number; lng: number }> | null = null;
    let fOrig: { lat: number; lng: number } | null = null;
    let fDst: { lat: number; lng: number } | null = null;

    if (focusOrigin && focusDest) {
      const o = lookupCityCoords(focusOrigin);
      const d = lookupCityCoords(focusDest);
      if (o && d) {
        fOrig = { lat: o[0], lng: o[1] };
        fDst = { lat: d[0], lng: d[1] };
        fPath = [fOrig, fDst];
        bp.push(...fPath);
      }
    }

    const cleanTrail = (trail || []).filter((t) => isValidLatLng(t.lat, t.lng));
    cleanTrail.forEach((t) => bp.push({ lat: Number(t.lat), lng: Number(t.lng) }));

    const sPaths: Array<{ id: string; path: Array<{ lat: number; lng: number }> }> = [];
    const oDots: Array<{ key: string; label: string; pos: { lat: number; lng: number } }> = [];
    const markers: Array<{ point: MapShipmentPoint; pos: { lat: number; lng: number } }> = [];

    points.forEach((p) => {
      const o = lookupCityCoords(p.originCity);
      const d = lookupCityCoords(p.destCity);
      if (o && d) {
        sPaths.push({
          id: p.id,
          path: [
            { lat: o[0], lng: o[1] },
            { lat: d[0], lng: d[1] },
          ],
        });
        oDots.push({ key: `${p.id}-orig`, label: p.originCity, pos: { lat: o[0], lng: o[1] } });
        bp.push({ lat: o[0], lng: o[1] }, { lat: d[0], lng: d[1] });
      }
      // Vehicle markers are reserved for actual recorded coordinates.
      const pos = p.lat != null && p.lng != null && isValidLatLng(p.lat, p.lng)
        ? { lat: Number(p.lat), lng: Number(p.lng) }
        : null;
      if (pos) {
        markers.push({ point: p, pos });
        bp.push(pos);
      }
    });

    const shipmentActive = points.length > 0 || Boolean(fPath) || cleanTrail.length > 0;

    return {
      focusPath: fPath,
      focusOriginPos: fOrig,
      focusDestPos: fDst,
      shipmentPaths: sPaths,
      originDots: oDots,
      resolvedMarkers: markers,
      boundsPoints: bp,
      validTrail: cleanTrail,
      hasShipment: shipmentActive,
    };
  }, [points, focusOrigin, focusDest, trail]);

  const trailPath = useMemo(
    () => validTrail.map((t) => ({ lat: Number(t.lat), lng: Number(t.lng) })),
    [validTrail]
  );

  return (
    <div style={sizeStyle} className="w-full h-[var(--map-mh)] sm:h-[var(--map-h)]">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        colorScheme={ColorScheme.DARK}
        defaultCenter={{ lat: currentLocation.lat, lng: currentLocation.lng }}
        defaultZoom={hasShipment ? CORRIDOR_DEFAULT_ZOOM : LOCAL_ZOOM}
        gestureHandling={gestureHandling}
        disableDefaultUI={true}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        <GoogleBoundsSync
          boundsPoints={boundsPoints}
          hasShipment={hasShipment}
          currentLocation={currentLocation}
          onRequestLocate={onRequestLocate}
        />

        {HUB_LOCATIONS.map((hub) => (
          <GoogleHubMarker key={hub.name} hub={hub} />
        ))}

        {!hasShipment && (
          <AdvancedMarker
            position={{ lat: currentLocation.lat, lng: currentLocation.lng }}
            title={currentLocation.label}
          >
            <div className="relative flex items-center justify-center">
              <span className="absolute w-10 h-10 rounded-full bg-[#FF6B00]/12 border border-[#FF6B00]/30 pointer-events-none" />
              <PiloBeaconPin label={currentLocation.label} color="#FF6B00" />
            </div>
          </AdvancedMarker>
        )}

        {focusPath && (
          <>
            <Polyline path={focusPath} strokeColor="#FF6B00" strokeWeight={8} strokeOpacity={0.18} />
            <Polyline path={focusPath} strokeColor="#FF6B00" strokeWeight={2.5} strokeOpacity={0.95} />
            {focusOriginPos && (
              <AdvancedMarker position={focusOriginPos} title={focusOrigin}>
                <PiloOriginDot label={focusOrigin} />
              </AdvancedMarker>
            )}
            {focusDestPos && (
              <AdvancedMarker position={focusDestPos} title={focusDest}>
                <PiloBeaconPin label={focusDest} color="#FF6B00" />
              </AdvancedMarker>
            )}
          </>
        )}

        {trailPath.length > 1 && (
          <>
            <Polyline path={trailPath} strokeColor="#FF6B00" strokeWeight={9} strokeOpacity={0.22} />
            <Polyline path={trailPath} strokeColor="#FF6B00" strokeWeight={3} strokeOpacity={1} />
          </>
        )}

        {validTrail.map((t, idx) => (
          <AdvancedMarker key={`${t.label}-${idx}`} position={{ lat: Number(t.lat), lng: Number(t.lng) }} title={t.label}>
            {idx === 0 ? <PiloBeaconPin label={t.label} color="#FF6B00" /> : <PiloOriginDot />}
          </AdvancedMarker>
        ))}

        {shipmentPaths.map((sp) => (
          <Polyline key={`glow-${sp.id}`} path={sp.path} strokeColor="#FF6B00" strokeWeight={6} strokeOpacity={0.16} />
        ))}

        {shipmentPaths.map((sp) => (
          <Polyline key={`route-${sp.id}`} path={sp.path} strokeColor="#E2E8F0" strokeWeight={2} strokeOpacity={0.82} />
        ))}

        {originDots.map((od) => (
          <AdvancedMarker key={od.key} position={od.pos} title={od.label}>
            <PiloOriginDot label={od.label} />
          </AdvancedMarker>
        ))}

        {resolvedMarkers.map(({ point, pos }) => (
          <GoogleShipmentMarker key={point.id} point={point} position={pos} />
        ))}
      </GoogleMap>
    </div>
  );
}

export function CorridorMap({
  points,
  height = 360,
  mobileHeight,
  focusOrigin,
  focusDest,
  trail,
  overlayAction,
  gestureHandling = 'cooperative',
}: {
  points: MapShipmentPoint[];
  height?: number;
  mobileHeight?: number;
  focusOrigin?: string;
  focusDest?: string;
  trail?: Array<{ lat: number; lng: number; label: string; time?: string }>;
  overlayAction?: ReactNode;
  gestureHandling?: 'cooperative' | 'greedy';
}) {
  const [apiKey, setApiKey] = useState(ENV_GOOGLE_MAPS_API_KEY);
  const [keyChecked, setKeyChecked] = useState(Boolean(ENV_GOOGLE_MAPS_API_KEY));
  const [forceFallback, setForceFallback] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<UserLocationState>(FALLBACK_CURRENT_LOCATION);

  const requestDeviceLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (isValidLatLng(pos.coords.latitude, pos.coords.longitude)) {
          setCurrentLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            label: 'Your location',
            isDeviceGps: true,
          });
        }
      },
      () => {
        // Silently retain Kampala Hub fallback if geolocation is declined or unavailable
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 120000 }
    );
  }, []);

  useEffect(() => {
    requestDeviceLocation();
  }, [requestDeviceLocation]);

  useEffect(() => {
    if (!ENV_GOOGLE_MAPS_API_KEY) {
      let active = true;
      void fetchRuntimeMapsKey()
        .then((k) => {
          if (!active) return;
          if (k) setApiKey(k);
        })
        .finally(() => {
          if (active) setKeyChecked(true);
        });
      return () => {
        active = false;
      };
    }
  }, []);

  useEffect(() => {
    const onAuthFail = () => setForceFallback(true);
    window.addEventListener('gmp-quota-exceeded', onAuthFail);
    return () => window.removeEventListener('gmp-quota-exceeded', onAuthFail);
  }, []);

  const sizeStyle = useMemo(
    () =>
      ({
        '--map-mh': `${mobileHeight ?? Math.max(260, Math.min(height, 300))}px`,
        '--map-h': `${height}px`,
      }) as CSSProperties,
    [height, mobileHeight]
  );

  const useGoogleMaps = Boolean(apiKey) && !forceFallback;

  return (
    <div className="relative rounded-[28px] overflow-hidden border border-white/10 bg-[#0B1A2E]">
      {!keyChecked && !forceFallback ? (
        <div
          style={sizeStyle}
          className="w-full h-[var(--map-mh)] sm:h-[var(--map-h)] flex items-center justify-center bg-[#0B1A2E] text-xs text-slate-400"
        >
          Loading map...
        </div>
      ) : useGoogleMaps ? (
        <APIProvider apiKey={apiKey} language="en" region="UG" libraries={['marker']}>
          <GoogleCorridorMapInner
            points={points}
            sizeStyle={sizeStyle}
            focusOrigin={focusOrigin}
            focusDest={focusDest}
            trail={trail}
            currentLocation={currentLocation}
            onRequestLocate={requestDeviceLocation}
            gestureHandling={gestureHandling}
            onFallback={() => setForceFallback(true)}
          />
        </APIProvider>
      ) : (
        <LeafletCorridorMap
          points={points}
          sizeStyle={sizeStyle}
          focusOrigin={focusOrigin}
          focusDest={focusDest}
          trail={trail}
          currentLocation={currentLocation}
          onRequestLocate={requestDeviceLocation}
        />
      )}

      {overlayAction && (
        <div className="absolute bottom-4 right-4 z-[400]">{overlayAction}</div>
      )}
    </div>
  );
}
