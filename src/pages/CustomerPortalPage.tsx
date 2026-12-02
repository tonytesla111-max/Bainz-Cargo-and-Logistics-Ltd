import {
  CheckCircle2,
  Download,
  FileText,
  MessageSquare,
  Package,
  Plus,
  Receipt,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PiloTabHero } from '../components/PiloTabHero';
import { AlertBanner, Button, EmptyState, FormField, getTimeGreeting, Modal, PortalShell, SearchBar, SectionCard, StatusText } from '../components/ui';
import { WorkspaceSwitcher } from '../components/WorkspaceSwitcher';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import {
  CARGO_SCOPES,
  DOCUMENT_TYPE_LABELS,
  FINANCIAL_STATUS_META,
  formatDate,
  formatDateTime,
  formatMoney,
  formatUgx,
  LEG_STATUS_META,
  SHIPMENT_MODES,
  SHIPMENT_STATUS_META,
} from '../lib/format';

interface CustShipment {
  id: string;
  trackingNumber: string;
  shipmentMode: string;
  cargoScope: string;
  cargoDescription: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  status: string;
  customsStatus?: string | null;
  bookingDate: string;
  deliveryDeadline?: string | null;
  legCount: number;
  completedLegsCount: number;
}

interface CustShipmentDetail {
  shipment: Record<string, unknown>;
  legs: Array<{ id: string; legSequence: number; transportMode: string; originLocation: string; destLocation: string; status: string }>;
  documents: Array<{ id: string; docType: string; title: string; originalName: string; createdAt: string }>;
  trackingEvents: Array<{ id: string; status: string; location: string; notes?: string | null; recordedAt: string }>;
}

interface CustQuote {
  id: string;
  quoteNumber: string;
  shipmentMode: string;
  originCity: string;
  destCity: string;
  cargoDescription: string;
  totalAmount: number;
  currency: string;
  status: string;
  createdAt: string;
}

interface CustInvoice {
  id: string;
  invoiceNumber: string;
  trackingNumber: string;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  currency: string;
  status: string;
  invoiceDate: string;
}

interface CustTicket {
  id: string;
  ticketNumber: string;
  subject: string;
  category: string;
  message: string;
  status: string;
  resolutionNotes?: string | null;
  createdAt: string;
}

interface RoutePreset {
  id: string;
  name: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  defaultMode: string;
  isCrossBorder: number;
}

const CUSTOMER_STAGES = ['Booked', 'In Transit', 'Customs', 'Delivered'] as const;

function getCustomerStageIndex(status: string, customsStatus?: string | null): number {
  if (status === 'DELIVERED') return 3;
  if (status === 'CUSTOMS_PROCESSING' || (customsStatus && customsStatus !== 'CLEARED' && customsStatus !== 'NOT_REQUIRED' && status !== 'BOOKING_RECEIVED')) {
    return 2;
  }
  if (['CARGO_COLLECTED', 'DISPATCHED', 'IN_TRANSIT', 'DESTINATION_ARRIVAL', 'OUT_FOR_DELIVERY', 'DELAYED'].includes(status)) {
    return 1;
  }
  return 0;
}

