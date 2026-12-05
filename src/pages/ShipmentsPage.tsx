import { Activity, AlertTriangle, Clock, Compass, Package, Plus, Truck } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertBanner,
  Button,
  EmptyState,
  FormField,
  Modal,
  PageHeader,
  SearchBar,
  SectionCard,
  SkeletonTable,
  StatusText,
  TabBar,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import {
  CARGO_SCOPES,
  CURRENCIES,
  formatDate,
  formatDateTime,
  formatMoney,
  PAYMENT_STATUS_META,
  SHIPMENT_MODES,
  SHIPMENT_STATUS_META,
  todayIsoDate,
} from '../lib/format';
import { useRegisterTabCreateAction } from '../lib/tabAction';

interface ShipmentRow {
  id: string;
  shipmentNumber: string;
  trackingNumber: string;
  customerId: string;
  customerCode: string | null;
  customerName: string;
  goodsTypeName: string | null;
  shipmentMode: string;
  cargoScope: string;
  cargoDescription: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  transporterName: string | null;
  driverName: string | null;
  vehicleReg: string | null;
  weightKg: number | null;
  weightUnit: string;
  packageCount: number;
  agreedCustomerRevenue: number | null;
  additionalCharges: number | null;
  currency: string;
  bookingDate: string;
  deliveryDeadline: string | null;
  status: string;
  paymentStatus: string | null;
}

interface CustomerOpt {
  id: string;
  customerCode: string | null;
  companyName: string;
}

interface GoodsOpt {
  id: string;
  name: string;
}

interface TransporterOpt {
  id: string;
  businessName: string;
  verificationStatus: string;
}

interface DriverOpt {
  id: string;
  transporterId: string;
  name: string;
  vehicleReg: string | null;
}

interface ShipmentsFeed {
  upcomingDeliveries: Array<{
    id: string;
    shipmentNumber: string;
    trackingNumber: string;
    originCity: string;
    destCity: string;
    status: string;
    deliveryDeadline: string;
    customerName: string;
  }>;
  delayedAlerts: Array<{
    id: string;
    trackingNumber: string;
    originCity: string;
    destCity: string;
    status: string;
    deliveryDeadline: string | null;
    customerName: string;
    latestNote: string | null;
  }>;
  recentActivity: Array<{
    id: string;
    shipmentId: string;
    trackingNumber: string;
    previousStatus: string | null;
    status: string;
    location: string;
    notes: string | null;
    recordedAt: string;
    recordedByName: string | null;
  }>;
}

type ShipmentWorkspaceTab = 'bookings' | 'deliveries' | 'activity';

const BOOKING_STATUS_FILTERS = [
  'BOOKING_RECEIVED',
  'CARGO_COLLECTED',
  'IN_TRANSIT',
  'CUSTOMS_PROCESSING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELAYED',
  'CANCELLED',
] as const;

