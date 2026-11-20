import L from 'leaflet';
import { useEffect, useRef } from 'react';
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
}

export function CorridorMap({
  points,
  height = 360,
  focusOrigin,
  focusDest,
  trail,
}: {
  points: MapShipmentPoint[];
  height?: number;
  focusOrigin?: string;
  focusDest?: string;
  trail?: Array<{ lat: number; lng: number; label: string; time?: string }>;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      center: [0.35, 33.2],
      zoom: 6,
      scrollWheelZoom: false,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const bounds: Array<[number, number]> = [];

    // Plot key East Africa reference hubs cleanly
    const hubs: Array<[string, [number, number]]> = [
      ['Kampala Hub', [0.3136, 32.5811]],
      ['Entebbe', [0.0512, 32.4637]],
      ['Mombasa Port', [-4.0435, 39.6682]],
      ['Nairobi', [-1.2921, 36.8219]],
      ['Kigali', [-1.9441, 30.0619]],
      ['Juba', [4.8594, 31.5713]],
      ['Dar es Salaam', [-6.7924, 39.2083]],
    ];

    hubs.forEach(([name, coords]) => {
      L.circleMarker(coords, {
        radius: 4,
        color: '#475569',
        fillColor: '#ffffff',
        fillOpacity: 1,
        weight: 1.5,
      })
        .bindTooltip(name, { direction: 'top', offset: [0, -4] })
        .addTo(map);
    });

    // Plot focused shipment corridor & breadcrumb trail if provided
    if (focusOrigin && focusDest) {
      const oCoords = lookupCityCoords(focusOrigin);
      const dCoords = lookupCityCoords(focusDest);
      if (oCoords && dCoords) {
        L.polyline([oCoords, dCoords], {
          color: '#0F2942',
          weight: 2.5,
          dashArray: '6 6',
          opacity: 0.7,
        }).addTo(map);
        bounds.push(oCoords, dCoords);
      }
    }

    if (trail && trail.length > 0) {
      const latLngs: Array<[number, number]> = trail.map((t) => [t.lat, t.lng]);
      if (latLngs.length > 1) {
        L.polyline(latLngs, { color: '#B45309', weight: 3 }).addTo(map);
      }
      trail.forEach((t, idx) => {
        L.circleMarker([t.lat, t.lng], {
          radius: idx === 0 ? 7 : 5,
          color: '#0F2942',
          fillColor: idx === 0 ? '#D97706' : '#0F2942',
          fillOpacity: 0.95,
          weight: 2,
        })
          .bindPopup(`<strong>${t.label}</strong>${t.time ? `<br/><span>${t.time}</span>` : ''}`)
          .addTo(map);
        bounds.push([t.lat, t.lng]);
      });
    }

    // Plot active shipments
    points.forEach((p) => {
      const oCoords = lookupCityCoords(p.originCity);
      const dCoords = lookupCityCoords(p.destCity);
      if (oCoords && dCoords) {
        L.polyline([oCoords, dCoords], {
          color: '#0F2942',
          weight: 1.5,
          opacity: 0.35,
          dashArray: '4 4',
        }).addTo(map);
      }

      const pos: [number, number] | null =
        p.lat != null && p.lng != null ? [Number(p.lat), Number(p.lng)] : oCoords;

      if (pos) {
        const statusLabel = SHIPMENT_STATUS_META[p.status]?.label || p.status;
        const fill =
          p.status === 'DELIVERED'
            ? '#15803D'
            : p.status === 'EXCEPTION_REPORTED'
              ? '#B91C1C'
              : p.status === 'CUSTOMS_PROCESSING' || p.status === 'DELAYED'
                ? '#B45309'
                : '#0F2942';

        L.circleMarker(pos, {
          radius: 7,
          color: '#ffffff',
          fillColor: fill,
          fillOpacity: 1,
          weight: 2,
        })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.4">
              <strong>${p.trackingNumber}</strong><br/>
              ${p.originCity} → ${p.destCity}<br/>
              Status: <b>${statusLabel}</b>
              ${p.vehicleReg ? `<br/>Vehicle: ${p.vehicleReg}` : ''}
              ${p.lastLocation ? `<br/>Location: ${p.lastLocation}` : ''}
            </div>`
          )
          .addTo(map);
        bounds.push(pos);
      }
    });

    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 9 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 7);
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [points, focusOrigin, focusDest, trail]);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className="w-full rounded-md overflow-hidden border border-slate-200 bg-slate-100"
      aria-label="East Africa freight corridor map"
    />
  );
}
