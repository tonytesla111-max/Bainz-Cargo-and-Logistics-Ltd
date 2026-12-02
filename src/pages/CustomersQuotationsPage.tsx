import { ArrowRightLeft, FileText, LifeBuoy, MapPin, MessageSquare, Plus, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PiloTabHero } from '../components/PiloTabHero';
import { AlertBanner, Button, EmptyState, FormField, Modal, SectionCard, StatusText } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { useRegisterTabCreateAction } from '../lib/tabAction';
import {
  CARGO_SCOPES,
  CURRENCIES,
  FINANCIAL_STATUS_META,
  formatDate,
  formatMoney,
  formatUgx,
  SHIPMENT_MODES,
} from '../lib/format';

interface CustomerRow {
  id: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  country: string;
  tin?: string | null;
  billingCurrency: string;
  shipmentCount: number;
  outstandingUgx: number;
}

interface QuotationRow {
  id: string;
  quoteNumber: string;
  customerId: string;
  customerName: string;
  shipmentMode: string;
  cargoScope: string;
  originCity: string;
  destCity: string;
  cargoDescription: string;
  freightAmount: number;
  customsHandling: number;
  handlingStorage: number;
  otherCharges: number;
  totalAmount: number;
  currency: string;
  exchangeRate: number;
  convertedAmountUgx: number;
  status: string;
  createdAt: string;
}

interface RouteRow {
  id: string;
  name: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  defaultMode: string;
  distanceKm?: number | null;
  estimatedHours?: number | null;
  borderPost?: string | null;
}

interface RateRow {
  id: string;
  routeName?: string | null;
  transportMode: string;
  vehicleType?: string | null;
  pricingModel?: string | null;
  rateAmount: number;
  currency: string;
  notes?: string | null;
}

interface TicketRow {
  id: string;
  ticketNumber: string;
  customerName: string;
  trackingNumber?: string | null;
  subject: string;
  category: string;
  message: string;
  status: string;
  resolutionNotes?: string | null;
  createdAt: string;
}

