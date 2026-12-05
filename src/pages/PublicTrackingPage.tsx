import { ArrowLeft, CheckCircle2, FileCheck2, MapPin, Package, Truck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { CorridorMap, type MapTrailPoint } from '../components/CorridorMap';
import { AlertBanner, SearchBar, SectionCard, StatusText } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { CUSTOMS_STATUS_META, formatDate, formatDateTime, SHIPMENT_STATUS_META } from '../lib/format';

interface PublicTrackResponse {
  branding?: { companyName: string; logoUrl?: string | null; phone?: string | null; email?: string | null; website?: string | null };
  shipment: {
    shipmentNumber: string;
    trackingNumber: string;
    shipmentMode: string;
    cargoScope: string;
    cargoDescription?: string | null;
    originCity: string;
    originCountry: string;
    borderPost?: string | null;
    destCity: string;
    destCountry: string;
    customsClearanceLocation?: string | null;
    status: string;
    bookingDate: string;
    deliveryDeadline?: string | null;
    actualDelivery?: string | null;
    weightKg?: number | null;
    weightUnit?: string | null;
    packageCount?: number | null;
  };
  currentLocation?: { lat: number | null; lng: number | null; locationSource: 'GPS' | 'MILESTONE' | 'ROUTE'; locationUpdatedAt?: string | null; lastLocation?: string | null } | null;
  customs: Array<{
    clearanceLocation: string;
    borderPostOrPort?: string | null;
    status: string;
    submittedAt?: string | null;
    clearedAt?: string | null;
  }>;
  timeline: Array<{
    id: string;
    previousStatus?: string | null;
    status: string;
    location: string;
    country?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    notes?: string | null;
    recordedAt: string;
  }>;
  deliveryConfirmation?: {
    deliveredAt: string;
    deliveryLocation?: string | null;
    conditionNotes?: string | null;
  } | null;
}

const PROGRESS_STEPS = [
  { key: 'BOOKING_RECEIVED', label: 'Booking Received' },
  { key: 'CARGO_COLLECTED', label: 'Cargo Collected' },
  { key: 'IN_TRANSIT', label: 'In Transit' },
  { key: 'CUSTOMS_PROCESSING', label: 'At Customs' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { key: 'DELIVERED', label: 'Delivered' },
] as const;

function getProgressPercent(status: string): number {
  switch (status) {
    case 'BOOKING_RECEIVED':
      return 15;
    case 'CARGO_COLLECTED':
      return 35;
    case 'IN_TRANSIT':
    case 'DISPATCHED':
      return 55;
    case 'CUSTOMS_PROCESSING':
      return 70;
    case 'OUT_FOR_DELIVERY':
      return 85;
    case 'DELIVERED':
      return 100;
    case 'DELAYED':
      return 55;
    case 'CANCELLED':
      return 0;
    default:
      return 25;
  }
}

export function PublicTrackingPage() {
  const [params, setParams] = useSearchParams();
  const initialCode = params.get('code') || params.get('q') || params.get('number') || '';
  const [query, setQuery] = useState(initialCode);
  const [data, setData] = useState<PublicTrackResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const performLookup = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<PublicTrackResponse>(`/public/track/${encodeURIComponent(clean)}`);
      setData(res);
    } catch (err) {
      setData(null);
      setError(err instanceof ApiError ? err.message : 'Unable to retrieve tracking details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode) void performLookup(initialCode);
  }, [initialCode]);

  useEffect(() => {
    if (!data || ['DELIVERED', 'CANCELLED'].includes(data.shipment.status)) return;
    const refresh = window.setInterval(() => void performLookup(data.shipment.trackingNumber), 15000);
    return () => window.clearInterval(refresh);
  }, [data?.shipment.trackingNumber, data?.shipment.status]);

  const handleSubmit = () => {
    if (!query.trim()) return;
    setParams({ code: query.trim().toUpperCase() });
    void performLookup(query);
  };

  const statusMeta = data
    ? SHIPMENT_STATUS_META[data.shipment.status] || { label: data.shipment.status, tone: 'neutral' as const }
    : null;
  const progressPct = data ? getProgressPercent(data.shipment.status) : 0;

  const milestoneTrail = useMemo<MapTrailPoint[]>(() => {
    if (!data?.timeline) return [];
    return [...data.timeline]
      .reverse()
      .filter((ev) => ev.latitude != null && ev.longitude != null)
      .map((ev) => ({
        lat: Number(ev.latitude),
        lng: Number(ev.longitude),
        label: ev.location,
        time: formatDateTime(ev.recordedAt),
      }));
  }, [data?.timeline]);

  return (
    <div className="min-h-screen bg-[#F3F6FA] text-[#0B1A2E] overflow-x-clip">
      <header className="bg-[#0B1A2E] text-white border-b border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark logoUrl={data?.branding?.logoUrl} companyName={data?.branding?.companyName} size="sm" />
            <span className="font-display font-bold text-sm truncate">
              {data?.branding?.companyName || 'Bainz Cargo & Logistics Ltd'}
            </span>
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[32px] rounded-full bg-white/10 hover:bg-[#FF6B00] text-xs font-semibold text-white hover:text-[#0B1A2E] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft size={13} />
            <span>Back to Public Dashboard</span>
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-4">
        <div className="bg-white border border-black/[0.05] rounded-[26px] p-4 sm:p-6 space-y-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1A2E] tracking-[-0.03em]">
              Track Shipment
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Enter your Bainz Cargo tracking number to view current status, route progress, checkpoints, and delivery confirmation.
            </p>
          </div>

          <SearchBar
            value={query}
            onChange={setQuery}
            onSubmit={handleSubmit}
            placeholder="Enter tracking number (e.g. BCL-...)"
            ariaLabel="Shipment tracking number"
            size="md"
            mono
            required
            loading={loading}
            submitLabel="Track Shipment"
            submitBusyLabel="Searching..."
            submitVariant="accent"
            className="w-full"
          />
        </div>

        <AlertBanner type="error" message={error} onClose={() => setError(null)} />

        {data && statusMeta && (
          <div className="space-y-4">
            <CorridorMap
              points={[
                {
                  id: data.shipment.trackingNumber,
                  trackingNumber: data.shipment.trackingNumber,
                  originCity: data.shipment.originCity,
                  destCity: data.shipment.destCity,
                  shipmentMode: data.shipment.shipmentMode,
                  status: data.shipment.status,
                  lat: data.currentLocation?.lat,
                  lng: data.currentLocation?.lng,
                  locationSource: data.currentLocation?.locationSource || 'ROUTE',
                  locationUpdatedAt: data.currentLocation?.locationUpdatedAt,
                  lastLocation: data.currentLocation?.lastLocation,
                },
              ]}
              focusOrigin={data.shipment.originCity}
              focusDest={data.shipment.destCity}
              trail={milestoneTrail}
              showRoadRoute={data.shipment.shipmentMode === 'ROAD' || data.shipment.shipmentMode === 'MULTIMODAL'}
              height={260}
              mobileHeight={200}
              gestureHandling="greedy"
            />
            <p className="text-[11px] text-slate-500 px-1">
              {data.currentLocation?.locationSource === 'GPS' ? 'Driver GPS position' : data.currentLocation?.locationSource === 'MILESTONE' ? 'Last recorded checkpoint' : 'Route overview — no verified GPS position received yet'}
              {data.currentLocation?.locationUpdatedAt ? ` · Updated ${formatDateTime(data.currentLocation.locationUpdatedAt)}` : ''}. Automatically refreshes every 15 seconds while active.
            </p>

            {/* Shipment Overview & Progress Bar */}
            <SectionCard>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                    Ref: {data.shipment.shipmentNumber}
                  </p>
                  <p className="font-mono text-xl font-bold text-[#0B1A2E] mt-0.5">{data.shipment.trackingNumber}</p>
                  <p className="text-xs sm:text-sm text-slate-700 mt-1 flex items-center gap-1.5">
                    {data.shipment.shipmentMode === 'ROAD' ? <Truck size={14} /> : <Package size={14} />}
                    <span>
                      {data.shipment.originCity}, {data.shipment.originCountry} → {data.shipment.destCity},{' '}
                      {data.shipment.destCountry}
                    </span>
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <StatusText label={statusMeta.label} tone={statusMeta.tone} />
                  <p className="text-xs text-slate-500">
                    Mode: <span className="font-semibold text-[#0B1A2E]">{data.shipment.shipmentMode}</span>
                  </p>
                </div>
              </div>

              {/* Real Status Progress Bar */}
              <div className="py-4 border-b border-slate-100 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0B1A2E]">Shipment Progress</span>
                  <span className="font-mono text-slate-600 tabular-nums">{progressPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      data.shipment.status === 'DELAYED' || data.shipment.status === 'CANCELLED'
                        ? 'bg-red-500'
                        : data.shipment.status === 'DELIVERED'
                          ? 'bg-emerald-600'
                          : 'bg-[#FF6B00]'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-0.5 text-[11px] text-slate-500">
                  {PROGRESS_STEPS.map((step) => {
                    const isCurrent = data.shipment.status === step.key;
                    return (
                      <span
                        key={step.key}
                        className={isCurrent ? 'font-bold text-[#0B1A2E]' : 'text-slate-400'}
                      >
                        {step.label}
                      </span>
                    );
                  })}
                </div>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 text-xs">
                <div>
                  <dt className="text-slate-500">Booking Date</dt>
                  <dd className="font-mono font-semibold text-[#0B1A2E] mt-0.5">{formatDate(data.shipment.bookingDate)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Expected Delivery</dt>
                  <dd className="font-mono font-semibold text-[#0B1A2E] mt-0.5">
                    {data.shipment.actualDelivery
                      ? `Delivered ${formatDate(data.shipment.actualDelivery)}`
                      : data.shipment.deliveryDeadline
                        ? formatDate(data.shipment.deliveryDeadline)
                        : 'Pending Schedule'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Cargo Quantity &amp; Weight</dt>
                  <dd className="font-mono font-semibold text-[#0B1A2E] mt-0.5">
                    {data.shipment.packageCount ? `${data.shipment.packageCount} pkg` : '—'}
                    {data.shipment.weightKg ? ` · ${data.shipment.weightKg.toLocaleString()} ${data.shipment.weightUnit || 'kg'}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Customs / Border</dt>
                  <dd className="font-semibold text-[#0B1A2E] mt-0.5">
                    {data.shipment.customsClearanceLocation || data.shipment.borderPost || 'Direct Transit'}
                  </dd>
                </div>
              </dl>
            </SectionCard>

            {/* Delivery Confirmation Banner when Delivered */}
            {data.deliveryConfirmation && (
              <SectionCard title="Delivery Confirmation" icon={CheckCircle2}>
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <StatusText label="Cargo Delivered & Confirmed" tone="success" />
                    <p className="text-slate-700 font-medium mt-1">
                      Delivered to {data.deliveryConfirmation.deliveryLocation || data.shipment.destCity}
                    </p>
                    {data.deliveryConfirmation.conditionNotes && (
                      <p className="text-slate-600">Notes: {data.deliveryConfirmation.conditionNotes}</p>
                    )}
                  </div>
                  <span className="font-mono text-slate-600 tabular-nums">
                    {formatDateTime(data.deliveryConfirmation.deliveredAt)}
                  </span>
                </div>
              </SectionCard>
            )}

            <div className="grid lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8">
                <SectionCard title="Recorded Checkpoints" icon={MapPin} subtitle="All times displayed in East Africa Time (EAT)">
                  <ol className="space-y-4">
                    {data.timeline.map((ev, idx) => {
                      const sm = SHIPMENT_STATUS_META[ev.status] || { label: ev.status, tone: 'neutral' as const };
                      return (
                        <li key={ev.id} className="flex gap-3.5">
                          <div className="flex flex-col items-center">
                            <div
                              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                                idx === 0 ? 'bg-[#FF6B00] text-[#0B1A2E]' : 'bg-[#E6ECF4] text-slate-600'
                              }`}
                            >
                              {ev.status === 'DELIVERED' ? <CheckCircle2 size={14} /> : <MapPin size={13} />}
                            </div>
                            {idx < data.timeline.length - 1 && <div className="w-px flex-1 bg-slate-200 my-1" />}
                          </div>
                          <div className="pb-3 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusText label={sm.label} tone={sm.tone} />
                              <span className="text-xs font-mono text-slate-400 tabular-nums">
                                {formatDateTime(ev.recordedAt)}
                              </span>
                            </div>
                            <p className="text-sm font-medium text-[#0B1A2E] mt-0.5">
                              {ev.location}
                              {ev.country ? `, ${ev.country}` : ''}
                            </p>
                            {ev.notes && <p className="text-xs text-slate-600 mt-0.5">{ev.notes}</p>}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </SectionCard>
              </div>

              <div className="lg:col-span-4 space-y-4">
                {data.customs.length > 0 && (
                  <SectionCard title="Customs Clearance" icon={FileCheck2} noPadding>
                    <div className="divide-y divide-slate-100">
                      {data.customs.map((c, idx) => {
                        const cm = CUSTOMS_STATUS_META[c.status] || { label: c.status, tone: 'neutral' as const };
                        return (
                          <div key={idx} className="px-4 py-3 space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#0B1A2E] flex items-center gap-1.5">
                                <FileCheck2 size={14} /> {c.clearanceLocation}
                              </span>
                              <StatusText label={cm.label} tone={cm.tone} />
                            </div>
                            {c.clearedAt && (
                              <p className="text-slate-500 font-mono">Cleared {formatDateTime(c.clearedAt)}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </SectionCard>
                )}

                {(data.branding?.phone || data.branding?.email) && (
                  <SectionCard title="Operations Contact">
                    <p className="text-xs text-slate-600">
                      For inquiries regarding <span className="font-mono font-semibold">{data.shipment.trackingNumber}</span>:
                    </p>
                    <div className="mt-2 space-y-1 text-xs font-mono text-[#0B1A2E]">
                      {data.branding.phone && <p>Tel: {data.branding.phone}</p>}
                      {data.branding.email && <p>Email: {data.branding.email}</p>}
                    </div>
                  </SectionCard>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
