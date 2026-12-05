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
  useMapsLibrary,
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
  shipmentMode?: string | null;
  status: string;
  lat?: number | null;
  lng?: number | null;
  vehicleReg?: string | null;
  lastLocation?: string | null;
  locationSource?: 'GPS' | 'MILESTONE' | 'ROUTE' | string | null;
  locationUpdatedAt?: string | null;
  detailUrl?: string | null;
}

export interface MapTrailPoint {
  lat: number;
  lng: number;
  label: string;
  time?: string;
}

export interface UserLocationState {
  lat: number;
  lng: number;
  label: string;
  isDeviceGps: boolean;
}

interface LatLngLiteral {
  lat: number;
  lng: number;
}

interface ResolvedShipmentMarker {
  key: string;
  point: MapShipmentPoint;
  position: LatLngLiteral;
  kind: 'GPS' | 'MILESTONE' | 'ROUTE';
  label: string;
}

interface RoadRouteSummary {
  active: boolean;
  distanceMeters?: number;
  durationMillis?: number;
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

const LOCAL_ZOOM = 9;
const SINGLE_PIN_ZOOM = 9;
const SINGLE_GPS_ZOOM = 11;
const CORRIDOR_DEFAULT_ZOOM = 5;
const FIT_MAX_ZOOM = 12;

// Static module-scope libraries array so <APIProvider> never receives a recreated reference.
const GOOGLE_MAPS_LIBRARIES: ('marker' | 'routes')[] = ['marker', 'routes'];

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
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') {
    return false;
  }
  const nLat = Number(lat);
  const nLng = Number(lng);
  return (
    Number.isFinite(nLat) &&
    Number.isFinite(nLng) &&
    nLat >= -90 &&
    nLat <= 90 &&
    nLng >= -180 &&
    nLng <= 180
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBoundsLiteral(points: LatLngLiteral[]) {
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

function coordsAreClose(a: LatLngLiteral, b: LatLngLiteral, thresholdDeg = 0.015): boolean {
  return Math.abs(a.lat - b.lat) < thresholdDeg && Math.abs(a.lng - b.lng) < thresholdDeg;
}

function getMarkerAccent(status?: string, kind?: 'GPS' | 'MILESTONE' | 'ROUTE'): string {
  if (status === 'DELIVERED') return '#4ADE80';
  if (status === 'EXCEPTION_REPORTED') return '#F87171';
  if (status === 'CUSTOMS_PROCESSING' || status === 'DELAYED') return '#FBBF24';
  if (kind === 'ROUTE') return '#E2E8F0';
  return '#FF6B00';
}

function getSourceDescription(point: MapShipmentPoint): { headline: string; isFreshGps: boolean } {
  if (point.locationSource === 'GPS' && isValidLatLng(point.lat, point.lng)) {
    const isFresh =
      Boolean(point.locationUpdatedAt) &&
      Date.now() - new Date(point.locationUpdatedAt as string).getTime() < 120_000;
    return {
      headline: isFresh ? 'Live GPS position' : 'Last GPS fix — may be stale',
      isFreshGps: isFresh,
    };
  }
  if (point.locationSource === 'MILESTONE' && isValidLatLng(point.lat, point.lng)) {
    return { headline: 'Recorded checkpoint', isFreshGps: false };
  }
  return { headline: 'Route corridor — no live GPS fix yet', isFreshGps: false };
}

function formatDistanceDuration(distanceMeters?: number, durationMillis?: number): string | null {
  if (!distanceMeters && !durationMillis) return null;
  const parts: string[] = [];
  if (distanceMeters && distanceMeters > 0) {
    parts.push(`${Math.round(distanceMeters / 1000).toLocaleString()} km`);
  }
  if (durationMillis && durationMillis > 0) {
    const totalMins = Math.round(durationMillis / 60000);
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    parts.push(hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`);
  }
  return parts.length > 0 ? `${parts.join(' · ')} road` : null;
}

function useCorridorMapModel({
  points,
  focusOrigin,
  focusDest,
  trail,
  currentLocation,
}: {
  points: MapShipmentPoint[];
  focusOrigin?: string;
  focusDest?: string;
  trail?: MapTrailPoint[];
  currentLocation: UserLocationState;
}) {
  return useMemo(() => {
    const isFocusedSingleCorridor = Boolean(focusOrigin && focusDest);

    let focusPath: LatLngLiteral[] | null = null;
    let focusOriginPos: LatLngLiteral | null = null;
    let focusDestPos: LatLngLiteral | null = null;

    if (focusOrigin && focusDest) {
      const o = lookupCityCoords(focusOrigin);
      const d = lookupCityCoords(focusDest);
      if (o && d) {
        focusOriginPos = { lat: o[0], lng: o[1] };
        focusDestPos = { lat: d[0], lng: d[1] };
        focusPath = [focusOriginPos, focusDestPos];
      }
    }

    const cleanTrail = (trail || []).filter((t) => isValidLatLng(t.lat, t.lng));
    const trailPath: LatLngLiteral[] = cleanTrail.map((t) => ({ lat: Number(t.lat), lng: Number(t.lng) }));

    const shipmentPaths: Array<{ id: string; path: LatLngLiteral[]; isDelayed: boolean }> = [];
    const originDotMap: Record<string, { key: string; label: string; pos: LatLngLiteral }> = {};
    const resolvedMarkers: ResolvedShipmentMarker[] = [];
    const coordSlotCounts: Record<string, number> = {};
    const rawBounds: LatLngLiteral[] = [];

    if (focusOriginPos) rawBounds.push(focusOriginPos);
    if (focusDestPos) rawBounds.push(focusDestPos);
    trailPath.forEach((pt) => rawBounds.push(pt));

    const claimCoordPosition = (base: LatLngLiteral): LatLngLiteral => {
      const key = `${base.lat.toFixed(3)},${base.lng.toFixed(3)}`;
      const count = coordSlotCounts[key] || 0;
      coordSlotCounts[key] = count + 1;
      if (count === 0) return base;
      // Offset co-located pins into a tiny deterministic ring so every shipment stays clickable.
      const angle = ((count - 1) * Math.PI * 2) / 6;
      const radius = 0.012 * (1 + Math.floor((count - 1) / 6));
      return {
        lat: Number((base.lat + Math.sin(angle) * radius).toFixed(5)),
        lng: Number((base.lng + Math.cos(angle) * radius).toFixed(5)),
      };
    };

    points.forEach((p, idx) => {
      const o = lookupCityCoords(p.originCity);
      const d = lookupCityCoords(p.destCity);
      const oPos = o ? { lat: o[0], lng: o[1] } : null;
      const dPos = d ? { lat: d[0], lng: d[1] } : null;

      if (!isFocusedSingleCorridor && oPos && dPos) {
        shipmentPaths.push({
          id: p.id || `shp-${idx}`,
          path: [oPos, dPos],
          isDelayed: p.status === 'DELAYED' || p.status === 'EXCEPTION_REPORTED',
        });
        const origKey = `${oPos.lat.toFixed(3)},${oPos.lng.toFixed(3)}`;
        if (!originDotMap[origKey]) {
          originDotMap[origKey] = {
            key: `orig-${origKey}`,
            label: p.originCity,
            pos: oPos,
          };
        }
        rawBounds.push(oPos, dPos);
      }

      const hasExplicitCoord = p.lat != null && p.lng != null && isValidLatLng(p.lat, p.lng);
      if (hasExplicitCoord) {
        const rawPos = { lat: Number(p.lat), lng: Number(p.lng) };
        const pos = isFocusedSingleCorridor ? rawPos : claimCoordPosition(rawPos);
        const kind: 'GPS' | 'MILESTONE' = p.locationSource === 'GPS' ? 'GPS' : 'MILESTONE';
        resolvedMarkers.push({
          key: `shp-pin-${p.id || idx}`,
          point: p,
          position: pos,
          kind,
          label: isFocusedSingleCorridor
            ? p.locationSource === 'GPS'
              ? p.vehicleReg || p.trackingNumber
              : p.lastLocation || p.trackingNumber
            : p.trackingNumber,
        });
        rawBounds.push(pos);
      } else if (!isFocusedSingleCorridor) {
        // Multi-shipment route-only fallback: pin at destination (or origin) so every active corridor is inspectable.
        const baseFallback = dPos || oPos;
        if (baseFallback) {
          const pos = claimCoordPosition(baseFallback);
          resolvedMarkers.push({
            key: `shp-route-${p.id || idx}`,
            point: p,
            position: pos,
            kind: 'ROUTE',
            label: p.destCity || p.trackingNumber,
          });
          rawBounds.push(pos);
        }
      }
    });

    // Deduplicate bounds coordinates so same-city routes do not trigger zero-span zoom 22.
    const uniqueBoundMap: Record<string, LatLngLiteral> = {};
    rawBounds.forEach((pt) => {
      const k = `${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`;
      if (!uniqueBoundMap[k]) uniqueBoundMap[k] = pt;
    });
    const boundsPoints = Object.values(uniqueBoundMap);

    // Filter out origin dots that coincide with a shipment marker so city labels do not overlap.
    const originDots = Object.values(originDotMap).filter(
      (od) => !resolvedMarkers.some((m) => coordsAreClose(od.pos, m.position, 0.01))
    );

    const hasShipment =
      points.length > 0 || Boolean(focusPath) || cleanTrail.length > 0;

    const singleGpsFix =
      boundsPoints.length === 1 && resolvedMarkers.some((m) => m.kind === 'GPS');

    // Primitive signature controlling when camera auto-fits:
    // deliberately ignores unchanged 15s polls and ignores currentLocation updates when cargo is plotted.
    const viewportSignature = hasShipment
      ? [
          isFocusedSingleCorridor ? `F:${focusOrigin}->${focusDest}` : 'M',
          boundsPoints.map((b) => `${b.lat.toFixed(3)},${b.lng.toFixed(3)}`).join('|'),
        ].join('::')
      : `EMPTY:${currentLocation.lat.toFixed(4)},${currentLocation.lng.toFixed(4)}`;

    return {
      isFocusedSingleCorridor,
      focusPath,
      focusOriginPos,
      focusDestPos,
      shipmentPaths,
      originDots,
      resolvedMarkers,
      boundsPoints,
      validTrail: cleanTrail,
      trailPath,
      hasShipment,
      singleGpsFix,
      viewportSignature,
      focusedPrimaryPoint: isFocusedSingleCorridor ? points[0] || null : null,
      hasLiveOrMilestoneMarker: resolvedMarkers.length > 0,
    };
  }, [points, focusOrigin, focusDest, trail, currentLocation.lat, currentLocation.lng]);
}

function createLeafletOriginIcon(label?: string) {
  const safeLabel = label ? escapeHtml(label) : '';
  return L.divIcon({
    className: 'bcl-pilo-origin',
    html: `<div style="position:relative;display:flex;align-items:center;">
      <span style="width:10px;height:10px;border-radius:9999px;background:#ffffff;box-shadow:0 0 0 4px rgba(255,255,255,0.22),0 0 14px rgba(255,255,255,0.7);display:block;"></span>
      ${
        safeLabel
          ? `<span style="position:absolute;left:16px;top:50%;transform:translateY(-50%);white-space:nowrap;font-family:'Plus Jakarta Sans',sans-serif;font-size:10px;font-weight:600;color:rgba(255,255,255,0.92);text-shadow:0 1px 5px rgba(0,0,0,0.95);letter-spacing:-0.01em;">${safeLabel}</span>`
          : ''
      }
    </div>`,
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

function createLeafletDestTargetIcon(label?: string) {
  const safeLabel = label ? escapeHtml(label) : '';
  return L.divIcon({
    className: 'bcl-pilo-dest-target',
    html: `<div style="position:relative;display:flex;align-items:center;">
      <span style="width:14px;height:14px;border-radius:9999px;background:#0B1A2E;border:2.5px solid #FF6B00;box-shadow:0 0 0 4px rgba(255,107,0,0.2),0 0 12px rgba(255,107,0,0.45);display:block;"></span>
      ${
        safeLabel
          ? `<span style="position:absolute;left:18px;top:50%;transform:translateY(-50%);white-space:nowrap;font-family:'Plus Jakarta Sans',sans-serif;font-size:10px;font-weight:600;color:#FFD3B3;text-shadow:0 1px 5px rgba(0,0,0,0.95);letter-spacing:-0.01em;">${safeLabel}</span>`
          : ''
      }
    </div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

function createLeafletTeardropIcon(label?: string, color = '#FF6B00', pulse = false, muted = false) {
  const safeLabel = label ? escapeHtml(label) : '';
  return L.divIcon({
    className: 'bcl-pilo-pin',
    html: `<div style="position:relative;width:28px;height:34px;display:flex;align-items:flex-end;justify-content:center;">
      ${
        pulse
          ? `<span style="position:absolute;bottom:-4px;left:50%;transform:translateX(-50%);width:22px;height:22px;border-radius:9999px;border:2px solid ${color};opacity:0.45;box-shadow:0 0 14px ${color};"></span>`
          : ''
      }
      ${
        safeLabel
          ? `<span style="position:absolute;bottom:37px;left:50%;transform:translateX(-50%);white-space:nowrap;font-family:'Plus Jakarta Sans',sans-serif;font-size:10px;font-weight:600;color:${muted ? '#CBD5E1' : color};text-shadow:0 1px 6px rgba(0,0,0,0.95);letter-spacing:-0.01em;">${safeLabel}</span>`
          : ''
      }
      <svg width="26" height="32" viewBox="0 0 28 34" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 0 10px ${muted ? 'rgba(15,23,42,0.75)' : 'rgba(255,107,0,0.48)'});display:block;">
        <path d="M14 1C6.82 1 1 6.82 1 14C1 22.9 11.4 31.3 13.3 32.75C13.72 33.07 14.28 33.07 14.7 32.75C16.6 31.3 27 22.9 27 14C27 6.82 21.18 1 14 1Z" fill="${color}" stroke="#0B1A2E" stroke-width="1.5"/>
        <circle cx="14" cy="13.5" r="4.5" fill="#0B1A2E"/>
      </svg>
    </div>`,
    iconSize: [28, 34],
    iconAnchor: [14, 33],
  });
}

function PiloBeaconPin({
  label,
  color = '#FF6B00',
  pulse = false,
  muted = false,
}: {
  label?: string;
  color?: string;
  pulse?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="relative flex flex-col items-center cursor-pointer select-none">
      {label && (
        <span
          className="mb-1 whitespace-nowrap font-display text-[10px] font-semibold tracking-tight drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]"
          style={{ color: muted ? '#CBD5E1' : color }}
        >
          {label}
        </span>
      )}
      <div className="relative flex items-center justify-center">
        {pulse && (
          <span
            className="absolute -bottom-1.5 w-6 h-6 rounded-full animate-ping opacity-45 pointer-events-none"
            style={{ backgroundColor: color }}
          />
        )}
        <svg
          width="26"
          height="32"
          viewBox="0 0 28 34"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={muted ? 'drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]' : 'drop-shadow-[0_0_12px_rgba(255,107,0,0.45)]'}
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
    </div>
  );
}

function PiloOriginDot({ label }: { label?: string }) {
  return (
    <div className="relative flex items-center select-none pointer-events-none">
      <span className="w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,255,255,0.22),0_0_14px_rgba(255,255,255,0.7)] block" />
      {label && (
        <span className="ml-2 whitespace-nowrap font-display text-[10px] font-semibold text-white/90 tracking-tight drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]">
          {label}
        </span>
      )}
    </div>
  );
}

function PiloDestTargetDot({ label }: { label?: string }) {
  return (
    <div className="relative flex items-center select-none">
      <span className="w-3.5 h-3.5 rounded-full bg-[#0B1A2E] border-2 border-[#FF6B00] shadow-[0_0_0_4px_rgba(255,107,0,0.22),0_0_12px_rgba(255,107,0,0.45)] block" />
      {label && (
        <span className="ml-2 whitespace-nowrap font-display text-[10px] font-semibold text-[#FFD3B3] tracking-tight drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]">
          {label}
        </span>
      )}
    </div>
  );
}

function buildPopupHtml(point: MapShipmentPoint, includeAction: boolean): string {
  const statusLabel = SHIPMENT_STATUS_META[point.status]?.label || point.status;
  const source = getSourceDescription(point);
  return `<div style="font-size:12px;line-height:1.45;color:#0B1A2E;min-width:170px">
    <strong style="font-family:monospace">${escapeHtml(point.trackingNumber)}</strong><br/>
    <span>${escapeHtml(point.originCity)} → ${escapeHtml(point.destCity)}</span><br/>
    Status: <b>${escapeHtml(statusLabel)}</b>
    ${point.vehicleReg ? `<br/>Vehicle: ${escapeHtml(point.vehicleReg)}` : ''}
    ${point.lastLocation ? `<br/>Location: ${escapeHtml(point.lastLocation)}` : ''}<br/>
    <b>${escapeHtml(source.headline)}</b>
    ${point.locationUpdatedAt ? `<br/>Updated: ${escapeHtml(new Date(point.locationUpdatedAt).toLocaleString())}` : ''}
    ${
      includeAction
        ? `<div style="margin-top:6px"><button type="button" data-bcl-open-shipment="1" style="background:#0B1A2E;color:#fff;border:none;border-radius:9999px;padding:4px 10px;font-size:11px;font-weight:600;cursor:pointer">View shipment →</button></div>`
        : ''
    }
  </div>`;
}

function LeafletCorridorMap({
  points,
  sizeStyle,
  focusOrigin,
  focusDest,
  trail,
  currentLocation,
  onRequestLocate,
  gestureHandling,
  onSelectPoint,
}: {
  points: MapShipmentPoint[];
  sizeStyle: CSSProperties;
  focusOrigin?: string;
  focusDest?: string;
  trail?: MapTrailPoint[];
  currentLocation: UserLocationState;
  onRequestLocate: () => void;
  gestureHandling: 'cooperative' | 'greedy';
  onSelectPoint?: (point: MapShipmentPoint) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectPointRef = useRef(onSelectPoint);
  onSelectPointRef.current = onSelectPoint;

  const model = useCorridorMapModel({ points, focusOrigin, focusDest, trail, currentLocation });
  const latestViewportRef = useRef({
    hasShipment: model.hasShipment,
    boundsPoints: model.boundsPoints,
    currentLocation,
    singleGpsFix: model.singleGpsFix,
  });
  latestViewportRef.current = {
    hasShipment: model.hasShipment,
    boundsPoints: model.boundsPoints,
    currentLocation,
    singleGpsFix: model.singleGpsFix,
  };

  const fitLeafletView = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const { hasShipment, boundsPoints, currentLocation: loc, singleGpsFix } = latestViewportRef.current;
    if (!hasShipment) {
      map.setView([loc.lat, loc.lng], LOCAL_ZOOM, { animate: true });
      return;
    }
    if (boundsPoints.length > 1) {
      map.fitBounds(
        L.latLngBounds(boundsPoints.map((b) => [b.lat, b.lng] as [number, number])),
        { padding: [48, 48], maxZoom: FIT_MAX_ZOOM }
      );
    } else if (boundsPoints.length === 1) {
      map.setView([boundsPoints[0].lat, boundsPoints[0].lng], singleGpsFix ? SINGLE_GPS_ZOOM : SINGLE_PIN_ZOOM, {
        animate: true,
      });
    } else {
      map.setView([loc.lat, loc.lng], CORRIDOR_DEFAULT_ZOOM, { animate: true });
    }
  }, []);

  // Initialize Leaflet instance ONCE per mount so 15s polls never destroy tiles or popups.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [currentLocation.lat, currentLocation.lng],
      zoom: model.hasShipment ? CORRIDOR_DEFAULT_ZOOM : LOCAL_ZOOM,
      zoomControl: false,
      scrollWheelZoom: false,
      touchZoom: true,
      dragging: gestureHandling === 'greedy' || !L.Browser.mobile,
      tapHold: true,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    layerGroupRef.current = group;

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.invalidateSize())
        : null;
    observer?.observe(el);

    return () => {
      window.clearTimeout(resizeTimer);
      observer?.disconnect();
      group.clearLayers();
      map.remove();
      layerGroupRef.current = null;
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync gesture handling dynamically without recreating the map.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (gestureHandling === 'greedy' || !L.Browser.mobile) {
      map.dragging.enable();
    } else {
      map.dragging.disable();
    }
  }, [gestureHandling]);

  // Synchronize markers & polylines inside the persistent layer group.
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    HUB_LOCATIONS.forEach((hub) => {
      L.circleMarker([hub.lat, hub.lng], {
        radius: 2.5,
        color: 'rgba(255,255,255,0.28)',
        fillColor: 'rgba(255,255,255,0.22)',
        fillOpacity: 1,
        weight: 1,
      })
        .bindTooltip(hub.name, { direction: 'top', offset: [0, -4] })
        .addTo(group);
    });

    if (!model.hasShipment) {
      const pos: [number, number] = [currentLocation.lat, currentLocation.lng];
      L.circle(pos, {
        radius: 1800,
        color: '#FF6B00',
        weight: 1,
        opacity: 0.35,
        fillColor: '#FF6B00',
        fillOpacity: 0.1,
      }).addTo(group);
      L.marker(pos, {
        icon: createLeafletTeardropIcon(currentLocation.label, '#FF6B00', currentLocation.isDeviceGps),
        interactive: false,
      }).addTo(group);
    }

    if (model.focusPath && model.focusOriginPos && model.focusDestPos) {
      const pathLatLng = model.focusPath.map((pt) => [pt.lat, pt.lng] as [number, number]);
      L.polyline(pathLatLng, { color: '#FF6B00', weight: 8, opacity: 0.18 }).addTo(group);
      L.polyline(pathLatLng, {
        color: '#FF6B00',
        weight: 2.5,
        opacity: 0.92,
        dashArray: model.focusedPrimaryPoint?.shipmentMode === 'AIR' ? '6 6' : undefined,
      }).addTo(group);
      L.marker([model.focusOriginPos.lat, model.focusOriginPos.lng], {
        icon: createLeafletOriginIcon(focusOrigin),
        interactive: false,
      }).addTo(group);

      if (model.hasLiveOrMilestoneMarker && model.focusedPrimaryPoint) {
        // Live GPS or checkpoint already renders a pin, so show destination as a crisp target dot.
        L.marker([model.focusDestPos.lat, model.focusDestPos.lng], {
          icon: createLeafletDestTargetIcon(focusDest),
          interactive: false,
        }).addTo(group);
      } else {
        const destMarker = L.marker([model.focusDestPos.lat, model.focusDestPos.lng], {
          icon: createLeafletTeardropIcon(focusDest, '#FF6B00'),
        }).addTo(group);
        if (model.focusedPrimaryPoint) {
          const shp = model.focusedPrimaryPoint;
          destMarker.bindPopup(buildPopupHtml(shp, Boolean(onSelectPointRef.current)), { maxWidth: 230 });
          destMarker.on('popupopen', () => {
            const btn = destMarker.getPopup()?.getElement()?.querySelector('[data-bcl-open-shipment]');
            if (btn) {
              btn.addEventListener('click', () => onSelectPointRef.current?.(shp), { once: true });
            }
          });
        }
      }
    }

    if (model.trailPath.length > 1) {
      const latLngs = model.trailPath.map((t) => [t.lat, t.lng] as [number, number]);
      L.polyline(latLngs, { color: '#38BDF8', weight: 7, opacity: 0.2 }).addTo(group);
      L.polyline(latLngs, { color: '#38BDF8', weight: 2.5, opacity: 0.95 }).addTo(group);
    }

    model.validTrail.forEach((t, idx) => {
      const pos: [number, number] = [Number(t.lat), Number(t.lng)];
      L.marker(pos, {
        icon: idx === model.validTrail.length - 1 ? createLeafletOriginIcon(t.label) : createLeafletOriginIcon(),
      })
        .bindPopup(
          `<strong>${escapeHtml(t.label)}</strong>${t.time ? `<br/><span>${escapeHtml(t.time)}</span>` : ''}`,
          { maxWidth: 220 }
        )
        .addTo(group);
    });

    model.shipmentPaths.forEach((sp) => {
      const latLngs = sp.path.map((pt) => [pt.lat, pt.lng] as [number, number]);
      L.polyline(latLngs, {
        color: sp.isDelayed ? '#FBBF24' : '#FF6B00',
        weight: 6,
        opacity: 0.14,
      }).addTo(group);
      L.polyline(latLngs, {
        color: sp.isDelayed ? '#FDE68A' : '#E2E8F0',
        weight: 1.75,
        opacity: 0.72,
      }).addTo(group);
    });

    model.originDots.forEach((od) => {
      L.marker([od.pos.lat, od.pos.lng], {
        icon: createLeafletOriginIcon(od.label),
        interactive: false,
      }).addTo(group);
    });

    model.resolvedMarkers.forEach(({ point, position, kind, label }) => {
      const fill = getMarkerAccent(point.status, kind);
      const marker = L.marker([position.lat, position.lng], {
        icon: createLeafletTeardropIcon(label, fill, kind === 'GPS', kind === 'ROUTE'),
      })
        .bindPopup(buildPopupHtml(point, Boolean(onSelectPointRef.current)), { maxWidth: 230 })
        .addTo(group);

      marker.on('popupopen', () => {
        const btn = marker.getPopup()?.getElement()?.querySelector('[data-bcl-open-shipment]');
        if (btn) {
          btn.addEventListener('click', () => onSelectPointRef.current?.(point), { once: true });
        }
      });
    });
  }, [model, currentLocation, focusOrigin, focusDest]);

  // Refit bounds ONLY when viewportSignature meaningfully changes.
  useEffect(() => {
    fitLeafletView();
  }, [model.viewportSignature, fitLeafletView]);

  return (
    <div className="bcl-dark-map relative">
      <div
        ref={containerRef}
        style={sizeStyle}
        className="w-full h-[var(--map-mh)] sm:h-[var(--map-h)]"
        aria-label="Freight corridor and live location map"
      />
      <div className="absolute top-3 right-3 z-[395] flex items-center gap-1 rounded-full bg-[#0B1A2E]/85 border border-white/15 p-1 backdrop-blur-sm">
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

function GoogleRouteCorridor({
  origin,
  destination,
  enabled,
  onRoadStatus,
}: {
  origin: LatLngLiteral;
  destination: LatLngLiteral;
  enabled: boolean;
  onRoadStatus: (summary: RoadRouteSummary) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);
  const onRoadStatusRef = useRef(onRoadStatus);
  onRoadStatusRef.current = onRoadStatus;

  const originLat = origin.lat;
  const originLng = origin.lng;
  const destLat = destination.lat;
  const destLng = destination.lng;

  useEffect(() => {
    const tooClose = Math.abs(originLat - destLat) < 0.01 && Math.abs(originLng - destLng) < 0.01;
    if (!enabled || !routesLib || !map || tooClose) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      onRoadStatusRef.current({ active: false });
      return;
    }

    const requestKey = `${originLat.toFixed(4)},${originLng.toFixed(4)}->${destLat.toFixed(4)},${destLng.toFixed(4)}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode: 'DRIVING' as google.maps.TravelMode,
        fields: ['path', 'distanceMeters', 'durationMillis'],
      };
      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) {
          onRoadStatusRef.current({ active: false });
          return;
        }
        const route = routes[0];
        const glowLines = route.createPolylines();
        const coreLines = route.createPolylines();
        glowLines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#FF6B00',
            strokeOpacity: 0.2,
            strokeWeight: 9,
            zIndex: 4,
          });
          polyline.setMap(map);
        });
        coreLines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#FF6B00',
            strokeOpacity: 0.95,
            strokeWeight: 3,
            zIndex: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = [...glowLines, ...coreLines];
        onRoadStatusRef.current({
          active: true,
          distanceMeters: route.distanceMeters ?? undefined,
          durationMillis: route.durationMillis ?? undefined,
        });
      })
      .catch(() => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        // Latch on failure so failed/quota-blocked routes fall back cleanly without retrying.
        lastFetchedKeyRef.current = requestKey;
        onRoadStatusRef.current({ active: false });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng, enabled]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function ShipmentInfoBody({
  point,
  onSelectPoint,
}: {
  point: MapShipmentPoint;
  onSelectPoint?: (point: MapShipmentPoint) => void;
}) {
  const statusLabel = SHIPMENT_STATUS_META[point.status]?.label || point.status;
  const source = getSourceDescription(point);
  return (
    <div className="text-xs leading-relaxed text-[#0B1A2E] min-w-[175px]">
      <p className="font-mono font-bold">{point.trackingNumber}</p>
      <p>
        {point.originCity} → {point.destCity}
      </p>
      <p className="font-semibold">Status: {statusLabel}</p>
      {point.vehicleReg && <p>Vehicle: {point.vehicleReg}</p>}
      {point.lastLocation && <p>Location: {point.lastLocation}</p>}
      <p className="font-semibold">{source.headline}</p>
      {point.locationUpdatedAt && <p>Updated: {new Date(point.locationUpdatedAt).toLocaleString()}</p>}
      {onSelectPoint && (
        <button
          type="button"
          onClick={() => onSelectPoint(point)}
          className="mt-2 inline-flex items-center rounded-full bg-[#0B1A2E] hover:bg-[#FF6B00] text-white hover:text-[#0B1A2E] px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer"
        >
          View shipment →
        </button>
      )}
    </div>
  );
}

function GoogleHubMarker({
  hub,
  isOpen,
  onToggle,
  onClose,
}: {
  hub: { name: string; lat: number; lng: number };
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: hub.lat, lng: hub.lng }}
        title={hub.name}
        onClick={onToggle}
      >
        <div className="w-2 h-2 rounded-full bg-white/35 border border-white/50 cursor-pointer" />
      </AdvancedMarker>
      {isOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={180} onCloseClick={onClose}>
          <div className="text-xs font-semibold text-[#0B1A2E] px-0.5">{hub.name}</div>
        </InfoWindow>
      )}
    </>
  );
}

function GoogleShipmentMarker({
  item,
  isOpen,
  onOpen,
  onClose,
  onSelectPoint,
}: {
  item: ResolvedShipmentMarker;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSelectPoint?: (point: MapShipmentPoint) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const fill = getMarkerAccent(item.point.status, item.kind);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={item.position}
        title={`${item.point.trackingNumber} · ${item.point.originCity} → ${item.point.destCity}`}
        zIndex={item.kind === 'GPS' ? 40 : item.kind === 'MILESTONE' ? 30 : 20}
        onClick={onOpen}
      >
        <PiloBeaconPin
          label={item.label}
          color={fill}
          pulse={item.kind === 'GPS'}
          muted={item.kind === 'ROUTE'}
        />
      </AdvancedMarker>
      {isOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={235} onCloseClick={onClose}>
          <ShipmentInfoBody point={item.point} onSelectPoint={onSelectPoint} />
        </InfoWindow>
      )}
    </>
  );
}

function GoogleFocusedDestMarker({
  position,
  label,
  point,
  isOpen,
  onOpen,
  onClose,
  onSelectPoint,
}: {
  position: LatLngLiteral;
  label: string;
  point: MapShipmentPoint | null;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSelectPoint?: (point: MapShipmentPoint) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker ref={markerRef} position={position} title={label} zIndex={25} onClick={onOpen}>
        <PiloBeaconPin label={label} color="#FF6B00" />
      </AdvancedMarker>
      {isOpen && marker && point && (
        <InfoWindow anchor={marker} maxWidth={235} onCloseClick={onClose}>
          <ShipmentInfoBody point={point} onSelectPoint={onSelectPoint} />
        </InfoWindow>
      )}
    </>
  );
}

function GoogleBoundsSync({
  boundsPoints,
  hasShipment,
  singleGpsFix,
  viewportSignature,
  currentLocation,
  onRequestLocate,
}: {
  boundsPoints: LatLngLiteral[];
  hasShipment: boolean;
  singleGpsFix: boolean;
  viewportSignature: string;
  currentLocation: UserLocationState;
  onRequestLocate: () => void;
}) {
  const map = useMap();
  const isLoaded = useApiIsLoaded();

  const latestRef = useRef({ boundsPoints, hasShipment, singleGpsFix, currentLocation });
  latestRef.current = { boundsPoints, hasShipment, singleGpsFix, currentLocation };

  const fitViewport = useCallback(() => {
    if (!map || !isLoaded) return;
    const {
      boundsPoints: pts,
      hasShipment: activeShipment,
      singleGpsFix: isGps,
      currentLocation: loc,
    } = latestRef.current;

    if (!activeShipment) {
      map.setCenter({ lat: loc.lat, lng: loc.lng });
      map.setZoom(LOCAL_ZOOM);
      return;
    }
    if (pts.length === 0) {
      map.setCenter({ lat: loc.lat, lng: loc.lng });
      map.setZoom(CORRIDOR_DEFAULT_ZOOM);
      return;
    }
    if (pts.length === 1) {
      map.setCenter(pts[0]);
      map.setZoom(isGps ? SINGLE_GPS_ZOOM : SINGLE_PIN_ZOOM);
      return;
    }
    map.fitBounds(getBoundsLiteral(pts), 56);
    google.maps.event.addListenerOnce(map, 'bounds_changed', () => {
      const z = map.getZoom();
      if (z != null && z > FIT_MAX_ZOOM) {
        map.setZoom(FIT_MAX_ZOOM);
      }
    });
  }, [map, isLoaded]);

  // Auto-fit ONLY when viewportSignature actually changes (not on 15s unchanged polls).
  useEffect(() => {
    fitViewport();
  }, [fitViewport, viewportSignature]);

  if (!map) return null;

  return (
    <MapControl position={ControlPosition.TOP_RIGHT}>
      <div className="m-3 flex items-center gap-1 rounded-full bg-[#0B1A2E]/85 border border-white/15 p-1 backdrop-blur-sm">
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
  showRoadRoute,
  onSelectPoint,
  onFallback,
}: {
  points: MapShipmentPoint[];
  sizeStyle: CSSProperties;
  focusOrigin?: string;
  focusDest?: string;
  trail?: MapTrailPoint[];
  currentLocation: UserLocationState;
  onRequestLocate: () => void;
  gestureHandling: 'cooperative' | 'greedy';
  showRoadRoute: boolean;
  onSelectPoint?: (point: MapShipmentPoint) => void;
  onFallback: () => void;
}) {
  const status = useApiLoadingStatus();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [roadSummary, setRoadSummary] = useState<RoadRouteSummary>({ active: false });

  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
      onFallback();
    }
  }, [status, onFallback]);

  const model = useCorridorMapModel({ points, focusOrigin, focusDest, trail, currentLocation });
  const roadMetricsLabel = roadSummary.active
    ? formatDistanceDuration(roadSummary.distanceMeters, roadSummary.durationMillis)
    : null;

  return (
    <div style={sizeStyle} className="relative w-full h-[var(--map-mh)] sm:h-[var(--map-h)]">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        colorScheme={ColorScheme.DARK}
        defaultCenter={{ lat: currentLocation.lat, lng: currentLocation.lng }}
        defaultZoom={model.hasShipment ? CORRIDOR_DEFAULT_ZOOM : LOCAL_ZOOM}
        gestureHandling={gestureHandling}
        disableDefaultUI={true}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onClick={() => setOpenKey(null)}
        style={{ width: '100%', height: '100%' }}
      >
        <GoogleBoundsSync
          boundsPoints={model.boundsPoints}
          hasShipment={model.hasShipment}
          singleGpsFix={model.singleGpsFix}
          viewportSignature={model.viewportSignature}
          currentLocation={currentLocation}
          onRequestLocate={onRequestLocate}
        />

        {HUB_LOCATIONS.map((hub) => {
          const hubKey = `hub-${hub.name}`;
          return (
            <GoogleHubMarker
              key={hub.name}
              hub={hub}
              isOpen={openKey === hubKey}
              onToggle={() => setOpenKey((prev) => (prev === hubKey ? null : hubKey))}
              onClose={() => setOpenKey(null)}
            />
          );
        })}

        {!model.hasShipment && (
          <AdvancedMarker
            position={{ lat: currentLocation.lat, lng: currentLocation.lng }}
            title={currentLocation.label}
          >
            <div className="relative flex items-center justify-center">
              <span className="w-10 h-10 rounded-full bg-[#FF6B00]/15 border border-[#FF6B00]/35 absolute pointer-events-none" />
              <PiloBeaconPin
                label={currentLocation.label}
                color="#FF6B00"
                pulse={currentLocation.isDeviceGps}
              />
            </div>
          </AdvancedMarker>
        )}

        {model.focusOriginPos && model.focusDestPos && (
          <GoogleRouteCorridor
            origin={model.focusOriginPos}
            destination={model.focusDestPos}
            enabled={showRoadRoute}
            onRoadStatus={setRoadSummary}
          />
        )}

        {model.focusPath && (
          <>
            {!roadSummary.active && (
              <>
                <Polyline path={model.focusPath} strokeColor="#FF6B00" strokeWeight={8} strokeOpacity={0.18} />
                <Polyline path={model.focusPath} strokeColor="#FF6B00" strokeWeight={2.5} strokeOpacity={0.95} />
              </>
            )}
            {model.focusOriginPos && (
              <AdvancedMarker position={model.focusOriginPos} title={focusOrigin} zIndex={22}>
                <PiloOriginDot label={focusOrigin} />
              </AdvancedMarker>
            )}
            {model.focusDestPos &&
              (model.hasLiveOrMilestoneMarker && model.focusedPrimaryPoint ? (
                <AdvancedMarker position={model.focusDestPos} title={focusDest} zIndex={22}>
                  <PiloDestTargetDot label={focusDest} />
                </AdvancedMarker>
              ) : (
                <GoogleFocusedDestMarker
                  position={model.focusDestPos}
                  label={focusDest || ''}
                  point={model.focusedPrimaryPoint}
                  isOpen={openKey === 'focus-dest'}
                  onOpen={() => setOpenKey(model.focusedPrimaryPoint ? 'focus-dest' : null)}
                  onClose={() => setOpenKey(null)}
                  onSelectPoint={onSelectPoint}
                />
              ))}
          </>
        )}

        {model.trailPath.length > 1 && (
          <>
            <Polyline path={model.trailPath} strokeColor="#38BDF8" strokeWeight={8} strokeOpacity={0.22} />
            <Polyline path={model.trailPath} strokeColor="#38BDF8" strokeWeight={2.5} strokeOpacity={0.95} />
          </>
        )}

        {model.validTrail.map((t, idx) => (
          <AdvancedMarker
            key={`trail-${t.label}-${idx}`}
            position={{ lat: Number(t.lat), lng: Number(t.lng) }}
            title={t.label}
            zIndex={18}
          >
            <PiloOriginDot label={idx === model.validTrail.length - 1 ? t.label : undefined} />
          </AdvancedMarker>
        ))}

        {model.shipmentPaths.map((sp) => (
          <Polyline
            key={`glow-${sp.id}`}
            path={sp.path}
            strokeColor={sp.isDelayed ? '#FBBF24' : '#FF6B00'}
            strokeWeight={6}
            strokeOpacity={0.14}
          />
        ))}

        {model.shipmentPaths.map((sp) => (
          <Polyline
            key={`route-${sp.id}`}
            path={sp.path}
            strokeColor={sp.isDelayed ? '#FDE68A' : '#E2E8F0'}
            strokeWeight={1.8}
            strokeOpacity={0.76}
          />
        ))}

        {model.originDots.map((od) => (
          <AdvancedMarker key={od.key} position={od.pos} title={od.label} zIndex={15}>
            <PiloOriginDot label={od.label} />
          </AdvancedMarker>
        ))}

        {model.resolvedMarkers.map((item) => (
          <GoogleShipmentMarker
            key={item.key}
            item={item}
            isOpen={openKey === item.key}
            onOpen={() => setOpenKey(item.key)}
            onClose={() => setOpenKey(null)}
            onSelectPoint={onSelectPoint}
          />
        ))}
      </GoogleMap>

      {roadMetricsLabel && (
        <div className="pointer-events-none absolute bottom-3.5 left-3.5 z-[390] rounded-full bg-[#0B1A2E]/85 border border-white/15 px-3 py-1 text-[11px] font-medium text-white/90 backdrop-blur-sm">
          {roadMetricsLabel}
        </div>
      )}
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
  showRoadRoute = false,
  onSelectPoint,
}: {
  points: MapShipmentPoint[];
  height?: number;
  mobileHeight?: number;
  focusOrigin?: string;
  focusDest?: string;
  trail?: MapTrailPoint[];
  overlayAction?: ReactNode;
  gestureHandling?: 'cooperative' | 'greedy';
  showRoadRoute?: boolean;
  onSelectPoint?: (point: MapShipmentPoint) => void;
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
    const onMapError = () => setForceFallback(true);
    window.addEventListener('gmp-quota-exceeded', onMapError);
    window.addEventListener('gmp-map-render-error', onMapError);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onMapError);
      window.removeEventListener('gmp-map-render-error', onMapError);
    };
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
        <APIProvider apiKey={apiKey} language="en" region="UG" libraries={GOOGLE_MAPS_LIBRARIES}>
          <GoogleCorridorMapInner
            points={points}
            sizeStyle={sizeStyle}
            focusOrigin={focusOrigin}
            focusDest={focusDest}
            trail={trail}
            currentLocation={currentLocation}
            onRequestLocate={requestDeviceLocation}
            gestureHandling={gestureHandling}
            showRoadRoute={showRoadRoute}
            onSelectPoint={onSelectPoint}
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
          gestureHandling={gestureHandling}
          onSelectPoint={onSelectPoint}
        />
      )}

      {overlayAction && (
        <div className="absolute bottom-4 right-4 z-[400]">{overlayAction}</div>
      )}
    </div>
  );
}