export function CustomersQuotationsPage() {
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const canEdit = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');

  const [tab, setTab] = useState<'customers' | 'quotations' | 'rates' | 'support'>('customers');
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [quotations, setQuotations] = useState<QuotationRow[]>([]);
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [rates, setRates] = useState<RateRow[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [newCustOpen, setNewCustOpen] = useState(false);
  const [newQuoteOpen, setNewQuoteOpen] = useState(false);
  const [priceQuote, setPriceQuote] = useState<QuotationRow | null>(null);
  const [resolveTicket, setResolveTicket] = useState<TicketRow | null>(null);

  // Customer form
  const [cCompany, setCCompany] = useState('');
  const [cContact, setCContact] = useState('');
  const [cPhone, setCPhone] = useState('+256');
  const [cEmail, setCEmail] = useState('');
  const [cCity, setCCity] = useState('Kampala');
  const [cCountry, setCCountry] = useState('Uganda');
  const [cTin, setCTin] = useState('');

  // Quote form
  const [qCustId, setQCustId] = useState('');
  const [qMode, setQMode] = useState('ROAD');
  const [qScope, setQScope] = useState('CROSS_BORDER');
  const [qOrigin, setQOrigin] = useState('');
  const [qDest, setQDest] = useState('');
  const [qCargo, setQCargo] = useState('');
  const [qFreight, setQFreight] = useState('');
  const [qCustoms, setQCustoms] = useState('');
  const [qHandling, setQHandling] = useState('');
  const [qCurrency, setQCurrency] = useState('UGX');
  const [qFx, setQFx] = useState('1');

  // Price requested quote
  const [pqFreight, setPqFreight] = useState('0');
  const [pqCustoms, setPqCustoms] = useState('0');
  const [pqHandling, setPqHandling] = useState('0');
  const [pqCurrency, setPqCurrency] = useState('UGX');
  const [pqFx, setPqFx] = useState('1');

  // Resolve support ticket
  const [tkStatus, setTkStatus] = useState('RESOLVED');
  const [tkNotes, setTkNotes] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [cRes, qRes, rRes, rtRes, tkRes] = await Promise.all([
        api.get<{ data: CustomerRow[] }>('/customers'),
        api.get<{ data: QuotationRow[] }>('/procurement/quotations'),
        api.get<{ data: RouteRow[] }>('/routes'),
        api.get<{ data: RateRow[] }>('/rates'),
        api.get<{ data: TicketRow[] }>('/support'),
      ]);
      setCustomers(cRes.data || []);
      setQuotations(qRes.data || []);
      setRoutes(rRes.data || []);
      setRates(rtRes.data || []);
      setTickets(tkRes.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load customer operations.');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const newAction = searchParams.get('new');
    if (!canEdit || !newAction) return;
    if (newAction === 'customer') {
      setTab('customers');
      setNewCustOpen(true);
    } else if (newAction === 'quote') {
      setTab('quotations');
      if (customers[0]?.id && !qCustId) setQCustId(customers[0].id);
      setNewQuoteOpen(true);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
  }, [canEdit, customers, qCustId, searchParams, setSearchParams]);

  useRegisterTabCreateAction(
    canEdit
      ? tab === 'customers'
        ? { label: 'Add Customer', onTrigger: () => setNewCustOpen(true) }
        : {
            label: 'Issue Quote',
            onTrigger: () => {
              if (customers[0]?.id && !qCustId) setQCustId(customers[0].id);
              setNewQuoteOpen(true);
            },
          }
      : null,
    [canEdit, tab, customers, qCustId]
  );

  const handleCreateCustomer = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/customers', {
        companyName: cCompany,
        contactPerson: cContact,
        phone: cPhone,
        email: cEmail || null,
        city: cCity,
        country: cCountry,
        tin: cTin || null,
      });
      setNewCustOpen(false);
      setCCompany('');
      setCContact('');
      setSuccess('Customer account registered.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create customer.');
    }
  };

  const handleCreateQuote = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/procurement/quotations', {
        customerId: qCustId,
        shipmentMode: qMode,
        cargoScope: qScope,
        originCity: qOrigin,
        destCity: qDest,
        cargoDescription: qCargo,
        freightAmount: Number(qFreight) || 0,
        customsHandling: Number(qCustoms) || 0,
        handlingStorage: Number(qHandling) || 0,
        currency: qCurrency,
        exchangeRate: qCurrency === 'UGX' ? 1 : Number(qFx) || 1,
      });
      setNewQuoteOpen(false);
      setQCargo('');
      setSuccess('Customer freight quotation issued and sent.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to issue quotation.');
    }
  };

  const handlePriceQuote = async (e: FormEvent) => {
    e.preventDefault();
    if (!priceQuote) return;
    setError(null);
    try {
      await api.patch(`/procurement/quotations/${priceQuote.id}`, {
        freightAmount: Number(pqFreight) || 0,
        customsHandling: Number(pqCustoms) || 0,
        handlingStorage: Number(pqHandling) || 0,
        currency: pqCurrency,
        exchangeRate: pqCurrency === 'UGX' ? 1 : Number(pqFx) || 1,
        status: 'SENT',
      });
      setPriceQuote(null);
      setSuccess('Quotation priced and sent to Customer Portal.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to price quotation.');
    }
  };

  const handleConvertQuote = async (qId: string) => {
    setError(null);
    try {
      const sh = await api.post<{ id: string; trackingNumber: string }>(`/procurement/quotations/${qId}/convert`);
      setSuccess(`Converted into live shipment ${sh.trackingNumber}.`);
      navigate(`/shipments/${sh.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to convert quotation.');
    }
  };

  const handleResolveTicket = async (e: FormEvent) => {
    e.preventDefault();
    if (!resolveTicket) return;
    setError(null);
    try {
      await api.patch(`/support/${resolveTicket.id}`, {
        status: tkStatus,
        resolutionNotes: tkNotes || null,
      });
      setResolveTicket(null);
      setTkNotes('');
      setSuccess(`Support ticket ${resolveTicket.ticketNumber} updated.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update ticket.');
    }
  };

  const totalCustBalance = customers.reduce((s, c) => s + Number(c.outstandingUgx || 0), 0);
  const pendingQuotes = quotations.filter((q) => ['REQUESTED', 'SENT'].includes(q.status)).length;
  const convertedOrAccepted = quotations.filter((q) => ['ACCEPTED', 'CONVERTED'].includes(q.status)).length;
  const quoteConversionPct = quotations.length > 0 ? Math.round((convertedOrAccepted / quotations.length) * 100) : 0;
  const openTickets = tickets.filter((t) => t.status !== 'CLOSED').length;

  return (
    <div className="space-y-4">
      <PiloTabHero
        title="Customers & Quotations"
        subtitle="Shipper accounts, freight quotes & regional corridor rates"
        primaryAction={
          canEdit
            ? tab === 'customers'
              ? {
                  title: 'Add New Customer',
                  subtitle: `${customers.length} active shipper account(s)`,
                  onClick: () => setNewCustOpen(true),
                }
              : {
                  title: 'Issue Quotation',
                  subtitle: `${pendingQuotes} active quote(s) · ${openTickets} open ticket(s)`,
                  onClick: () => {
                    setQCustId(customers[0]?.id || '');
                    setNewQuoteOpen(true);
                  },
                }
            : undefined
        }
        leftMetric={{
          value: formatUgx(totalCustBalance),
          label: 'Open Customer Balances',
          subtext: `${customers.length} active shippers`,
        }}
        rightMetric={{
          value: `${quoteConversionPct}%`,
          label: 'Quote Acceptance',
          subtext: `${convertedOrAccepted} of ${quotations.length} accepted`,
          progressPct: quoteConversionPct,
        }}
        tabs={[
          { id: 'customers', label: 'Customers', icon: Users, badge: customers.length },
          { id: 'quotations', label: 'Quotations', icon: FileText, badge: quotations.length },
          { id: 'rates', label: 'Corridors & Rates', icon: MapPin, badge: rates.length },
          { id: 'support', label: 'Support Inbox', icon: LifeBuoy, badge: tickets.length },
        ]}
        activeTab={tab}
        onTabChange={(id) => setTab(id as typeof tab)}
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      {tab === 'customers' && (
        <SectionCard
          title="Customer Directory"
          action={
            canEdit && (
              <Button size="sm" variant="secondary" onClick={() => setNewCustOpen(true)}>
                <Plus size={13} /> Add Customer
              </Button>
            )
          }
          noPadding
        >
          {customers.length === 0 ? (
            <EmptyState
              title="No customers registered yet"
              description="Add your first importer, exporter, or corporate shipper to issue quotes, book cargo, and generate invoices."
              action={
                canEdit && (
                  <Button variant="accent" size="sm" onClick={() => setNewCustOpen(true)}>
                    <Plus size={14} /> Add First Customer
                  </Button>
                )
              }
            />
          ) : (
            <>
          <div className="md:hidden divide-y divide-slate-100">
            {customers.map((c) => (
              <div key={c.id} className="p-4 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-sm text-[#0B1A2E]">{c.companyName}</p>
                  <span className={`font-mono font-semibold ${c.outstandingUgx > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {formatUgx(c.outstandingUgx)}
                  </span>
                </div>
                <p className="text-slate-700">
                  {c.contactPerson} · <span className="font-mono">{c.phone}</span>
                </p>
                <p className="text-slate-500">
                  {c.city}, {c.country} · <span className="font-mono">{c.shipmentCount} shipments</span>
                </p>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Company</th>
                  <th className="px-4 py-3 font-medium">Primary Contact</th>
                  <th className="px-4 py-3 font-medium">Location &amp; TIN</th>
                  <th className="px-4 py-3 font-medium text-right">Shipments</th>
                  <th className="px-4 py-3 font-medium text-right">Open Balance (UGX)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-sm text-slate-900">{c.companyName}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {c.contactPerson} · <span className="font-mono">{c.phone}</span>
                      {c.email && <p className="text-slate-500">{c.email}</p>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{c.city}, {c.country}{c.tin ? ` · TIN ${c.tin}` : ''}</td>
                    <td className="px-4 py-3 text-right font-mono">{c.shipmentCount}</td>
                    <td className={`px-4 py-3 text-right font-mono font-semibold ${c.outstandingUgx > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {formatUgx(c.outstandingUgx)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
            </>
          )}
        </SectionCard>
      )}

      {tab === 'quotations' && (
        <SectionCard
          title="Customer Freight Quotations"
          subtitle="Price customer portal requests and convert accepted quotes directly into bookings"
          action={
            canEdit && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setQCustId(customers[0]?.id || '');
                  setNewQuoteOpen(true);
                }}
              >
                <Plus size={13} /> Issue Quote
              </Button>
            )
          }
          noPadding
        >
          {quotations.length === 0 ? (
            <EmptyState
              title="No freight quotations yet"
              description={
                customers.length > 0
                  ? 'Prepare an itemized freight quote and convert accepted quotes into shipments with one click.'
                  : 'Register your first customer first, then issue itemized freight quotes.'
              }
              action={
                canEdit && (
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => {
                      if (customers.length === 0) {
                        setNewCustOpen(true);
                      } else {
                        setQCustId(customers[0].id);
                        setNewQuoteOpen(true);
                      }
                    }}
                  >
                    <Plus size={14} /> {customers.length === 0 ? 'Add Customer First' : 'Issue First Quote'}
                  </Button>
                )
              }
            />
          ) : (
            <>
          <div className="md:hidden divide-y divide-slate-100">
            {quotations.map((q) => {
              const st = FINANCIAL_STATUS_META[q.status] || { label: q.status, tone: 'neutral' as const };
              return (
                <div key={q.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono font-bold text-[#0B1A2E]">{q.quoteNumber}</p>
                      <p className="font-semibold text-slate-800">{q.customerName}</p>
                    </div>
                    <StatusText label={st.label} tone={st.tone} />
                  </div>
                  <p className="text-slate-600">{q.originCity} → {q.destCity} ({q.shipmentMode}) · {q.cargoDescription}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="font-mono font-semibold text-[#0B1A2E]">
                      {q.totalAmount > 0 ? formatMoney(q.totalAmount, q.currency) : 'Awaiting pricing'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {canEdit && q.status === 'REQUESTED' && (
                        <Button
                          size="sm"
                          onClick={() => {
                            setPriceQuote(q);
                            setPqFreight(String(q.freightAmount || 6500000));
                            setPqCustoms(String(q.customsHandling || 1200000));
                            setPqHandling(String(q.handlingStorage || 400000));
                            setPqCurrency(q.currency || 'UGX');
                            setPqFx(String(q.exchangeRate || 1));
                          }}
                        >
                          Price &amp; Send
                        </Button>
                      )}
                      {canEdit && ['SENT', 'ACCEPTED'].includes(q.status) && (
                        <Button size="sm" variant="secondary" onClick={() => handleConvertQuote(q.id)}>
                          <ArrowRightLeft size={13} /> Book Shipment
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Quote Ref</th>
                  <th className="px-4 py-3 font-medium">Customer &amp; Cargo</th>
                  <th className="px-4 py-3 font-medium">Corridor / Mode</th>
                  <th className="px-4 py-3 font-medium text-right">Total Quoted</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quotations.map((q) => {
                  const st = FINANCIAL_STATUS_META[q.status] || { label: q.status, tone: 'neutral' as const };
                  return (
                    <tr key={q.id}>
                      <td className="px-4 py-3 font-mono">
                        <p className="font-semibold text-slate-900">{q.quoteNumber}</p>
                        <p className="text-slate-500">{formatDate(q.createdAt)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{q.customerName}</p>
                        <p className="text-slate-600">{q.cargoDescription}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{q.originCity} → {q.destCity}</p>
                        <p className="font-mono text-slate-500">{q.shipmentMode} · {q.cargoScope}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                        {q.totalAmount > 0 ? formatMoney(q.totalAmount, q.currency) : 'Awaiting pricing'}
                      </td>
                      <td className="px-4 py-3"><StatusText label={st.label} tone={st.tone} /></td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canEdit && q.status === 'REQUESTED' && (
                            <Button
                              size="sm"
                              onClick={() => {
                                setPriceQuote(q);
                                setPqFreight(String(q.freightAmount || 6500000));
                                setPqCustoms(String(q.customsHandling || 1200000));
                                setPqHandling(String(q.handlingStorage || 400000));
                                setPqCurrency(q.currency || 'UGX');
                                setPqFx(String(q.exchangeRate || 1));
                              }}
                            >
                              Price &amp; Send
                            </Button>
                          )}
                          {canEdit && ['SENT', 'ACCEPTED'].includes(q.status) && (
                            <Button size="sm" variant="secondary" onClick={() => handleConvertQuote(q.id)}>
                              <ArrowRightLeft size={13} /> Book Shipment
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
            </>
          )}
        </SectionCard>
      )}

      {tab === 'rates' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <SectionCard title="International & Regional Corridors" noPadding>
            <div className="md:hidden divide-y divide-slate-100">
              {routes.map((r) => (
                <div key={r.id} className="p-4 space-y-1 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900">{r.name}</span>
                    <span className="font-mono font-semibold text-[#0B1A2E] shrink-0">{r.defaultMode}</span>
                  </div>
                  <p className="text-slate-600">{r.borderPost || 'Direct'}{r.distanceKm ? ` · ${r.distanceKm} km` : ''}</p>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Corridor</th>
                    <th className="px-4 py-2.5">Mode</th>
                    <th className="px-4 py-2.5">Border / Distance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {routes.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{r.name}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">{r.defaultMode}</td>
                      <td className="px-4 py-2.5 text-slate-600">{r.borderPost || 'Direct'}{r.distanceKm ? ` · ${r.distanceKm} km` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard title="Standard Freight Rate Cards" noPadding>
            <div className="md:hidden divide-y divide-slate-100">
              {rates.map((rt) => (
                <div key={rt.id} className="p-4 space-y-1 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900">{rt.routeName || 'General'}</span>
                    <span className="font-mono font-semibold text-[#0B1A2E] shrink-0">{formatMoney(rt.rateAmount, rt.currency)}</span>
                  </div>
                  <p className="text-slate-500">
                    {rt.transportMode} · {rt.vehicleType || 'Standard'}
                    {rt.pricingModel ? ` · ${rt.pricingModel}` : ''}
                  </p>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Corridor &amp; Mode</th>
                    <th className="px-4 py-2.5">Equipment</th>
                    <th className="px-4 py-2.5 text-right">Reference Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rates.map((rt) => (
                    <tr key={rt.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900">{rt.routeName || 'General'}</p>
                        <p className="text-slate-500">{rt.transportMode}{rt.pricingModel ? ` · ${rt.pricingModel}` : ''}{rt.notes ? ` · ${rt.notes}` : ''}</p>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">{rt.vehicleType || 'Standard'}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {formatMoney(rt.rateAmount, rt.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      )}

      {tab === 'support' && (
        <SectionCard title="Customer Support & Complaints Tickets" noPadding>
          <div className="divide-y divide-slate-100">
            {tickets.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No customer inquiries or complaints open.</p>
            ) : (
              tickets.map((tk) => {
                const st = FINANCIAL_STATUS_META[tk.status] || { label: tk.status, tone: 'neutral' as const };
                return (
                  <div key={tk.id} className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs">
                    <div className="space-y-1 max-w-2xl">
                      <p className="font-semibold text-slate-900 flex items-center gap-2">
                        <MessageSquare size={14} className="text-[#0B1A2E]" />
                        <span className="font-mono">{tk.ticketNumber}</span> · {tk.subject}
                      </p>
                      <p className="text-slate-500">
                        {tk.customerName} · {tk.category}{tk.trackingNumber ? ` · ${tk.trackingNumber}` : ''} · {formatDate(tk.createdAt)}
                      </p>
                      <p className="text-slate-700">{tk.message}</p>
                      {tk.resolutionNotes && <p className="text-emerald-800 bg-emerald-50 px-2.5 py-1.5 rounded">Resolution: {tk.resolutionNotes}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusText label={st.label} tone={st.tone} />
                      {canEdit && tk.status !== 'CLOSED' && (
                        <Button size="sm" variant="secondary" onClick={() => { setResolveTicket(tk); setTkStatus('RESOLVED'); setTkNotes(tk.resolutionNotes || ''); }}>
                          Respond
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </SectionCard>
      )}

      {/* New Customer Modal */}
      <Modal open={newCustOpen} onClose={() => setNewCustOpen(false)} title="Register Customer Account">
        <form onSubmit={handleCreateCustomer} className="space-y-4">
          <FormField label="Company Name" required>
            <input className="bcl-input" value={cCompany} onChange={(e) => setCCompany(e.target.value)} required />
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Contact Person" required>
              <input className="bcl-input" value={cContact} onChange={(e) => setCContact(e.target.value)} required />
            </FormField>
            <FormField label="Phone" required>
              <input className="bcl-input font-mono" value={cPhone} onChange={(e) => setCPhone(e.target.value)} required />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Email"><input type="email" className="bcl-input" value={cEmail} onChange={(e) => setCEmail(e.target.value)} /></FormField>
            <FormField label="City"><input className="bcl-input" value={cCity} onChange={(e) => setCCity(e.target.value)} /></FormField>
            <FormField label="Country"><input className="bcl-input" value={cCountry} onChange={(e) => setCCountry(e.target.value)} /></FormField>
          </div>
          <FormField label="TIN (Optional)"><input className="bcl-input font-mono" value={cTin} onChange={(e) => setCTin(e.target.value)} /></FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewCustOpen(false)}>Cancel</Button>
            <Button type="submit">Save Customer</Button>
          </div>
        </form>
      </Modal>

      {/* New Quotation Modal */}
      <Modal open={newQuoteOpen} onClose={() => setNewQuoteOpen(false)} title="Issue Freight Quotation">
        <form onSubmit={handleCreateQuote} className="space-y-4">
          <FormField label="Customer" required>
            <select className="bcl-input" value={qCustId} onChange={(e) => setQCustId(e.target.value)} required>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
            </select>
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Mode">
              <select className="bcl-input" value={qMode} onChange={(e) => setQMode(e.target.value)}>
                {SHIPMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </FormField>
            <FormField label="Scope">
              <select className="bcl-input" value={qScope} onChange={(e) => setQScope(e.target.value)}>
                {CARGO_SCOPES.map((sc) => <option key={sc} value={sc}>{sc}</option>)}
              </select>
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Origin City" required><input className="bcl-input" value={qOrigin} onChange={(e) => setQOrigin(e.target.value)} required /></FormField>
            <FormField label="Destination City" required><input className="bcl-input" value={qDest} onChange={(e) => setQDest(e.target.value)} required /></FormField>
          </div>
          <FormField label="Cargo Description" required>
            <input className="bcl-input" value={qCargo} onChange={(e) => setQCargo(e.target.value)} required />
          </FormField>
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Freight Charge"><input type="number" className="bcl-input font-mono" value={qFreight} onChange={(e) => setQFreight(e.target.value)} /></FormField>
            <FormField label="Customs Handling"><input type="number" className="bcl-input font-mono" value={qCustoms} onChange={(e) => setQCustoms(e.target.value)} /></FormField>
            <FormField label="Storage / Handling"><input type="number" className="bcl-input font-mono" value={qHandling} onChange={(e) => setQHandling(e.target.value)} /></FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Currency">
              <select className="bcl-input" value={qCurrency} onChange={(e) => setQCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="FX Rate to UGX">
              <input type="number" step="0.01" className="bcl-input font-mono" disabled={qCurrency === 'UGX'} value={qCurrency === 'UGX' ? '1' : qFx} onChange={(e) => setQFx(e.target.value)} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewQuoteOpen(false)}>Cancel</Button>
            <Button type="submit">Send Quotation</Button>
          </div>
        </form>
      </Modal>

      {/* Price Customer Request Modal */}
      <Modal open={Boolean(priceQuote)} onClose={() => setPriceQuote(null)} title={`Price Quotation Request · ${priceQuote?.quoteNumber || ''}`}>
        <form onSubmit={handlePriceQuote} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Freight Charge"><input type="number" className="bcl-input font-mono" value={pqFreight} onChange={(e) => setPqFreight(e.target.value)} /></FormField>
            <FormField label="Customs Handling"><input type="number" className="bcl-input font-mono" value={pqCustoms} onChange={(e) => setPqCustoms(e.target.value)} /></FormField>
            <FormField label="Storage / Handling"><input type="number" className="bcl-input font-mono" value={pqHandling} onChange={(e) => setPqHandling(e.target.value)} /></FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Currency">
              <select className="bcl-input" value={pqCurrency} onChange={(e) => setPqCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="FX Rate to UGX">
              <input type="number" step="0.01" className="bcl-input font-mono" disabled={pqCurrency === 'UGX'} value={pqCurrency === 'UGX' ? '1' : pqFx} onChange={(e) => setPqFx(e.target.value)} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPriceQuote(null)}>Cancel</Button>
            <Button type="submit">Send Priced Quote to Customer</Button>
          </div>
        </form>
      </Modal>

      {/* Respond to Support Ticket Modal */}
      <Modal open={Boolean(resolveTicket)} onClose={() => setResolveTicket(null)} title={`Support Ticket · ${resolveTicket?.ticketNumber || ''}`}>
        <form onSubmit={handleResolveTicket} className="space-y-4">
          <FormField label="Status">
            <select className="bcl-input" value={tkStatus} onChange={(e) => setTkStatus(e.target.value)}>
              <option value="IN_PROGRESS">IN PROGRESS</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="CLOSED">CLOSED</option>
            </select>
          </FormField>
          <FormField label="Response / Resolution Notes" required>
            <textarea className="bcl-input min-h-[90px]" value={tkNotes} onChange={(e) => setTkNotes(e.target.value)} required />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setResolveTicket(null)}>Cancel</Button>
            <Button type="submit">Update Ticket</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
