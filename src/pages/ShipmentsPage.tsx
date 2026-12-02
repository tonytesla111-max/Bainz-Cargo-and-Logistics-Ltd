import { Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PiloTabHero } from '../components/PiloTabHero';
import {
  AlertBanner,
  Button,
  EmptyState,
  FormField,
  Modal,
  SearchBar,
  SectionCard,
  SkeletonTable,
  StatusText,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { useRegisterTabCreateAction } from '../lib/tabAction';
import {
  CARGO_SCOPES,
  CURRENCIES,
  CUSTOMS_STATUS_META,
  formatDate,
  formatUgx,
  LEG_MODES,
  SHIPMENT_MODES,
  SHIPMENT_STATUS_META,
} from '../lib/format';

interface ShipmentRow {
  id: string;
  shipmentNumber: string;
  trackingNumber: string;
  customerId: string;
  customerName: string;
  shipmentMode: string;
  cargoScope: string;
  cargoDescription: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  weightKg: number | null;
  weightUnit: string;
  agreedCustomerRevenue: number | null;
  convertedRevenueUgx: number | null;
  currency: string;
  bookingDate: string;
  deliveryDeadline: string | null;
  status: string;
  legCount: number;
  completedLegsCount: number;
  customsStatus: string | null;
}

interface CustomerOpt {
  id: string;
  companyName: string;
}

interface RouteOpt {
  id: string;
  name: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  defaultMode: string;
  borderPost?: string | null;
}

interface LegDraft {
  transportMode: string;
  originLocation: string;
  originCountry: string;
  destLocation: string;
  destCountry: string;
  externalCarrierName: string;
}

export function ShipmentsPage() {
  const { hasRole } = useAuth();
  const canCreate = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');
  const [searchParams, setSearchParams] = useSearchParams();

  const [shipments, setShipments] = useState<ShipmentRow[]>([]);
  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [routes, setRoutes] = useState<RouteOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('');

  // Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [routeId, setRouteId] = useState('');
  const [shipmentMode, setShipmentMode] = useState<string>('ROAD');
  const [cargoScope, setCargoScope] = useState<string>('CROSS_BORDER');
  const [cargoDescription, setCargoDescription] = useState('');
  const [originCountry, setOriginCountry] = useState('');
  const [originCity, setOriginCity] = useState('');
  const [originPortAirport, setOriginPortAirport] = useState('');
  const [transitCountries, setTransitCountries] = useState('');
  const [borderPost, setBorderPost] = useState('');
  const [destCountry, setDestCountry] = useState('');
  const [destCity, setDestCity] = useState('');
  const [destPortAirport, setDestPortAirport] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [customsClearanceLocation, setCustomsClearanceLocation] = useState('');
  const [consigneeName, setConsigneeName] = useState('');
  const [consigneePhone, setConsigneePhone] = useState('+256');
  const [waybillOrBlNo, setWaybillOrBlNo] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [volumeCbm, setVolumeCbm] = useState('');
  const [packageCount, setPackageCount] = useState('1');
  const [agreedCustomerRevenue, setAgreedCustomerRevenue] = useState('');
  const [currency, setCurrency] = useState<string>('UGX');
  const [exchangeRate, setExchangeRate] = useState('1');
  const [deliveryDeadline, setDeliveryDeadline] = useState('');
  const [legs, setLegs] = useState<LegDraft[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      if (modeFilter) qs.set('mode', modeFilter);

      const [shpRes, custRes, routeRes] = await Promise.all([
        api.get<{ data: ShipmentRow[] }>(`/shipments?${qs.toString()}`),
        canCreate ? api.get<{ data: CustomerOpt[] }>('/customers') : Promise.resolve({ data: [] }),
        api.get<{ data: RouteOpt[] }>('/routes'),
      ]);
      setShipments(shpRes.data || []);
      setCustomers(custRes.data || []);
      setRoutes(routeRes.data || []);
      if (custRes.data?.length && !customerId) {
        setCustomerId(custRes.data[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load shipments.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, modeFilter, canCreate, customerId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (canCreate && searchParams.get('new') === '1') {
      setCreateOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [canCreate, searchParams, setSearchParams]);

  useRegisterTabCreateAction(
    canCreate ? { label: 'Book Cargo', onTrigger: () => setCreateOpen(true) } : null,
    [canCreate]
  );

  const applyRoutePreset = (id: string) => {
    setRouteId(id);
    const r = routes.find((x) => x.id === id);
    if (!r) return;
    setOriginCity(r.originCity);
    setOriginCountry(r.originCountry);
    setDestCity(r.destCity);
    setDestCountry(r.destCountry);
    setShipmentMode(r.defaultMode || 'ROAD');
    setBorderPost(r.borderPost || '');
    setLegs([
      {
        transportMode: r.defaultMode === 'MULTIMODAL' ? 'SEA' : r.defaultMode || 'ROAD',
        originLocation: r.originCity,
        originCountry: r.originCountry,
        destLocation: r.destCity,
        destCountry: r.destCountry,
        externalCarrierName: '',
      },
    ]);
  };

  const addLegRow = () => {
    const prev = legs[legs.length - 1];
    setLegs([
      ...legs,
      {
        transportMode: 'ROAD',
        originLocation: prev?.destLocation || destCity,
        originCountry: prev?.destCountry || destCountry,
        destLocation: deliveryAddress || destCity,
        destCountry: destCountry,
        externalCarrierName: '',
      },
    ]);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await api.post<{ trackingNumber: string }>('/shipments', {
        customerId,
        routeId: routeId || null,
        shipmentMode,
        cargoScope,
        cargoDescription,
        originCountry,
        originCity,
        originPortAirport: originPortAirport || null,
        transitCountries: transitCountries || null,
        borderPost: borderPost || null,
        destCountry,
        destCity,
        destPortAirport: destPortAirport || null,
        deliveryAddress: deliveryAddress || null,
        customsClearanceLocation: customsClearanceLocation || null,
        consigneeName: consigneeName || null,
        consigneePhone: consigneePhone || null,
        waybillOrBlNo: waybillOrBlNo || null,
        weightKg: weightKg ? Number(weightKg) : null,
        volumeCbm: volumeCbm ? Number(volumeCbm) : null,
        packageCount: Number(packageCount) || 1,
        agreedCustomerRevenue: Number(agreedCustomerRevenue) || 0,
        currency,
        exchangeRate: currency === 'UGX' ? 1 : Number(exchangeRate) || 1,
        deliveryDeadline: deliveryDeadline || null,
        legs:
          legs.length > 0
            ? legs.map((l) => ({
                transportMode: l.transportMode,
                originLocation: l.originLocation,
                originCountry: l.originCountry,
                destLocation: l.destLocation,
                destCountry: l.destCountry,
                externalCarrierName: l.externalCarrierName || null,
              }))
            : [
                {
                  transportMode: shipmentMode === 'MULTIMODAL' ? 'ROAD' : shipmentMode,
                  originLocation: originCity,
                  originCountry,
                  destLocation: destCity,
                  destCountry,
                  externalCarrierName: null,
                },
              ],
      });
      setCreateOpen(false);
      setSuccess(`Shipment booked with tracking number ${created.trackingNumber}.`);
      setCargoDescription('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create cargo booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeShipments = shipments.filter((s) => s.status !== 'DELIVERED');
  const deliveredCount = shipments.filter((s) => s.status === 'DELIVERED').length;
  const totalBookValue = shipments.reduce((acc, s) => acc + Number(s.convertedRevenueUgx || 0), 0);
  const deliveredPct = shipments.length > 0 ? Math.round((deliveredCount / shipments.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <PiloTabHero
        title="Cargo & Shipments"
        subtitle="Multi-leg bookings, customs clearance & delivery POD"
        primaryAction={
          canCreate
            ? {
                title: 'Book new cargo',
                subtitle: 'Create shipment & generate tracking no.',
                onClick: () => setCreateOpen(true),
              }
            : {
                title: 'Track cargo status',
                subtitle: 'Open public corridor milestone & POD tracker',
                to: '/track',
              }
        }
        leftMetric={{
          value: shipments.length,
          label: 'Total Bookings',
          subtext: `${activeShipments.length} active · ${deliveredCount} delivered`,
        }}
        rightMetric={{
          value: formatUgx(totalBookValue),
          label: 'Booked Value (UGX)',
          subtext: `${deliveredPct}% completed`,
          progressPct: deliveredPct,
        }}
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      {/* Filter Bar */}
      <div className="bg-white border border-black/[0.06] rounded-3xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center gap-2.5 sm:gap-3">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search tracking, customer, or route..."
          ariaLabel="Search shipments by tracking number, customer, or route"
          size="md"
          className="flex-1"
        />
        <div className="grid grid-cols-2 sm:flex gap-2.5 shrink-0">
          <select
            aria-label="Filter by transport mode"
            className="h-[46px] w-full sm:w-auto sm:min-w-[145px] rounded-full bg-[#F3F6FA] hover:bg-[#E9EFF7] border border-black/[0.08] px-4 text-xs font-medium text-[#0B1A2E] focus:outline-none focus:bg-white focus:border-[#0B1A2E] focus:ring-[3px] focus:ring-[#FF6B00]/45 transition-all cursor-pointer"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
          >
            <option value="">All Modes</option>
            {SHIPMENT_MODES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by shipment status"
            className="h-[46px] w-full sm:w-auto sm:min-w-[175px] rounded-full bg-[#F3F6FA] hover:bg-[#E9EFF7] border border-black/[0.08] px-4 text-xs font-medium text-[#0B1A2E] focus:outline-none focus:bg-white focus:border-[#0B1A2E] focus:ring-[3px] focus:ring-[#FF6B00]/45 transition-all cursor-pointer"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            {Object.entries(SHIPMENT_STATUS_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Shipments List (Mobile Cards + Desktop Table) */}
      <SectionCard noPadding>
        {loading ? (
          <>
            <div className="md:hidden divide-y divide-slate-100">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-4 space-y-2.5 animate-pulse">
                  <div className="flex items-center justify-between gap-3">
                    <div className="h-4 w-32 bg-slate-100 rounded" />
                    <div className="h-4 w-20 bg-slate-100 rounded" />
                  </div>
                  <div className="h-3.5 w-44 bg-slate-100 rounded" />
                  <div className="h-3 w-full bg-slate-100 rounded" />
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <SkeletonTable rows={6} cols={7} />
              </table>
            </div>
          </>
        ) : shipments.length === 0 ? (
          <EmptyState
            title="No shipments match your filters"
            description="Create a new multi-leg cargo booking or adjust the search criteria above."
          />
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100">
              {shipments.map((sh) => {
                const st = SHIPMENT_STATUS_META[sh.status] || { label: sh.status, tone: 'neutral' as const };
                const cst = sh.customsStatus
                  ? CUSTOMS_STATUS_META[sh.customsStatus] || { label: sh.customsStatus, tone: 'neutral' as const }
                  : null;
                return (
                  <Link
                    key={sh.id}
                    to={`/shipments/${sh.id}`}
                    className="block p-4 space-y-2.5 hover:bg-[#F3F6FA]/70 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-sm text-[#0B1A2E] truncate">{sh.trackingNumber}</p>
                        <p className="text-[11px] font-mono text-slate-400">
                          {sh.shipmentNumber} · {formatDate(sh.bookingDate)}
                        </p>
                      </div>
                      <StatusText label={st.label} tone={st.tone} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#0B1A2E] truncate">{sh.customerName}</p>
                      <p className="text-xs text-slate-500 truncate">{sh.cargoDescription}</p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t border-slate-100">
                      <span className="text-slate-700 font-medium">
                        {sh.originCity} → {sh.destCity} · <span className="font-mono">{sh.shipmentMode}</span> ({sh.completedLegsCount}/{sh.legCount})
                      </span>
                      <span className="font-mono font-semibold text-[#0B1A2E]">
                        {sh.convertedRevenueUgx != null ? formatUgx(sh.convertedRevenueUgx) : '—'}
                      </span>
                    </div>
                    {cst && (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-500">Customs:</span>
                        <StatusText label={cst.label} tone={cst.tone} />
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-medium">Tracking / Ref</th>
                    <th className="px-4 py-3 font-medium">Customer &amp; Cargo</th>
                    <th className="px-4 py-3 font-medium">Corridor</th>
                    <th className="px-4 py-3 font-medium">Mode / Legs</th>
                    <th className="px-4 py-3 font-medium">Customs</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Agreed Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shipments.map((sh) => {
                    const st = SHIPMENT_STATUS_META[sh.status] || { label: sh.status, tone: 'neutral' as const };
                    const cst = sh.customsStatus
                      ? CUSTOMS_STATUS_META[sh.customsStatus] || { label: sh.customsStatus, tone: 'neutral' as const }
                      : null;
                    return (
                      <tr key={sh.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <Link to={`/shipments/${sh.id}`} className="font-mono font-semibold text-[#0B1A2E] hover:underline">
                            {sh.trackingNumber}
                          </Link>
                          <p className="text-[11px] font-mono text-slate-400">{sh.shipmentNumber} · {formatDate(sh.bookingDate)}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{sh.customerName}</p>
                          <p className="text-xs text-slate-500 truncate max-w-[260px]">{sh.cargoDescription}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          <p className="font-medium">
                            {sh.originCity} → {sh.destCity}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {sh.originCountry} → {sh.destCountry}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs font-mono text-slate-700">
                          <p className="font-semibold">{sh.shipmentMode}</p>
                          <p className="text-slate-500">
                            {sh.completedLegsCount}/{sh.legCount} legs done
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {cst ? <StatusText label={cst.label} tone={cst.tone} /> : <span className="text-xs text-slate-400">Domestic</span>}
                        </td>
                        <td className="px-4 py-3">
                          <StatusText label={st.label} tone={st.tone} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-medium text-slate-900">
                          {sh.convertedRevenueUgx != null ? formatUgx(sh.convertedRevenueUgx) : '—'}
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

      {/* Multi-Leg Multimodal Cargo Booking Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Multi-Leg Cargo Booking"
        subtitle="Register an international or regional shipment with ordered transport stages and customs coordination"
        wide
      >
        <form onSubmit={handleCreate} className="space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Customer" required>
              <select className="bcl-input" value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
              {customers.length === 0 && (
                <Link
                  to="/customers?new=customer"
                  onClick={() => setCreateOpen(false)}
                  className="inline-block mt-1 text-xs font-semibold text-[#0B1A2E] underline"
                >
                  No customers yet — register your first customer →
                </Link>
              )}
            </FormField>
            <FormField label="Corridor Preset (Optional)">
              <select className="bcl-input" value={routeId} onChange={(e) => applyRoutePreset(e.target.value)}>
                <option value="">Custom Origin / Destination</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <FormField label="Shipment Mode" required>
              <select className="bcl-input" value={shipmentMode} onChange={(e) => setShipmentMode(e.target.value)}>
                {SHIPMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Cargo Scope" required>
              <select className="bcl-input" value={cargoScope} onChange={(e) => setCargoScope(e.target.value)}>
                {CARGO_SCOPES.map((sc) => (
                  <option key={sc} value={sc}>
                    {sc.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Waybill / B/L / AWB No.">
              <input className="bcl-input font-mono" value={waybillOrBlNo} onChange={(e) => setWaybillOrBlNo(e.target.value)} placeholder="e.g. MAEU-889120" />
            </FormField>
          </div>

          <FormField label="Cargo Description" required>
            <input
              className="bcl-input"
              value={cargoDescription}
              onChange={(e) => setCargoDescription(e.target.value)}
              placeholder="e.g. 20ft container of solar inverters and lithium battery packs"
              required
            />
          </FormField>

          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Origin City" required>
              <input className="bcl-input" value={originCity} onChange={(e) => setOriginCity(e.target.value)} required />
            </FormField>
            <FormField label="Origin Country" required>
              <input className="bcl-input" value={originCountry} onChange={(e) => setOriginCountry(e.target.value)} required />
            </FormField>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Destination City" required>
              <input className="bcl-input" value={destCity} onChange={(e) => setDestCity(e.target.value)} required />
            </FormField>
            <FormField label="Destination Country" required>
              <input className="bcl-input" value={destCountry} onChange={(e) => setDestCountry(e.target.value)} required />
            </FormField>
          </div>

          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            <FormField label="Weight (kg)">
              <input type="number" step="0.01" className="bcl-input font-mono" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
            </FormField>
            <FormField label="Agreed Charge">
              <input type="number" step="0.01" className="bcl-input font-mono" value={agreedCustomerRevenue} onChange={(e) => setAgreedCustomerRevenue(e.target.value)} />
            </FormField>
            <FormField label="Currency">
              <select className="bcl-input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          {currency !== 'UGX' && (
            <FormField label="FX Rate to UGX">
              <input type="number" step="0.01" className="bcl-input font-mono" value={exchangeRate} onChange={(e) => setExchangeRate(e.target.value)} />
            </FormField>
          )}

          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs font-semibold text-[#0B1A2E] hover:underline"
            >
              {showAdvanced ? 'Hide advanced port, consignee & multi-leg fields' : '+ Show port, consignee & multi-leg options'}
            </button>
          </div>

          {showAdvanced && (
            <div className="space-y-4 p-4 rounded-2xl bg-[#F3F6FA] border border-black/[0.06]">
              <div className="grid sm:grid-cols-3 gap-3">
                <FormField label="Origin Port / Hub">
                  <input className="bcl-input" value={originPortAirport} onChange={(e) => setOriginPortAirport(e.target.value)} />
                </FormField>
                <FormField label="Destination Port / Hub">
                  <input className="bcl-input" value={destPortAirport} onChange={(e) => setDestPortAirport(e.target.value)} />
                </FormField>
                <FormField label="Border Post">
                  <input className="bcl-input" value={borderPost} onChange={(e) => setBorderPost(e.target.value)} />
                </FormField>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <FormField label="Customs Location">
                  <input className="bcl-input" value={customsClearanceLocation} onChange={(e) => setCustomsClearanceLocation(e.target.value)} />
                </FormField>
                <FormField label="Transit Countries">
                  <input className="bcl-input" value={transitCountries} onChange={(e) => setTransitCountries(e.target.value)} />
                </FormField>
                <FormField label="Delivery Deadline">
                  <input type="date" className="bcl-input font-mono" value={deliveryDeadline} onChange={(e) => setDeliveryDeadline(e.target.value)} />
                </FormField>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <FormField label="Delivery Address">
                  <input className="bcl-input" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} />
                </FormField>
                <FormField label="Consignee Name">
                  <input className="bcl-input" value={consigneeName} onChange={(e) => setConsigneeName(e.target.value)} />
                </FormField>
                <FormField label="Consignee Phone">
                  <input className="bcl-input font-mono" value={consigneePhone} onChange={(e) => setConsigneePhone(e.target.value)} />
                </FormField>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <FormField label="Volume (CBM)">
                  <input type="number" step="0.01" className="bcl-input font-mono" value={volumeCbm} onChange={(e) => setVolumeCbm(e.target.value)} />
                </FormField>
                <FormField label="Packages">
                  <input type="number" className="bcl-input font-mono" value={packageCount} onChange={(e) => setPackageCount(e.target.value)} />
                </FormField>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-900">Transport Legs</p>
                  <Button type="button" variant="secondary" size="sm" onClick={addLegRow}>
                    <Plus size={13} /> Add Stage
                  </Button>
                </div>
                {legs.map((leg, idx) => (
                  <div key={idx} className="p-3 rounded-md border border-slate-200 bg-white space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#0B1A2E]">Leg {idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => setLegs(legs.filter((_, i) => i !== idx))}
                        className="text-red-600 hover:text-red-800 inline-flex items-center gap-1"
                      >
                        <Trash2 size={12} /> Remove
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-5 gap-2">
                      <select
                        className="bcl-input text-xs"
                        value={leg.transportMode}
                        onChange={(e) => {
                          const next = [...legs];
                          next[idx] = { ...leg, transportMode: e.target.value };
                          setLegs(next);
                        }}
                      >
                        {LEG_MODES.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <input
                        className="bcl-input text-xs sm:col-span-2"
                        placeholder="Origin hub / port"
                        value={leg.originLocation}
                        onChange={(e) => {
                          const next = [...legs];
                          next[idx] = { ...leg, originLocation: e.target.value };
                          setLegs(next);
                        }}
                        required
                      />
                      <input
                        className="bcl-input text-xs sm:col-span-2"
                        placeholder="Destination hub / port"
                        value={leg.destLocation}
                        onChange={(e) => {
                          const next = [...legs];
                          next[idx] = { ...leg, destLocation: e.target.value };
                          setLegs(next);
                        }}
                        required
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Booking...' : 'Create Shipment & Generate Tracking No.'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
