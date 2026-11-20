import { ArrowLeft, CheckCircle2, Clock, Compass, MapPin, Package, Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CorridorMap } from '../components/CorridorMap';
import { AlertBanner, Button, SectionCard, StatusText } from '../components/ui';
import { api } from '../lib/api';
import {
  CUSTOMS_STATUS_META,
  formatDateEAT,
  formatDateTimeEAT,
  formatWeight,
  SHIPMENT_STATUS_META,
  SHIPMENT_STATUS_ORDER,
} from '../lib/format';

interface PublicTrackResponse {
  branding?: {
    companyName: string;
    logoUrl?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
  };
  shipment: {
    trackingNumber: string;
    cargoScope: string;
    originCity: string;
    originCountry: string;
    destCity: string;
    destCountry: string;
    borderPost?: string | null;
    customsStatus: string;
    status: string;
    loadingDate: string;
    expectedDelivery?: string | null;
    actualDelivery?: string | null;
    weightKg?: number | null;
    weightUnit?: string;
    quantity?: number;
    cargoCategory?: string | null;
    updatedAt: string;
  };
  timeline: Array<{
    id: string;
    status: string;
    location: string;
    city?: string | null;
    country?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    notes?: string | null;
    recordedAt: string;
  }>;
}

export default function PublicTrackingPage() {
  const { trackingNumber: paramCode } = useParams();
  const navigate = useNavigate();
  const [query, setQuery] = useState(paramCode || '');
  const [result, setResult] = useState<PublicTrackResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const performLookup = async (code: string) => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<PublicTrackResponse>(`/public/track/${encodeURIComponent(trimmed)}`);
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Unable to locate tracking number.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (paramCode) {
      setQuery(paramCode);
      performLookup(paramCode);
    }
  }, [paramCode]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim().toUpperCase();
    if (!cleaned) return;
    navigate(`/track/${encodeURIComponent(cleaned)}`);
    performLookup(cleaned);
  };

  const statusMeta = result ? SHIPMENT_STATUS_META[result.shipment.status] : null;
  const customsMeta = result ? CUSTOMS_STATUS_META[result.shipment.customsStatus] : null;
  const currentStepIndex = result
    ? SHIPMENT_STATUS_ORDER.indexOf(result.shipment.status as (typeof SHIPMENT_STATUS_ORDER)[number])
    : -1;

  const trailPoints =
    result?.timeline
      .filter((t) => t.latitude != null && t.longitude != null)
      .map((t) => ({
        lat: Number(t.latitude),
        lng: Number(t.longitude),
        label: `${SHIPMENT_STATUS_META[t.status]?.label || t.status} — ${t.location}`,
        time: formatDateTimeEAT(t.recordedAt),
      })) || [];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Clean 3-zone top bar */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
        <Link to="/track" className="font-display text-lg font-bold text-[#0F2942] whitespace-nowrap shrink-0">
          {result?.branding?.companyName || 'Bainz Cargo & Logistics Ltd'}
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <span className="text-slate-900 whitespace-nowrap shrink-0">Track Shipment</span>
          <span className="text-slate-400 whitespace-nowrap shrink-0">East Africa Corridors</span>
          <span className="text-slate-400 whitespace-nowrap shrink-0">Uganda Time (EAT)</span>
        </nav>

        <Link
          to="/login"
          className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md hover:bg-[#173B5E] transition-colors whitespace-nowrap shrink-0"
        >
          Staff Sign In
        </Link>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        {/* Search Panel */}
        <section className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8">
          <div className="max-w-2xl">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Track Your Cargo Across Uganda &amp; East Africa
            </h1>
            <p className="text-sm text-slate-600 mt-2">
              Enter your Bainz Cargo tracking number to view real-time shipment milestones, corridor transit updates, and
              border clearance progress without signing in.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Enter tracking number (e.g. BCL-26-KLA842)"
                className="bcl-input pl-10 font-mono uppercase"
                aria-label="Tracking number"
              />
            </div>
            <Button type="submit" disabled={loading || !query.trim()}>
              <Compass size={16} />
              {loading ? 'Searching...' : 'Track Shipment'}
            </Button>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span>Sample corridor tracking codes:</span>
            {['BCL-26-KLA842', 'BCL-26-KGL504', 'BCL-26-EBB219', 'BCL-26-JBA773'].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setQuery(sample);
                  navigate(`/track/${sample}`);
                  performLookup(sample);
                }}
                className="font-mono text-[#0F2942] hover:underline"
              >
                {sample}
              </button>
            ))}
          </div>
        </section>

        {error && <AlertBanner type="error" message={error} />}

        {result && (
          <div className="space-y-6">
            {/* Authorized Shipment Summary */}
            <SectionCard
              title={`Tracking # ${result.shipment.trackingNumber}`}
              subtitle={`${result.shipment.originCity}, ${result.shipment.originCountry} → ${result.shipment.destCity}, ${result.shipment.destCountry}`}
              action={statusMeta && <StatusText label={statusMeta.label} tone={statusMeta.tone} />}
            >
              <div className="grid grid-cols-2 md:grid-cols-4 gap-5 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Cargo Scope</p>
                  <p className="font-medium text-slate-900 mt-0.5">{result.shipment.cargoScope.replace(/_/g, ' ')}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Cargo Category</p>
                  <p className="font-medium text-slate-900 mt-0.5">{result.shipment.cargoCategory || 'General Cargo'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Weight / Packages</p>
                  <p className="font-mono font-medium text-slate-900 mt-0.5">
                    {formatWeight(result.shipment.weightKg, result.shipment.weightUnit)} · {result.shipment.quantity || 1} pcs
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">
                    {result.shipment.actualDelivery ? 'Delivered Date' : 'Estimated Delivery'}
                  </p>
                  <p className="font-mono font-medium text-slate-900 mt-0.5">
                    {formatDateEAT(result.shipment.actualDelivery || result.shipment.expectedDelivery)}
                  </p>
                </div>
                {result.shipment.cargoScope !== 'DOMESTIC' && (
                  <>
                    <div>
                      <p className="text-xs text-slate-500">Border / Port</p>
                      <p className="font-medium text-slate-900 mt-0.5">{result.shipment.borderPost || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Customs Status</p>
                      <div className="mt-0.5">
                        {customsMeta && <StatusText label={customsMeta.label} tone={customsMeta.tone} />}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Milestone Progress Bar */}
              <div className="mt-6 pt-5 border-t border-slate-100">
                <p className="text-xs font-medium text-slate-500 mb-3">Shipment Lifecycle Progress</p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {SHIPMENT_STATUS_ORDER.map((step, idx) => {
                    const completed = currentStepIndex >= idx;
                    const isCurrent = result.shipment.status === step;
                    return (
                      <div
                        key={step}
                        className={`px-2.5 py-2 rounded border text-xs ${
                          isCurrent
                            ? 'border-[#0F2942] bg-[#0F2942] text-white font-medium'
                            : completed
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              : 'border-slate-200 bg-slate-50 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          {completed ? <CheckCircle2 size={12} className="shrink-0" /> : <Clock size={12} className="shrink-0" />}
                          <span className="truncate">{SHIPMENT_STATUS_META[step].label}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </SectionCard>

            {/* Corridor Map & Public Timeline */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              <SectionCard
                title="Transit Corridor Map"
                subtitle="Authorized route & checkpoint positions"
                className="lg:col-span-2"
              >
                <CorridorMap
                  points={[]}
                  focusOrigin={result.shipment.originCity}
                  focusDest={result.shipment.destCity}
                  trail={trailPoints}
                  height={320}
                />
              </SectionCard>

              <SectionCard
                title="Tracking History"
                subtitle="Timestamps shown in East Africa Time (Africa/Kampala)"
                className="lg:col-span-3"
              >
                {result.timeline.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">No public tracking updates recorded yet.</p>
                ) : (
                  <ol className="space-y-4">
                    {result.timeline.map((ev, idx) => {
                      const meta = SHIPMENT_STATUS_META[ev.status] || { label: ev.status, tone: 'neutral' as const };
                      return (
                        <li key={ev.id} className="flex gap-3.5">
                          <div className="flex flex-col items-center pt-1">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                idx === 0 ? 'bg-[#0F2942]' : 'bg-slate-300'
                              }`}
                            />
                            {idx < result.timeline.length - 1 && <span className="w-px flex-1 bg-slate-200 my-1" />}
                          </div>
                          <div className="pb-2 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <StatusText label={meta.label} tone={meta.tone} />
                              <span className="font-mono text-xs text-slate-500">{formatDateTimeEAT(ev.recordedAt)}</span>
                            </div>
                            <p className="text-sm font-medium text-slate-900 mt-1 flex items-center gap-1.5">
                              <MapPin size={13} className="text-slate-400 shrink-0" />
                              <span>
                                {ev.location}
                                {ev.city ? ` · ${ev.city}` : ''}
                                {ev.country ? `, ${ev.country}` : ''}
                              </span>
                            </p>
                            {ev.notes && <p className="text-xs text-slate-600 mt-1">{ev.notes}</p>}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </SectionCard>
            </div>
          </div>
        )}

        {!result && !loading && !error && (
          <div className="bg-white border border-slate-200 rounded-lg p-6 flex items-start gap-4">
            <Package size={20} className="text-[#0F2942] shrink-0 mt-0.5" />
            <div className="text-sm text-slate-600 space-y-1">
              <p className="font-medium text-slate-900">Privacy-Protected Public Tracking</p>
              <p>
                Only authorized transit milestones, corridor cities, and clearance statuses are displayed publicly. Commercial
                freight rates, customer contact details, and private cargo documents remain protected for authenticated staff.
              </p>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-3">
        <span>{result?.branding?.companyName || 'Bainz Cargo & Logistics Ltd'} · Uganda</span>
        <div className="flex items-center gap-4">
          {result?.branding?.phone && <span>Tel: {result.branding.phone}</span>}
          {result?.branding?.email && <span>{result.branding.email}</span>}
          <Link to="/login" className="text-[#0F2942] hover:underline inline-flex items-center gap-1">
            <ArrowLeft size={12} /> Operations Portal
          </Link>
        </div>
      </footer>
    </div>
  );
}
