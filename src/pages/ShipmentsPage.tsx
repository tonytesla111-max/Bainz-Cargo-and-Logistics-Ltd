import { ExternalLink, Plus, Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertBanner,
  Button,
  EmptyState,
  FormField,
  Modal,
  PageHeader,
  SectionCard,
  SkeletonTable,
  StatusText,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import {
  ALL_SHIPMENT_STATUSES,
  CUSTOMS_STATUS_META,
  formatDateEAT,
  formatMoney,
  formatWeight,
  SHIPMENT_STATUS_META,
} from '../lib/format';

interface ShipmentRow {
  id: string;
  shipmentNumber: string;
  trackingNumber: string;
  shipperName: string;
  consigneeName?: string | null;
  cargoScope: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  borderPost?: string | null;
  customsStatus: string;
  waybillNo?: string | null;
  weightKg?: number | null;
  weightUnit: string;
  freightAmount?: number | null;
  currency: string;
  loadingDate: string;
  expectedDelivery?: string | null;
  status: string;
  vehicleReg?: string | null;
  driverName?: string | null;
  eventCount: number;
  documentCount: number;
}

interface MasterOption {
  id: string;
  name?: string;
  registrationNo?: string;
  originCity?: string;
  originCountry?: string;
  destCity?: string;
  destCountry?: string;
  borderPosts?: string | null;
  isCrossBorder?: number;
}

export default function ShipmentsPage() {
  const { canOperate } = useAuth();
  const navigate = useNavigate();

  const [shipments, setShipments] = useState<ShipmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [scopeFilter, setScopeFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [companies, setCompanies] = useState<MasterOption[]>([]);
  const [routes, setRoutes] = useState<MasterOption[]>([]);
  const [vehicles, setVehicles] = useState<MasterOption[]>([]);
  const [drivers, setDrivers] = useState<MasterOption[]>([]);
  const [goods, setGoods] = useState<MasterOption[]>([]);

  const [form, setForm] = useState({
    shipperCompanyId: '',
    consigneeName: '',
    consigneePhone: '+256 ',
    routeId: '',
    vehicleId: '',
    driverId: '',
    goodsTypeId: '',
    cargoScope: 'DOMESTIC',
    originCity: 'Kampala',
    originCountry: 'Uganda',
    destCity: '',
    destCountry: 'Uganda',
    borderPost: '',
    customsStatus: 'NOT_REQUIRED',
    waybillNo: '',
    weightKg: '',
    weightUnit: 'kg',
    quantity: '1',
    freightAmount: '',
    currency: 'UGX',
    loadingDate: new Date().toISOString().slice(0, 10),
    expectedDelivery: '',
    notes: '',
  });

  const loadShipments = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      if (scopeFilter) qs.set('scope', scopeFilter);
      const res = await api.get<{ data: ShipmentRow[] }>(`/shipments?${qs.toString()}`);
      setShipments(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load shipments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(loadShipments, 200);
    return () => clearTimeout(t);
  }, [search, statusFilter, scopeFilter]);

  const openBookingModal = async () => {
    setCreateOpen(true);
    try {
      const [co, rt, fl, dr, gd] = await Promise.all([
        api.get<{ data: MasterOption[] }>('/companies'),
        api.get<{ data: MasterOption[] }>('/routes'),
        api.get<{ data: MasterOption[] }>('/fleet'),
        api.get<{ data: MasterOption[] }>('/drivers'),
        api.get<{ data: MasterOption[] }>('/goods'),
      ]);
      setCompanies(co.data);
      setRoutes(rt.data);
      setVehicles(fl.data);
      setDrivers(dr.data);
      setGoods(gd.data);
    } catch {
      // ignore
    }
  };

  const handleRouteSelect = (routeId: string) => {
    const chosen = routes.find((r) => r.id === routeId);
    if (!chosen) {
      setForm((f) => ({ ...f, routeId }));
      return;
    }
    const crossBorder = Boolean(chosen.isCrossBorder);
    setForm((f) => ({
      ...f,
      routeId,
      originCity: chosen.originCity || f.originCity,
      originCountry: chosen.originCountry || f.originCountry,
      destCity: chosen.destCity || f.destCity,
      destCountry: chosen.destCountry || f.destCountry,
      borderPost: chosen.borderPosts || '',
      cargoScope: crossBorder ? 'CROSS_BORDER' : 'DOMESTIC',
      customsStatus: crossBorder ? 'DOCUMENTS_PENDING' : 'NOT_REQUIRED',
    }));
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.post<{ id: string }>('/shipments', {
        ...form,
        consigneePhone: form.consigneePhone.trim() === '+256' ? null : form.consigneePhone.trim(),
        weightKg: form.weightKg ? Number(form.weightKg) : null,
        quantity: Number(form.quantity || 1),
        freightAmount: form.freightAmount ? Number(form.freightAmount) : null,
        routeId: form.routeId || null,
        vehicleId: form.vehicleId || null,
        driverId: form.driverId || null,
        goodsTypeId: form.goodsTypeId || null,
        expectedDelivery: form.expectedDelivery || null,
      });
      setCreateOpen(false);
      navigate(`/shipments/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create cargo booking');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shipments & Dispatch"
        subtitle="Cargo bookings, East African corridor dispatches, border clearance, and unique customer tracking"
        action={
          canOperate() && (
            <Button onClick={openBookingModal}>
              <Plus size={15} /> New Cargo Booking
            </Button>
          )
        }
      />

      {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tracking #, shipment #, city, or client..."
            className="bcl-input pl-9"
          />
        </div>

        <select
          className="bcl-input w-52"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by shipment status"
        >
          <option value="">All 12 Statuses</option>
          {ALL_SHIPMENT_STATUSES.map((st) => (
            <option key={st} value={st}>
              {SHIPMENT_STATUS_META[st].label}
            </option>
          ))}
        </select>

        <select
          className="bcl-input w-44"
          value={scopeFilter}
          onChange={(e) => setScopeFilter(e.target.value)}
          aria-label="Filter by cargo scope"
        >
          <option value="">All Scopes</option>
          <option value="DOMESTIC">Domestic (Uganda)</option>
          <option value="CROSS_BORDER">Cross-Border (EAC)</option>
          <option value="INTERNATIONAL">International</option>
        </select>
      </div>

      {/* Shipments Table */}
      <SectionCard noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Tracking &amp; Ref</th>
                <th className="px-4 py-3">Shipper / Consignee</th>
                <th className="px-4 py-3">Corridor &amp; Customs</th>
                <th className="px-4 py-3">Fleet / Driver</th>
                <th className="px-4 py-3">Weight</th>
                <th className="px-4 py-3 text-right">Freight</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            {loading ? (
              <SkeletonTable rows={6} cols={8} />
            ) : shipments.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan={8}>
                    <EmptyState
                      title="No shipments match your filters"
                      description="Register a new cargo booking or adjust your status and corridor filters."
                      action={
                        canOperate() && (
                          <Button onClick={openBookingModal}>
                            <Plus size={15} /> Create First Booking
                          </Button>
                        )
                      }
                    />
                  </td>
                </tr>
              </tbody>
            ) : (
              <tbody className="divide-y divide-slate-100">
                {shipments.map((sh) => {
                  const statusMeta = SHIPMENT_STATUS_META[sh.status] || { label: sh.status, tone: 'neutral' as const };
                  const customsMeta = CUSTOMS_STATUS_META[sh.customsStatus];
                  return (
                    <tr key={sh.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <Link
                          to={`/shipments/${sh.id}`}
                          className="font-mono text-xs font-semibold text-[#0F2942] hover:underline block"
                        >
                          {sh.trackingNumber}
                        </Link>
                        <span className="font-mono text-[11px] text-slate-500">{sh.shipmentNumber}</span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{sh.shipperName}</p>
                        {sh.consigneeName && <p className="text-xs text-slate-500">To: {sh.consigneeName}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-800">
                          {sh.originCity} → {sh.destCity}
                        </p>
                        <p className="text-xs text-slate-500">
                          {sh.cargoScope.replace(/_/g, ' ')}
                          {sh.borderPost ? ` · Border: ${sh.borderPost}` : ''}
                          {customsMeta && sh.cargoScope !== 'DOMESTIC' ? ` · ${customsMeta.label}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <p className="font-mono font-medium text-slate-800">{sh.vehicleReg || 'Unassigned'}</p>
                        <p>{sh.driverName || 'No driver assigned'}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {formatWeight(sh.weightKg, sh.weightUnit)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right font-medium text-slate-900">
                        <div>{sh.freightAmount ? formatMoney(sh.freightAmount, sh.currency) : '—'}</div>
                        <div className="text-[11px] text-slate-500">{formatDateEAT(sh.loadingDate)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusText label={statusMeta.label} tone={statusMeta.tone} />
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {sh.eventCount} events · {sh.documentCount} docs
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            to={`/shipments/${sh.id}`}
                            className="text-xs font-medium text-[#0F2942] hover:underline"
                          >
                            Manage
                          </Link>
                          <Link
                            to={`/track/${sh.trackingNumber}`}
                            title="Open Public Tracking View"
                            className="text-slate-400 hover:text-[#0F2942]"
                          >
                            <ExternalLink size={13} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            )}
          </table>
        </div>
      </SectionCard>

      {/* New Cargo Booking Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register Cargo Booking"
        subtitle="Generates a unique customer tracking number automatically"
        wide
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Shipper / Client Company" required>
              <select
                className="bcl-input"
                value={form.shipperCompanyId}
                onChange={(e) => setForm((f) => ({ ...f, shipperCompanyId: e.target.value }))}
                required
              >
                <option value="">Select client...</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Standard East Africa Corridor">
              <select
                className="bcl-input"
                value={form.routeId}
                onChange={(e) => handleRouteSelect(e.target.value)}
              >
                <option value="">Custom origin / destination</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Origin City" required>
              <input
                className="bcl-input"
                value={form.originCity}
                onChange={(e) => setForm((f) => ({ ...f, originCity: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Origin Country" required>
              <input
                className="bcl-input"
                value={form.originCountry}
                onChange={(e) => setForm((f) => ({ ...f, originCountry: e.target.value }))}
                required
              />
            </FormField>

            <FormField label="Destination City" required>
              <input
                className="bcl-input"
                value={form.destCity}
                onChange={(e) => setForm((f) => ({ ...f, destCity: e.target.value }))}
                placeholder="e.g. Kampala, Kigali, Juba"
                required
              />
            </FormField>
            <FormField label="Destination Country" required>
              <input
                className="bcl-input"
                value={form.destCountry}
                onChange={(e) => setForm((f) => ({ ...f, destCountry: e.target.value }))}
                required
              />
            </FormField>

            <FormField label="Cargo Scope" required>
              <select
                className="bcl-input"
                value={form.cargoScope}
                onChange={(e) => setForm((f) => ({ ...f, cargoScope: e.target.value }))}
              >
                <option value="DOMESTIC">Domestic (Uganda)</option>
                <option value="CROSS_BORDER">Cross-Border (East Africa)</option>
                <option value="INTERNATIONAL">International (Air / Sea)</option>
              </select>
            </FormField>

            <FormField label="Border Post / Port">
              <input
                className="bcl-input"
                value={form.borderPost}
                onChange={(e) => setForm((f) => ({ ...f, borderPost: e.target.value }))}
                placeholder="Malaba, Busia, Katuna, Elegu, Entebbe"
              />
            </FormField>

            <FormField label="Consignee Name">
              <input
                className="bcl-input"
                value={form.consigneeName}
                onChange={(e) => setForm((f) => ({ ...f, consigneeName: e.target.value }))}
                placeholder="Receiving business or individual"
              />
            </FormField>
            <FormField label="Consignee Telephone">
              <input
                className="bcl-input font-mono"
                value={form.consigneePhone}
                onChange={(e) => setForm((f) => ({ ...f, consigneePhone: e.target.value }))}
              />
            </FormField>

            <FormField label="Assigned Vehicle">
              <select
                className="bcl-input"
                value={form.vehicleId}
                onChange={(e) => setForm((f) => ({ ...f, vehicleId: e.target.value }))}
              >
                <option value="">Assign later at dispatch</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registrationNo}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Assigned Driver">
              <select
                className="bcl-input"
                value={form.driverId}
                onChange={(e) => setForm((f) => ({ ...f, driverId: e.target.value }))}
              >
                <option value="">Assign later at dispatch</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Cargo Category">
              <select
                className="bcl-input"
                value={form.goodsTypeId}
                onChange={(e) => setForm((f) => ({ ...f, goodsTypeId: e.target.value }))}
              >
                <option value="">Select cargo type...</option>
                {goods.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Waybill / Consignment Note #">
              <input
                className="bcl-input font-mono"
                value={form.waybillNo}
                onChange={(e) => setForm((f) => ({ ...f, waybillNo: e.target.value }))}
                placeholder="WB-2026-0001"
              />
            </FormField>

            <FormField label="Weight (kg)">
              <input
                type="number"
                step="0.1"
                className="bcl-input font-mono"
                value={form.weightKg}
                onChange={(e) => setForm((f) => ({ ...f, weightKg: e.target.value }))}
                placeholder="15000"
              />
            </FormField>
            <FormField label="Display Weight Unit">
              <select
                className="bcl-input"
                value={form.weightUnit}
                onChange={(e) => setForm((f) => ({ ...f, weightUnit: e.target.value }))}
              >
                <option value="kg">Kilograms (kg)</option>
                <option value="tonnes">Tonnes (t)</option>
              </select>
            </FormField>

            <FormField label="Freight Amount (UGX)">
              <input
                type="number"
                className="bcl-input font-mono"
                value={form.freightAmount}
                onChange={(e) => setForm((f) => ({ ...f, freightAmount: e.target.value }))}
                placeholder="4500000"
              />
            </FormField>
            <FormField label="Loading Date" required>
              <input
                type="date"
                className="bcl-input font-mono"
                value={form.loadingDate}
                onChange={(e) => setForm((f) => ({ ...f, loadingDate: e.target.value }))}
                required
              />
            </FormField>

            <FormField label="Expected Delivery Date">
              <input
                type="date"
                className="bcl-input font-mono"
                value={form.expectedDelivery}
                onChange={(e) => setForm((f) => ({ ...f, expectedDelivery: e.target.value }))}
              />
            </FormField>
            <FormField label="Packages / Pieces">
              <input
                type="number"
                min="1"
                className="bcl-input font-mono"
                value={form.quantity}
                onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
              />
            </FormField>
          </div>

          <FormField label="Operational Instructions / Notes">
            <textarea
              className="bcl-input"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Special handling, escort, or warehouse instructions..."
            />
          </FormField>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Booking...' : 'Create Cargo Booking'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