export function CustomerPortalPage() {
  const { user, branding } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'shipments' | 'quotations' | 'invoices' | 'support'>('shipments');
  const [shipments, setShipments] = useState<CustShipment[]>([]);
  const [quotations, setQuotations] = useState<CustQuote[]>([]);
  const [invoices, setInvoices] = useState<CustInvoice[]>([]);
  const [tickets, setTickets] = useState<CustTicket[]>([]);
  const [routes, setRoutes] = useState<RoutePreset[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<CustShipmentDetail | null>(null);
  const [quickTrack, setQuickTrack] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [quoteModal, setQuoteModal] = useState(false);
  const [bookModal, setBookModal] = useState(false);
  const [ticketModal, setTicketModal] = useState(false);

  // Quote & Booking shared fields
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [mode, setMode] = useState('ROAD');
  const [scope, setScope] = useState('CROSS_BORDER');
  const [originCity, setOriginCity] = useState('');
  const [originCountry, setOriginCountry] = useState('');
  const [destCity, setDestCity] = useState('');
  const [destCountry, setDestCountry] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [cargoDesc, setCargoDesc] = useState('');
  const [weightKg, setWeightKg] = useState('');

  // Support ticket fields
  const [tkShipmentId, setTkShipmentId] = useState('');
  const [tkSubject, setTkSubject] = useState('');
  const [tkCat, setTkCat] = useState('TRACKING');
  const [tkMsg, setTkMsg] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [sh, qt, inv, tk, rt] = await Promise.all([
        api.get<{ data: CustShipment[] }>('/shipments'),
        api.get<{ data: CustQuote[] }>('/procurement/quotations'),
        api.get<{ data: CustInvoice[] }>('/finance/customer-invoices'),
        api.get<{ data: CustTicket[] }>('/support'),
        api.get<{ data: RoutePreset[] }>('/routes'),
      ]);
      setShipments(sh.data || []);
      setQuotations(qt.data || []);
      setInvoices(inv.data || []);
      setTickets(tk.data || []);
      setRoutes(rt.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load customer portal data.');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const applyRoutePreset = (routeId: string) => {
    setSelectedRouteId(routeId);
    const preset = routes.find((r) => r.id === routeId);
    if (!preset) return;
    setOriginCity(preset.originCity);
    setOriginCountry(preset.originCountry);
    setDestCity(preset.destCity);
    setDestCountry(preset.destCountry);
    setMode(preset.defaultMode || 'ROAD');
    const isIntl = !['Uganda', 'Kenya', 'Tanzania', 'Rwanda', 'South Sudan'].includes(preset.originCountry);
    setScope(isIntl ? 'INTERNATIONAL' : preset.isCrossBorder ? 'CROSS_BORDER' : 'DOMESTIC');
  };

  const openShipmentDetail = async (id: string) => {
    try {
      const d = await api.get<CustShipmentDetail>(`/shipments/${id}`);
      setSelectedDetail(d);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open shipment details.');
    }
  };

  const downloadDoc = async (shipmentId: string, docId: string, name: string) => {
    try {
      const { url } = await api.fetchAuthorizedBlobUrl(`/shipments/${shipmentId}/documents/${docId}/file`);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to download authorized document.');
    }
  };

  const handleRequestQuote = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/procurement/quotations', {
        routeId: selectedRouteId || null,
        shipmentMode: mode,
        cargoScope: scope,
        originCity,
        originCountry,
        destCity,
        destCountry,
        deliveryAddress: deliveryAddress || null,
        cargoDescription: cargoDesc,
        weightKg: weightKg ? Number(weightKg) : null,
      });
      setQuoteModal(false);
      setCargoDesc('');
      setTab('quotations');
      setSuccess('Quotation request submitted to Bainz Operations. You will be notified once priced.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to request quotation.');
    }
  };

  const handleCreateBooking = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.post<{ trackingNumber: string }>('/shipments', {
        routeId: selectedRouteId || null,
        shipmentMode: mode,
        cargoScope: scope,
        originCity,
        originCountry,
        destCity,
        destCountry,
        deliveryAddress: deliveryAddress || null,
        cargoDescription: cargoDesc,
        weightKg: weightKg ? Number(weightKg) : null,
      });
      setBookModal(false);
      setCargoDesc('');
      setTab('shipments');
      setSuccess(`Cargo booking received! Your tracking number is ${res.trackingNumber}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit cargo booking.');
    }
  };

  const handleQuoteDecision = async (id: string, status: 'ACCEPTED' | 'REJECTED') => {
    try {
      await api.patch(`/procurement/quotations/${id}`, { status });
      setSuccess(`Quotation marked ${status.toLowerCase()}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update quotation.');
    }
  };

  const openHelpForShipment = (s?: CustShipment) => {
    setTkShipmentId(s?.id || '');
    setTkSubject(s ? `Question regarding ${s.trackingNumber}` : '');
    setTkCat('TRACKING');
    setTkMsg('');
    setTicketModal(true);
  };

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/support', {
        shipmentId: tkShipmentId || null,
        subject: tkSubject,
        category: tkCat,
        message: tkMsg,
      });
      setTicketModal(false);
      setTkSubject('');
      setTkMsg('');
      setTkShipmentId('');
      setTab('support');
      setSuccess('Inquiry sent to Bainz Operations Support.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send inquiry.');
    }
  };

  const openBalance = invoices.reduce((s, i) => s + Number(i.balanceDue || 0), 0);
  const totalInvoiced = invoices.reduce((s, i) => s + Number(i.totalAmount || 0), 0);
  const settledPct = totalInvoiced > 0 ? Math.max(0, Math.min(100, Math.round(((totalInvoiced - openBalance) / totalInvoiced) * 100))) : 100;
  const activeCount = shipments.filter((s) => s.status !== 'DELIVERED').length;

  const mapPoints = shipments.map((s) => ({
    id: s.id,
    trackingNumber: s.trackingNumber,
    originCity: s.originCity,
    destCity: s.destCity,
    status: s.status,
  }));

  const dockItems = [
    { id: 'shipments', label: 'Shipments', icon: Package },
    { id: 'quotations', label: 'Quotes', icon: FileText },
    { id: 'invoices', label: 'Invoices', icon: Receipt },
    { id: 'support', label: 'Support', icon: MessageSquare },
  ] as const;

  return (
    <>
      <PortalShell
        companyName={branding.companyName}
        logoUrl={branding.logoUrl}
        portalLabel="Customer Portal"
        userName={user?.customerName || user?.name}
        items={dockItems}
        activeId={tab}
        onSelect={(id) => setTab(id as typeof tab)}
        primaryAction={{ label: 'Book Cargo', icon: Plus, onClick: () => setBookModal(true) }}
        workspaceSwitcher={<WorkspaceSwitcher variant="light" />}
      >
        <PiloTabHero
          title={`${getTimeGreeting()}, ${user?.customerName || user?.name}`}
          subtitle="Today's cargo & bookings"
          mapPoints={shipments.length > 0 ? mapPoints : undefined}
          focusCta={{
            label: 'Request Quote',
            onClick: () => setQuoteModal(true),
          }}
          primaryAction={{
            title: 'Book cargo',
            subtitle: 'Submit shipment details & get tracking immediately',
            onClick: () => setBookModal(true),
          }}
          leftMetric={{
            value: activeCount,
            label: 'Active Shipments',
            subtext: `${shipments.length} total bookings`,
          }}
          rightMetric={{
            value: formatUgx(openBalance),
            label: 'Balance Due',
            subtext: `${invoices.length} invoice(s) · ${settledPct}% paid`,
            progressPct: settledPct,
          }}
          tabs={[
            { id: 'shipments', label: 'Shipments', icon: Package, badge: shipments.length },
            { id: 'quotations', label: 'Quotes', icon: FileText, badge: quotations.length },
            { id: 'invoices', label: 'Invoices', icon: Receipt, badge: invoices.length },
            { id: 'support', label: 'Support', icon: MessageSquare, badge: tickets.length },
          ]}
          activeTab={tab}
          onTabChange={(id) => setTab(id as typeof tab)}
        />

        <AlertBanner type="error" message={error} onClose={() => setError(null)} />
        <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

        {tab === 'shipments' && (
          <SectionCard
            title="My Shipments"
            action={
              <SearchBar
                value={quickTrack}
                onChange={setQuickTrack}
                onSubmit={() => {
                  if (quickTrack.trim()) navigate(`/track?code=${encodeURIComponent(quickTrack.trim().toUpperCase())}`);
                }}
                placeholder="Track code..."
                ariaLabel="Quick track shipment code"
                size="sm"
                mono
                submitLabel="Track"
                submitVariant="dark"
                className="w-[min(86vw,320px)] sm:w-72"
              />
            }
            noPadding
          >
            {shipments.length === 0 ? (
              <EmptyState
                title="No shipments yet"
                description="Submit a cargo booking or request a freight quotation above."
                action={<Button variant="accent" onClick={() => setBookModal(true)}><Package size={14} /> Book First Shipment</Button>}
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {shipments.map((s) => {
                  const st = SHIPMENT_STATUS_META[s.status] || { label: s.status, tone: 'neutral' as const };
                  const stageIdx = getCustomerStageIndex(s.status, s.customsStatus);
                  return (
                    <div key={s.id} className="p-4 sm:p-6 space-y-3 hover:bg-[#F3F6FA]/60 transition-colors">
                      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-bold text-sm text-[#0B1A2E]">{s.trackingNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span>{s.shipmentMode}</span>
                            <span aria-hidden="true">·</span>
                            <span>Booked {formatDate(s.bookingDate)}</span>
                          </div>
                          <p className="text-sm font-semibold text-[#0B1A2E] mt-1">
                            {s.originCity} ({s.originCountry}) → {s.destCity} ({s.destCountry})
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5">{s.cargoDescription}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <StatusText label={st.label} tone={st.tone} />
                          <Button size="sm" onClick={() => openShipmentDetail(s.id)}>
                            Details &amp; Docs
                          </Button>
                        </div>
                      </div>

                      {/* Simplified 4-Step Visual Progress Tracker */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                        {CUSTOMER_STAGES.map((label, idx) => {
                          const done = s.status === 'DELIVERED' ? true : idx < stageIdx;
                          const current = s.status !== 'DELIVERED' && idx === stageIdx;
                          return (
                            <div key={label} className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full ${
                                  done ? 'bg-emerald-600' : current ? 'bg-[#0B1A2E]' : 'bg-slate-200'
                                }`}
                              />
                              <p
                                className={`text-[11px] font-medium truncate ${
                                  done
                                    ? 'text-emerald-700'
                                    : current
                                      ? 'text-[#0B1A2E] font-semibold'
                                      : 'text-slate-400'
                                }`}
                              >
                                {label}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'quotations' && (
          <SectionCard
            title="Freight Quotations"
            action={<Button size="sm" variant="accent" onClick={() => setQuoteModal(true)}><Plus size={13} /> Request Quote</Button>}
            noPadding
          >
            {quotations.length === 0 ? (
              <EmptyState title="No quotations yet" description="Request a freight quotation for domestic, regional, or international cargo." />
            ) : (
              <div className="divide-y divide-slate-100">
                {quotations.map((q) => {
                  const st = FINANCIAL_STATUS_META[q.status] || { label: q.status, tone: 'neutral' as const };
                  return (
                    <div key={q.id} className="p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div>
                        <p className="font-mono font-bold text-[#0B1A2E]">
                          {q.quoteNumber} · {q.originCity} → {q.destCity} ({q.shipmentMode})
                        </p>
                        <p className="text-slate-600 mt-0.5">{q.cargoDescription}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono font-semibold text-[#0B1A2E]">
                          {q.totalAmount > 0 ? formatMoney(q.totalAmount, q.currency) : 'Pending Pricing'}
                        </span>
                        <StatusText label={st.label} tone={st.tone} />
                        {q.status === 'SENT' && (
                          <div className="flex items-center gap-2">
                            <Button size="sm" variant="accent" onClick={() => handleQuoteDecision(q.id, 'ACCEPTED')}>
                              <CheckCircle2 size={13} /> Accept Quote
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => handleQuoteDecision(q.id, 'REJECTED')}>
                              <XCircle size={13} /> Decline
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'invoices' && (
          <SectionCard title="My Invoices & Payment Status" noPadding>
            {invoices.length === 0 ? (
              <EmptyState title="No invoices issued yet" description="Invoices issued by Bainz Finance will appear here." />
            ) : (
              <div className="divide-y divide-slate-100">
                {invoices.map((inv) => {
                  const st = FINANCIAL_STATUS_META[inv.status] || { label: inv.status, tone: 'neutral' as const };
                  return (
                    <div key={inv.id} className="p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div>
                        <p className="font-mono font-bold text-[#0B1A2E] flex items-center gap-1.5">
                          <Receipt size={14} className="text-[#0B1A2E]" /> {inv.invoiceNumber}
                        </p>
                        <p className="text-slate-500 font-mono mt-0.5">
                          Shipment {inv.trackingNumber} · Issued {formatDate(inv.invoiceDate)}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 font-mono">
                        <div className="text-right">
                          <p className="font-semibold text-[#0B1A2E]">Total: {formatMoney(inv.totalAmount, inv.currency)}</p>
                          <p className={inv.balanceDue > 0 ? 'text-amber-700 font-semibold' : 'text-emerald-700'}>
                            Balance: {formatMoney(inv.balanceDue, inv.currency)}
                          </p>
                        </div>
                        <StatusText label={st.label} tone={st.tone} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'support' && (
          <SectionCard
            title="Contact Bainz Operations & Support"
            action={
              <Button size="sm" variant="accent" onClick={() => openHelpForShipment()}>
                <MessageSquare size={13} /> New Inquiry
              </Button>
            }
            noPadding
          >
            {tickets.length === 0 ? (
              <EmptyState title="No inquiries submitted" description="Open a support inquiry for tracking assistance, customs documents, or billing questions." />
            ) : (
              <div className="divide-y divide-slate-100">
                {tickets.map((t) => {
                  const st = FINANCIAL_STATUS_META[t.status] || { label: t.status, tone: 'neutral' as const };
                  return (
                    <div key={t.id} className="p-5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[#0B1A2E]">
                          <span className="font-mono">{t.ticketNumber}</span> · {t.subject}
                        </p>
                        <StatusText label={st.label} tone={st.tone} />
                      </div>
                      <p className="text-slate-600">{t.message}</p>
                      {t.resolutionNotes && (
                        <p className="text-emerald-900 bg-emerald-50 p-3 rounded-2xl mt-2">Bainz Response: {t.resolutionNotes}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}
      </PortalShell>

      {/* Shipment Detail & Authorized Documents Modal */}
      <Modal
        open={Boolean(selectedDetail)}
        onClose={() => setSelectedDetail(null)}
        title={`Shipment ${String(selectedDetail?.shipment.trackingNumber || '')}`}
        subtitle={`${String(selectedDetail?.shipment.originCity || '')} → ${String(selectedDetail?.shipment.destCity || '')}`}
        wide
      >
        {selectedDetail && (
          <div className="space-y-5 text-xs">
            <div>
              <p className="font-semibold text-[#0B1A2E] mb-2">Journey Stages</p>
              <div className="space-y-2">
                {selectedDetail.legs.map((l) => {
                  const lm = LEG_STATUS_META[l.status] || { label: l.status, tone: 'neutral' as const };
                  return (
                    <div key={l.id} className="p-3 rounded-2xl border border-slate-200 flex items-center justify-between">
                      <span>
                        <strong className="font-mono">
                          Leg {l.legSequence} ({l.transportMode}):
                        </strong>{' '}
                        {l.originLocation} → {l.destLocation}
                      </span>
                      <StatusText label={lm.label} tone={lm.tone} />
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="font-semibold text-[#0B1A2E] mb-2">Authorized Cargo Documents</p>
              {selectedDetail.documents.length === 0 ? (
                <p className="text-slate-500">No documents released yet.</p>
              ) : (
                <div className="space-y-2">
                  {selectedDetail.documents.map((d) => (
                    <div key={d.id} className="p-3 rounded-2xl border border-slate-200 flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2">
                        <FileText size={14} className="text-[#0B1A2E]" /> {d.title} ({DOCUMENT_TYPE_LABELS[d.docType] || d.docType})
                      </span>
                      <Button size="sm" variant="secondary" onClick={() => downloadDoc(String(selectedDetail.shipment.id), d.id, d.originalName)}>
                        <Download size={12} /> Download
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="font-semibold text-slate-900 mb-2">Milestone History</p>
              <div className="space-y-2">
                {selectedDetail.trackingEvents.map((ev) => (
                  <div key={ev.id} className="p-2.5 rounded bg-slate-50 border border-slate-200">
                    <p className="font-semibold text-slate-900">
                      {ev.location} · <span className="font-mono text-slate-500">{formatDateTime(ev.recordedAt)}</span>
                    </p>
                    {ev.notes && <p className="text-slate-600 mt-0.5">{ev.notes}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Request Quote / Book Cargo Shared Modal */}
      <Modal
        open={quoteModal || bookModal}
        onClose={() => {
          setQuoteModal(false);
          setBookModal(false);
        }}
        title={quoteModal ? 'Request Freight Quotation' : 'Submit Cargo Booking'}
      >
        <form onSubmit={quoteModal ? handleRequestQuote : handleCreateBooking} className="space-y-4">
          {routes.length > 0 && (
            <FormField label="Quick Corridor Preset (Optional)">
              <select
                className="bcl-input"
                value={selectedRouteId}
                onChange={(e) => applyRoutePreset(e.target.value)}
              >
                <option value="">Custom route (enter below)...</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Transport Mode">
              <select className="bcl-input" value={mode} onChange={(e) => setMode(e.target.value)}>
                {SHIPMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Shipment Scope">
              <select className="bcl-input" value={scope} onChange={(e) => setScope(e.target.value)}>
                {CARGO_SCOPES.map((sc) => (
                  <option key={sc} value={sc}>
                    {sc.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Origin City" required>
              <input className="bcl-input" value={originCity} onChange={(e) => setOriginCity(e.target.value)} required />
            </FormField>
            <FormField label="Origin Country" required>
              <input className="bcl-input" value={originCountry} onChange={(e) => setOriginCountry(e.target.value)} required />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Destination City" required>
              <input className="bcl-input" value={destCity} onChange={(e) => setDestCity(e.target.value)} required />
            </FormField>
            <FormField label="Destination Country" required>
              <input className="bcl-input" value={destCountry} onChange={(e) => setDestCountry(e.target.value)} required />
            </FormField>
          </div>
          <FormField label="Delivery Address">
            <input
              className="bcl-input"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Warehouse / Plot / Industrial Area"
            />
          </FormField>
          <FormField label="Cargo Description" required>
            <input
              className="bcl-input"
              value={cargoDesc}
              onChange={(e) => setCargoDesc(e.target.value)}
              placeholder="Describe goods, packaging, and special handling..."
              required
            />
          </FormField>
          <FormField label="Estimated Weight (kg)">
            <input type="number" className="bcl-input font-mono" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setQuoteModal(false);
                setBookModal(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit">{quoteModal ? 'Submit Quote Request' : 'Submit Cargo Booking'}</Button>
          </div>
        </form>
      </Modal>

      {/* Support Ticket Modal */}
      <Modal open={ticketModal} onClose={() => setTicketModal(false)} title="Contact Bainz Operations Support">
        <form onSubmit={handleCreateTicket} className="space-y-4">
          <FormField label="Related Shipment (Optional)">
            <select className="bcl-input" value={tkShipmentId} onChange={(e) => setTkShipmentId(e.target.value)}>
              <option value="">General Inquiry</option>
              {shipments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.trackingNumber} — {s.originCity} → {s.destCity}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Subject" required>
            <input className="bcl-input" value={tkSubject} onChange={(e) => setTkSubject(e.target.value)} required />
          </FormField>
          <FormField label="Category">
            <select className="bcl-input" value={tkCat} onChange={(e) => setTkCat(e.target.value)}>
              <option value="TRACKING">Tracking Update</option>
              <option value="CUSTOMS">Customs Documentation</option>
              <option value="BILLING">Billing &amp; Invoices</option>
              <option value="QUOTATION">Quotation Inquiry</option>
              <option value="COMPLAINT">Service Complaint</option>
              <option value="GENERAL">General</option>
            </select>
          </FormField>
          <FormField label="Message" required>
            <textarea className="bcl-input min-h-[100px]" value={tkMsg} onChange={(e) => setTkMsg(e.target.value)} required />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTicketModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Send Inquiry</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
