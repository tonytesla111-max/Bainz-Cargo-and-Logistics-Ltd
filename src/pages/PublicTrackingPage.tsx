import { ArrowLeft, CheckCircle2, FileCheck2, MapPin, Package, Ship, Star, Truck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { CorridorMap } from '../components/CorridorMap';
import { AlertBanner, SearchBar, SectionCard, StatusText } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { CUSTOMS_STATUS_META, formatDate, formatDateTime, LEG_STATUS_META, SHIPMENT_STATUS_META } from '../lib/format';

interface PublicTrackResponse {
  branding?: { companyName: string; logoUrl?: string | null; phone?: string | null; email?: string | null; website?: string | null };
  shipment: {
    trackingNumber: string;
    shipmentMode: string;
    cargoScope: string;
    originCity: string;
    originCountry: string;
    originPortAirport?: string | null;
    transitCountries?: string | null;
    borderPost?: string | null;
    destCity: string;
    destCountry: string;
    destPortAirport?: string | null;
    customsClearanceLocation?: string | null;
    status: string;
    bookingDate: string;
    deliveryDeadline?: string | null;
    actualDelivery?: string | null;
    weightKg?: number | null;
    weightUnit?: string | null;
    volumeCbm?: number | null;
    packageCount?: number | null;
    cargoCategory?: string | null;
  };
  legs: Array<{
    legSequence: number;
    transportMode: string;
    originLocation: string;
    originCountry: string;
    destLocation: string;
    destCountry: string;
    plannedDeparture?: string | null;
    actualDeparture?: string | null;
    estimatedArrival?: string | null;
    actualArrival?: string | null;
    status: string;
  }>;
  customs: Array<{
    clearanceLocation: string;
    borderPostOrPort?: string | null;
    status: string;
    submittedAt?: string | null;
    clearedAt?: string | null;
  }>;
  timeline: Array<{
    id: string;
    status: string;
    location: string;
    city?: string | null;
    country?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    isIncident?: number;
    notes?: string | null;
    recordedAt: string;
  }>;
}

export function PublicTrackingPage() {
  const [params, setParams] = useSearchParams();
  const initialCode = params.get('code') || params.get('q') || '';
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
    if (initialCode) {
      void performLookup(initialCode);
    }
  }, [initialCode]);

  const handleSubmit = () => {
    if (!query.trim()) return;
    setParams({ code: query.trim().toUpperCase() });
    void performLookup(query);
  };

  const statusMeta = data ? SHIPMENT_STATUS_META[data.shipment.status] || { label: data.shipment.status, tone: 'neutral' as const } : null;

  const trail =
    data?.timeline
      .filter((t) => t.latitude != null && t.longitude != null)
      .map((t) => ({
        lat: Number(t.latitude),
        lng: Number(t.longitude),
        label: t.location,
        time: formatDateTime(t.recordedAt),
      })) || [];

  return (
    <div className="min-h-screen bg-[#F3F6FA] text-[#0B1A2E] overflow-x-clip">
      <header className="bg-[#0B1A2E] text-white border-b border-white/10">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-12 sm:h-13 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <BrandMark logoUrl={data?.branding?.logoUrl} companyName={data?.branding?.companyName} size="sm" />
            <span className="font-display font-bold text-sm leading-tight truncate">
              <span className="hidden sm:inline">{data?.branding?.companyName || 'Bainz Cargo & Logistics Ltd'}</span>
              <span className="sm:hidden">Bainz Cargo</span>
            </span>
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 min-h-[36px] rounded-full bg-white/10 hover:bg-[#FF6B00] text-xs font-semibold text-white hover:text-[#0B1A2E] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft size={14} />
            <span>Open Portal</span>
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-10 space-y-5">
        <div className={data ? 'grid lg:grid-cols-12 gap-4 items-stretch' : 'max-w-3xl mx-auto'}>
          <div className={`${data ? 'lg:col-span-7' : ''} bg-white border border-black/[0.06] rounded-[28px] p-5 sm:p-7 flex flex-col justify-between gap-4`}>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1A2E] tracking-tight leading-tight">
                Track Your Shipment
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5 max-w-xl">
                Enter your tracking number to view multi-leg transit, customs clearance &amp; timestamps.
              </p>
            </div>

            <SearchBar
              value={query}
              onChange={setQuery}
              onSubmit={handleSubmit}
              placeholder="Enter tracking number (e.g. BCL-...)"
              ariaLabel="Shipment tracking number"
              size="lg"
              mono
              required
              loading={loading}
              submitLabel="Track Cargo"
              submitBusyLabel="Searching..."
              submitVariant="accent"
              className="w-full"
            />
          </div>

          {data && statusMeta && (
            <div className="lg:col-span-5 bg-[#0B1A2E] text-white rounded-[28px] p-5 border border-white/10 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-base font-bold text-white truncate">
                    {data.shipment.trackingNumber}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">
                    {data.shipment.originCity} → {data.shipment.destCity}
                  </p>
                </div>
                <span className="font-mono text-[11px] font-medium text-[#FF6B00] whitespace-nowrap shrink-0">
                  {statusMeta.label}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-[#E9EFF7] text-[#0B1A2E] p-3.5">
                  <p className="font-display text-lg font-bold tabular-nums">
                    {data.legs.filter((l) => l.status === 'COMPLETED').length}/{data.legs.length}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-600 mt-0.5">Transit Legs Done</p>
                </div>
                <div className="rounded-2xl bg-white/[0.06] border border-white/[0.08] p-3.5">
                  <p className="font-display text-lg font-bold text-[#FF6B00] tabular-nums flex items-center gap-1">
                    <Star size={14} className="fill-[#FF6B00] text-[#FF6B00] shrink-0" />
                    <span>{data.timeline.length}</span>
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Verified Events</p>
                </div>
              </div>
            </div>
          )}
        </div>

        <AlertBanner type="error" message={error} onClose={() => setError(null)} />

        {data && statusMeta && (
          <div className="space-y-5">
            {/* Shipment Overview */}
            <SectionCard>
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100">
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Tracking Number</p>
                  <p className="font-mono text-2xl font-bold text-[#0B1A2E] mt-0.5">{data.shipment.trackingNumber}</p>
                  <p className="text-sm text-slate-700 mt-1">
                    {data.shipment.originCity}, {data.shipment.originCountry} → {data.shipment.destCity},{' '}
                    {data.shipment.destCountry}
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <StatusText label={statusMeta.label} tone={statusMeta.tone} />
                  <p className="text-xs text-slate-500">
                    Mode: <span className="font-semibold text-[#0B1A2E]">{data.shipment.shipmentMode}</span> ·{' '}
                    {data.shipment.cargoScope.replace(/_/g, ' ')}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 text-xs">
                <div>
                  <dt className="text-slate-500">Booking Date</dt>
                  <dd className="font-mono font-semibold text-[#0B1A2E] mt-1">{formatDate(data.shipment.bookingDate)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Target Delivery</dt>
                  <dd className="font-mono font-semibold text-[#0B1A2E] mt-1">
                    {data.shipment.actualDelivery
                      ? `Delivered ${formatDate(data.shipment.actualDelivery)}`
                      : formatDate(data.shipment.deliveryDeadline)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Cargo Weight / Packages</dt>
                  <dd className="font-mono font-semibold text-[#0B1A2E] mt-1">
                    {data.shipment.weightKg ? `${data.shipment.weightKg.toLocaleString()} ${data.shipment.weightUnit || 'kg'}` : '—'}
                    {data.shipment.packageCount ? ` · ${data.shipment.packageCount} pkg` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Customs / Border</dt>
                  <dd className="font-semibold text-[#0B1A2E] mt-1">
                    {data.shipment.customsClearanceLocation || data.shipment.borderPost || 'Standard Transit'}
                  </dd>
                </div>
              </dl>
            </SectionCard>

            {/* Multi-Leg Journey Stages & Customs */}
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-6">
                <SectionCard title="Multi-Leg Transport Journey" subtitle="Ordered freight stages managed by Bainz Cargo & Logistics">
                  <div className="space-y-3">
                    {data.legs.map((leg) => {
                      const lm = LEG_STATUS_META[leg.status] || { label: leg.status, tone: 'neutral' as const };
                      return (
                        <div key={leg.legSequence} className="p-4 rounded-2xl border border-slate-200 bg-[#F3F6FA]/70 flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div className="w-7 h-7 rounded-full bg-[#0B1A2E] text-[#FF6B00] font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                              {leg.legSequence}
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-[#0B1A2E] flex items-center gap-2">
                                {leg.transportMode === 'SEA' ? <Ship size={14} /> : leg.transportMode === 'ROAD' ? <Truck size={14} /> : <Package size={14} />}
                                <span>
                                  {leg.originLocation} ({leg.originCountry}) → {leg.destLocation} ({leg.destCountry})
                                </span>
                              </p>
                              <p className="text-xs text-slate-500 mt-1">
                                Mode: {leg.transportMode}
                                {leg.estimatedArrival ? ` · ETA: ${formatDate(leg.estimatedArrival)}` : ''}
                                {leg.actualArrival ? ` · Arrived: ${formatDate(leg.actualArrival)}` : ''}
                              </p>
                            </div>
                          </div>
                          <StatusText label={lm.label} tone={lm.tone} />
                        </div>
                      );
                    })}
                  </div>
                </SectionCard>

                {data.customs.length > 0 && (
                  <SectionCard title="Customs Clearance Progress" subtitle="Regional border and port clearance updates">
                    <div className="space-y-3">
                      {data.customs.map((c, idx) => {
                        const cm = CUSTOMS_STATUS_META[c.status] || { label: c.status, tone: 'neutral' as const };
                        return (
                          <div key={idx} className="p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <FileCheck2 size={16} className="text-[#0B1A2E] shrink-0" />
                              <div>
                                <p className="text-sm font-semibold text-[#0B1A2E]">{c.clearanceLocation}</p>
                                <p className="text-xs text-slate-500">
                                  {c.borderPostOrPort || 'Customs Station'}
                                  {c.clearedAt ? ` · Cleared ${formatDateTime(c.clearedAt)}` : c.submittedAt ? ` · Filed ${formatDateTime(c.submittedAt)}` : ''}
                                </p>
                              </div>
                            </div>
                            <StatusText label={cm.label} tone={cm.tone} />
                          </div>
                        );
                      })}
                    </div>
                  </SectionCard>
                )}

                <SectionCard title="Verified Milestone Timeline" subtitle="All times displayed in East Africa Time (Africa/Kampala)">
                  <ol className="space-y-4">
                    {data.timeline.map((ev, idx) => {
                      const sm = SHIPMENT_STATUS_META[ev.status] || { label: ev.status, tone: 'neutral' as const };
                      return (
                        <li key={ev.id} className="flex gap-3.5">
                          <div className="flex flex-col items-center">
                            <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${idx === 0 ? 'bg-[#FF6B00] text-[#0B1A2E]' : 'bg-[#E6ECF4] text-slate-600'}`}>
                              {ev.status === 'DELIVERED' ? <CheckCircle2 size={14} /> : <MapPin size={13} />}
                            </div>
                            {idx < data.timeline.length - 1 && <div className="w-px flex-1 bg-slate-200 my-1" />}
                          </div>
                          <div className="pb-3 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusText label={sm.label} tone={sm.tone} />
                              <span className="text-xs font-mono text-slate-400">{formatDateTime(ev.recordedAt)}</span>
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

              <div className="lg:col-span-5 space-y-6">
                <div className="bg-[#0B1A2E] rounded-3xl p-4 sm:p-5 border border-white/10 space-y-3">
                  <div className="px-1">
                    <p className="font-display text-sm font-semibold text-white">Corridor &amp; Route View</p>
                    <p className="text-xs text-slate-400">Origin to destination transit corridor</p>
                  </div>
                  <CorridorMap
                    points={[]}
                    focusOrigin={data.shipment.originCity}
                    focusDest={data.shipment.destCity}
                    trail={trail}
                    height={350}
                    mobileHeight={260}
                  />
                </div>

                {(data.branding?.phone || data.branding?.email) && (
                  <SectionCard title="Need Assistance?">
                    <p className="text-xs text-slate-600">
                      Contact {data.branding.companyName} Operations Support regarding tracking number{' '}
                      <span className="font-mono font-semibold text-[#0B1A2E]">{data.shipment.trackingNumber}</span>.
                    </p>
                    <div className="mt-3 space-y-1 text-xs font-mono text-[#0B1A2E]">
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