export function ShipmentsPage() {
  const { hasRole } = useAuth();
  const canCreate = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<ShipmentWorkspaceTab>('bookings');
  const [shipments, setShipments] = useState<ShipmentRow[]>([]);
  const [feed, setFeed] = useState<ShipmentsFeed | null>(null);
  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [goodsTypes, setGoodsTypes] = useState<GoodsOpt[]>([]);
  const [transporters, setTransporters] = useState<TransporterOpt[]>([]);
  const [drivers, setDrivers] = useState<DriverOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [modeFilter, setModeFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');

  // Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Identification
  const [customerId, setCustomerId] = useState('');
  const [bookingDate, setBookingDate] = useState(todayIsoDate());
  const [waybillOrBlNo, setWaybillOrBlNo] = useState('');

  // Cargo
  const [cargoDescription, setCargoDescription] = useState('');
  const [goodsTypeId, setGoodsTypeId] = useState('');
  const [packageCount, setPackageCount] = useState('1');
  const [weightKg, setWeightKg] = useState('');
  const [weightUnit, setWeightUnit] = useState<'kg' | 'tonnes'>('kg');
  const [volumeCbm, setVolumeCbm] = useState('');
  const [packagingInfo, setPackagingInfo] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');

  // Transport
  const [shipmentMode, setShipmentMode] = useState<string>('ROAD');
  const [cargoScope, setCargoScope] = useState<string>('CROSS_BORDER');
  const [originCity, setOriginCity] = useState('');
  const [originCountry, setOriginCountry] = useState('Kenya');
  const [destCity, setDestCity] = useState('');
  const [destCountry, setDestCountry] = useState('Uganda');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryDeadline, setDeliveryDeadline] = useState('');
  const [transporterId, setTransporterId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [vehicleReg, setVehicleReg] = useState('');

  // Financial
  const [agreedCustomerRevenue, setAgreedCustomerRevenue] = useState('');
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [currency, setCurrency] = useState('UGX');
  const [notes, setNotes] = useState('');

  const loadShipments = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (modeFilter) params.set('mode', modeFilter);
      if (paymentFilter) params.set('paymentStatus', paymentFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await api.get<{ data: ShipmentRow[] }>(`/shipments?${params.toString()}`);
      setShipments(res.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load shipments.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, modeFilter, paymentFilter, search]);

  const loadFeed = useCallback(async () => {
    if (!hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CUSTOMER')) return;
    try {
      const res = await api.get<ShipmentsFeed>('/finance/analytics/dashboard');
      setFeed(res);
    } catch {
      // Secondary corridor feed is optional if analytics endpoint is unavailable
    }
  }, [hasRole]);

  useEffect(() => {
    void loadShipments();
  }, [loadShipments]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    const canFetchCustomers = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CUSTOMER');
    const canFetchTransporters = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'TRANSPORTER_ADMIN');
    const canFetchDrivers = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN', 'DRIVER');

    Promise.all([
      canFetchCustomers ? api.get<{ data: CustomerOpt[] }>('/customers') : Promise.resolve({ data: [] as CustomerOpt[] }),
      api.get<{ data: GoodsOpt[] }>('/goods'),
      canFetchTransporters
        ? api.get<{ data: TransporterOpt[] }>('/transporters?verificationStatus=VERIFIED')
        : Promise.resolve({ data: [] as TransporterOpt[] }),
      canFetchDrivers ? api.get<{ data: DriverOpt[] }>('/drivers') : Promise.resolve({ data: [] as DriverOpt[] }),
    ])
      .then(([custRes, goodsRes, trnRes, drvRes]) => {
        setCustomers(custRes.data || []);
        setGoodsTypes(goodsRes.data || []);
        setTransporters(trnRes.data || []);
        setDrivers(drvRes.data || []);
      })
      .catch(() => {});
  }, [hasRole]);

  const resetForm = useCallback(() => {
    setCustomerId('');
    setBookingDate(todayIsoDate());
    setWaybillOrBlNo('');
    setCargoDescription('');
    setGoodsTypeId('');
    setPackageCount('1');
    setWeightKg('');
    setWeightUnit('kg');
    setVolumeCbm('');
    setPackagingInfo('');
    setSpecialInstructions('');
    setShipmentMode('ROAD');
    setCargoScope('CROSS_BORDER');
    setOriginCity('');
    setOriginCountry('Kenya');
    setDestCity('');
    setDestCountry('Uganda');
    setDeliveryAddress('');
    setDeliveryDeadline('');
    setTransporterId('');
    setDriverId('');
    setVehicleReg('');
    setAgreedCustomerRevenue('');
    setAdditionalCharges('0');
    setCurrency('UGX');
    setNotes('');
  }, []);

  const openCreateModal = useCallback(() => {
    resetForm();
    setCreateOpen(true);
  }, [resetForm]);

  useRegisterTabCreateAction(canCreate ? { label: 'New Shipment', onTrigger: openCreateModal } : null, [
    canCreate,
    openCreateModal,
  ]);

  useEffect(() => {
    if (searchParams.get('new') === '1' && canCreate) {
      openCreateModal();
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, canCreate, openCreateModal]);

  const availableDrivers = transporterId ? drivers.filter((d) => d.transporterId === transporterId) : [];

  const handleDriverChange = (nextDriverId: string) => {
    setDriverId(nextDriverId);
    const drv = drivers.find((d) => d.id === nextDriverId);
    if (drv?.vehicleReg && !vehicleReg) {
      setVehicleReg(drv.vehicleReg);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await api.post<{ shipmentNumber: string; trackingNumber: string }>('/shipments', {
        customerId,
        bookingDate: bookingDate || undefined,
        waybillOrBlNo: waybillOrBlNo || null,
        cargoDescription,
        goodsTypeId: goodsTypeId || null,
        packageCount: Number(packageCount) || 1,
        weightKg: weightKg ? Number(weightKg) : null,
        weightUnit,
        volumeCbm: volumeCbm ? Number(volumeCbm) : null,
        packagingInfo: packagingInfo || null,
        specialInstructions: specialInstructions || null,
        shipmentMode,
        cargoScope,
        originCity,
        originCountry,
        destCity,
        destCountry,
        deliveryAddress: deliveryAddress || null,
        deliveryDeadline: deliveryDeadline || null,
        transporterId: transporterId || null,
        driverId: driverId || null,
        vehicleReg: vehicleReg || null,
        agreedCustomerRevenue: Number(agreedCustomerRevenue || 0),
        additionalCharges: Number(additionalCharges || 0),
        currency,
        notes: notes || null,
      });
      setCreateOpen(false);
      setSuccess(`Shipment ${created.shipmentNumber} (${created.trackingNumber}) registered.`);
      void loadShipments();
      void loadFeed();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to register shipment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Shipments"
        subtitle={`${shipments.length} cargo booking${shipments.length === 1 ? '' : 's'} tracked across corridors`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/track">
              <Button variant="secondary">
                <Compass size={15} />
                <span>Track Code</span>
              </Button>
            </Link>
            {canCreate && (
              <Button onClick={openCreateModal}>
                <Plus size={16} />
                <span>New Shipment</span>
              </Button>
            )}
          </div>
        }
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      {/* Delayed Shipment Notice (relocated from homepage) */}
      {feed && feed.delayedAlerts.length > 0 && statusFilter !== 'DELAYED' && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-[22px] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-amber-900">
            <span className="w-7 h-7 rounded-full bg-amber-200/70 text-amber-800 flex items-center justify-center shrink-0">
              <AlertTriangle size={14} />
            </span>
            <span>
              <strong className="font-semibold">
                {feed.delayedAlerts.length} delayed shipment{feed.delayedAlerts.length === 1 ? '' : 's'}
              </strong>{' '}
              — {feed.delayedAlerts[0].trackingNumber} ({feed.delayedAlerts[0].originCity} →{' '}
              {feed.delayedAlerts[0].destCity})
              {feed.delayedAlerts.length > 1 ? ` and ${feed.delayedAlerts.length - 1} more` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setTab('bookings');
              setStatusFilter('DELAYED');
            }}
            className="font-semibold text-amber-900 hover:underline shrink-0 cursor-pointer"
          >
            Filter delayed →
          </button>
        </div>
      )}

      {/* Workspace Tabs: Cargo Bookings, Upcoming Deliveries, Recent Activity */}
      <TabBar
        activeId={tab}
        onChange={setTab}
        tabs={[
          { id: 'bookings', label: 'Cargo Bookings', icon: Package, count: shipments.length },
          { id: 'deliveries', label: 'Upcoming Deliveries', icon: Clock, count: feed?.upcomingDeliveries.length ?? 0 },
          { id: 'activity', label: 'Recent Activity', icon: Activity, count: feed?.recentActivity.length ?? 0 },
        ]}
      />

      {tab === 'bookings' && (
        <>
          {/* Search & Inline Filters */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search tracking #, customer, or city..."
              size="sm"
              className="flex-1"
            />
            <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2 lg:w-[420px] shrink-0">
              <select
                aria-label="Filter by shipment status"
                className="bcl-input h-9 py-1 px-3.5 rounded-full text-xs"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                {BOOKING_STATUS_FILTERS.map((st) => (
                  <option key={st} value={st}>
                    {SHIPMENT_STATUS_META[st]?.label || st}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by transport method"
                className="bcl-input h-9 py-1 px-3.5 rounded-full text-xs"
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
              >
                <option value="">All modes</option>
                {SHIPMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by payment status"
                className="bcl-input h-9 py-1 px-3.5 rounded-full text-xs"
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
              >
                <option value="">All payments</option>
                <option value="NO_INVOICE">Not Invoiced</option>
                <option value="UNPAID">Unpaid</option>
                <option value="PARTIALLY_PAID">Partial</option>
                <option value="PAID">Paid</option>
              </select>
            </div>
          </div>

          {/* Shipments Table & Mobile Cards */}
          <SectionCard title="Cargo Bookings" icon={Package} noPadding>
            {loading ? (
              <table className="w-full">
                <SkeletonTable rows={6} cols={5} />
              </table>
        ) : shipments.length === 0 ? (
          <EmptyState
            title="No shipments match your filters"
            description="Adjust search filters or register a new cargo booking."
            action={
              canCreate ? (
                <Button size="sm" onClick={openCreateModal}>
                  <Plus size={14} /> New Shipment
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-2.5">Tracking</th>
                    <th className="px-4 py-2.5">Customer &amp; Cargo</th>
                    <th className="px-4 py-2.5">Route</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Freight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {shipments.map((s) => {
                    const st = SHIPMENT_STATUS_META[s.status] || { label: s.status, tone: 'neutral' as const };
                    const pay = s.paymentStatus
                      ? PAYMENT_STATUS_META[s.paymentStatus] || { label: s.paymentStatus, tone: 'neutral' as const }
                      : null;
                    const totalCharge = Number(s.agreedCustomerRevenue || 0) + Number(s.additionalCharges || 0);
                    return (
                      <tr key={s.id} className="hover:bg-[#F3F6FA]/70 transition-colors">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-full bg-[#E6ECF4] text-[#0B1A2E] flex items-center justify-center shrink-0">
                              {s.shipmentMode === 'ROAD' ? <Truck size={14} /> : <Package size={14} />}
                            </span>
                            <div>
                              <Link
                                to={`/shipments/${s.id}`}
                                className="font-mono font-bold text-[#0B1A2E] hover:underline block"
                              >
                                {s.trackingNumber}
                              </Link>
                              <span className="font-mono text-[11px] text-slate-400">
                                {formatDate(s.bookingDate)}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 min-w-[180px]">
                          <p className="font-semibold text-slate-900 break-words">{s.customerName}</p>
                          <p className="text-slate-500 break-words mt-0.5">{s.cargoDescription || '—'}</p>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-800">
                            {s.originCity} → {s.destCity}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {s.shipmentMode}
                            {s.transporterName ? ` · ${s.transporterName}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusText label={st.label} tone={st.tone} />
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          <p className="font-semibold text-[#0B1A2E]">
                            {s.agreedCustomerRevenue !== null ? formatMoney(totalCharge, s.currency || 'UGX') : '—'}
                          </p>
                          {pay && <p className="text-[11px] text-slate-400">{pay.label}</p>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-100">
              {shipments.map((s) => {
                const st = SHIPMENT_STATUS_META[s.status] || { label: s.status, tone: 'neutral' as const };
                const totalCharge = Number(s.agreedCustomerRevenue || 0) + Number(s.additionalCharges || 0);
                return (
                  <Link
                    key={s.id}
                    to={`/shipments/${s.id}`}
                    className="flex items-start gap-3 p-3.5 hover:bg-[#F3F6FA]/70 transition-colors"
                  >
                    <span className="w-8 h-8 rounded-full bg-[#E6ECF4] text-[#0B1A2E] flex items-center justify-center shrink-0 mt-0.5">
                      {s.shipmentMode === 'ROAD' ? <Truck size={14} /> : <Package size={14} />}
                    </span>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#0B1A2E]">{s.trackingNumber}</span>
                        <StatusText label={st.label} tone={st.tone} />
                      </div>
                      <p className="text-xs font-semibold text-slate-900 break-words">{s.customerName}</p>
                      {s.cargoDescription && (
                        <p className="text-xs text-slate-600 break-words">{s.cargoDescription}</p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-0.5">
                        <span>
                          {s.originCity} → {s.destCity} · {s.shipmentMode}
                        </span>
                        {s.agreedCustomerRevenue !== null && (
                          <span className="font-mono font-semibold text-[#0B1A2E]">
                            {formatMoney(totalCharge, s.currency || 'UGX')}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}
          </SectionCard>
        </>
      )}

      {tab === 'deliveries' && (
        <SectionCard
          title="Upcoming Deliveries"
          subtitle="Active shipments with scheduled delivery dates"
          icon={Clock}
          noPadding
        >
          {!feed || feed.upcomingDeliveries.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="No upcoming scheduled deliveries"
              description="Set an expected delivery date on active shipments to track upcoming arrivals."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {feed.upcomingDeliveries.map((row) => {
                const st = SHIPMENT_STATUS_META[row.status] || { label: row.status, tone: 'neutral' as const };
                return (
                  <Link
                    key={row.id}
                    to={`/shipments/${row.id}`}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F3F6FA]/60 transition-colors"
                  >
                    <div className="flex items-start gap-2.5 text-xs min-w-0 flex-1">
                      <span className="w-7 h-7 rounded-full bg-[#E6ECF4] text-[#0B1A2E] flex items-center justify-center shrink-0 mt-0.5">
                        <Truck size={13} />
                      </span>
                      <div className="min-w-0 break-words">
                        <span className="font-mono font-semibold text-[#0B1A2E]">{row.trackingNumber}</span>
                        <span className="text-slate-500"> · {row.customerName} · {row.originCity} → {row.destCity}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <StatusText label={st.label} tone={st.tone} />
                      <span className="text-xs font-mono tabular-nums font-semibold text-[#0B1A2E]">
                        {formatDate(row.deliveryDeadline)}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </SectionCard>
      )}

      {tab === 'activity' && (
        <SectionCard
          title="Recent Activity"
          subtitle="Latest recorded shipment status updates and checkpoints"
          icon={Activity}
          noPadding
        >
          {!feed || feed.recentActivity.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No recent checkpoints"
              description="Recorded shipment status updates and milestones will appear here."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {feed.recentActivity.map((ev) => {
                const nextLabel = SHIPMENT_STATUS_META[ev.status]?.label || ev.status.replace(/_/g, ' ');
                const prevLabel = ev.previousStatus
                  ? SHIPMENT_STATUS_META[ev.previousStatus]?.label || ev.previousStatus.replace(/_/g, ' ')
                  : null;
                return (
                  <Link
                    key={ev.id}
                    to={`/shipments/${ev.shipmentId}`}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F3F6FA]/60 transition-colors text-xs"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span className="w-7 h-7 rounded-full bg-[#E6ECF4] text-[#0B1A2E] flex items-center justify-center shrink-0 mt-0.5">
                        <Activity size={13} />
                      </span>
                      <div className="min-w-0 break-words">
                        <span className="font-mono font-semibold text-[#0B1A2E]">{ev.trackingNumber}</span>
                        <span className="text-slate-700"> · {prevLabel ? `${prevLabel} → ${nextLabel}` : nextLabel}</span>
                        <span className="text-slate-500"> · {ev.location}</span>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                      {formatDateTime(ev.recordedAt)}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </SectionCard>
      )}

      {/* New Shipment Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register New Shipment"
        subtitle="Unique shipment reference and tracking number will be generated automatically"
        wide
      >
        <form onSubmit={handleCreate} className="space-y-5">
          {/* Identification */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
              1. Identification
            </h4>
            <div className="grid sm:grid-cols-3 gap-3">
              <FormField label="Customer" required>
                <select
                  className="bcl-input"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  required
                >
                  <option value="">Select customer...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName} {c.customerCode ? `(${c.customerCode})` : ''}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Booking Date">
                <input
                  type="date"
                  className="bcl-input font-mono"
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                />
              </FormField>
              <FormField label="Waybill / B/L Reference">
                <input
                  className="bcl-input font-mono"
                  value={waybillOrBlNo}
                  onChange={(e) => setWaybillOrBlNo(e.target.value)}
                  placeholder="Optional reference"
                />
              </FormField>
            </div>
          </div>

          {/* Cargo */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
              2. Cargo Information
            </h4>
            <div className="grid sm:grid-cols-2 gap-3">
              <FormField label="Cargo Description" required>
                <input
                  className="bcl-input"
                  value={cargoDescription}
                  onChange={(e) => setCargoDescription(e.target.value)}
                  placeholder="e.g. Agricultural machinery & spare parts"
                  required
                />
              </FormField>
              <FormField label="Cargo Category">
                <select
                  className="bcl-input"
                  value={goodsTypeId}
                  onChange={(e) => setGoodsTypeId(e.target.value)}
                >
                  <option value="">Select category (optional)</option>
                  {goodsTypes.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <FormField label="Quantity (Packages)">
                <input
                  type="number"
                  min={1}
                  className="bcl-input font-mono"
                  value={packageCount}
                  onChange={(e) => setPackageCount(e.target.value)}
                />
              </FormField>
              <FormField label="Weight">
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  className="bcl-input font-mono"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder="e.g. 12000"
                />
              </FormField>
              <FormField label="Unit">
                <select
                  className="bcl-input"
                  value={weightUnit}
                  onChange={(e) => setWeightUnit(e.target.value as 'kg' | 'tonnes')}
                >
                  <option value="kg">kg</option>
                  <option value="tonnes">tonnes</option>
                </select>
              </FormField>
              <FormField label="Volume (CBM)">
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  className="bcl-input font-mono"
                  value={volumeCbm}
                  onChange={(e) => setVolumeCbm(e.target.value)}
                  placeholder="Optional"
                />
              </FormField>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <FormField label="Packaging Information">
                <input
                  className="bcl-input"
                  value={packagingInfo}
                  onChange={(e) => setPackagingInfo(e.target.value)}
                  placeholder="e.g. Wooden crates, 14 pallets, shrink-wrapped"
                />
              </FormField>
              <FormField label="Special Handling Instructions">
                <input
                  className="bcl-input"
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  placeholder="e.g. Keep dry, forklift required on arrival"
                />
              </FormField>
            </div>
          </div>

          {/* Transport */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
              3. Transport &amp; Assignment
            </h4>
            <div className="grid sm:grid-cols-3 gap-3">
              <FormField label="Transport Method" required>
                <select
                  className="bcl-input"
                  value={shipmentMode}
                  onChange={(e) => setShipmentMode(e.target.value)}
                >
                  {SHIPMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Corridor Scope">
                <select
                  className="bcl-input"
                  value={cargoScope}
                  onChange={(e) => setCargoScope(e.target.value)}
                >
                  {CARGO_SCOPES.map((sc) => (
                    <option key={sc} value={sc}>
                      {sc.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Expected Delivery Date">
                <input
                  type="date"
                  className="bcl-input font-mono"
                  value={deliveryDeadline}
                  onChange={(e) => setDeliveryDeadline(e.target.value)}
                />
              </FormField>
            </div>
            <div className="grid sm:grid-cols-4 gap-3">
              <FormField label="Origin City" required>
                <input
                  className="bcl-input"
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  placeholder="e.g. Mombasa"
                  required
                />
              </FormField>
              <FormField label="Origin Country" required>
                <input
                  className="bcl-input"
                  value={originCountry}
                  onChange={(e) => setOriginCountry(e.target.value)}
                  required
                />
              </FormField>
              <FormField label="Destination City" required>
                <input
                  className="bcl-input"
                  value={destCity}
                  onChange={(e) => setDestCity(e.target.value)}
                  placeholder="e.g. Kampala"
                  required
                />
              </FormField>
              <FormField label="Destination Country" required>
                <input
                  className="bcl-input"
                  value={destCountry}
                  onChange={(e) => setDestCountry(e.target.value)}
                  required
                />
              </FormField>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <FormField label="Assigned Transporter (Verified)">
                <select
                  className="bcl-input"
                  value={transporterId}
                  onChange={(e) => {
                    setTransporterId(e.target.value);
                    setDriverId('');
                  }}
                >
                  <option value="">Assign later</option>
                  {transporters.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.businessName}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Assigned Driver">
                <select
                  className="bcl-input"
                  value={driverId}
                  disabled={!transporterId}
                  onChange={(e) => handleDriverChange(e.target.value)}
                >
                  <option value="">{transporterId ? 'Select driver (optional)' : 'Select transporter first'}</option>
                  {availableDrivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Vehicle Registration">
                <input
                  className="bcl-input font-mono uppercase"
                  value={vehicleReg}
                  onChange={(e) => setVehicleReg(e.target.value)}
                  placeholder="e.g. UBH 412K"
                />
              </FormField>
            </div>
            <FormField label="Final Delivery Address">
              <input
                className="bcl-input"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Warehouse / industrial park street address"
              />
            </FormField>
          </div>

          {/* Financial */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
              4. Financial Agreement
            </h4>
            <div className="grid sm:grid-cols-3 gap-3">
              <FormField label="Agreed Freight Charge">
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  className="bcl-input font-mono"
                  value={agreedCustomerRevenue}
                  onChange={(e) => setAgreedCustomerRevenue(e.target.value)}
                  placeholder="0"
                />
              </FormField>
              <FormField label="Additional Charges">
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  className="bcl-input font-mono"
                  value={additionalCharges}
                  onChange={(e) => setAdditionalCharges(e.target.value)}
                  placeholder="0"
                />
              </FormField>
              <FormField label="Currency">
                <select
                  className="bcl-input"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
            <FormField label="Internal Booking Notes">
              <textarea
                rows={2}
                className="bcl-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional operational remarks..."
              />
            </FormField>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={submitting}>
              {submitting ? 'Registering...' : 'Register Shipment'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
