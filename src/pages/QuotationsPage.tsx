import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertBanner,
  Button,
  EmptyState,
  FormField,
  Modal,
  PageHeader,
  SectionCard,
  StatusText,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateEAT, formatMoney, VEHICLE_TYPE_LABELS } from '../lib/format';

interface Quotation {
  id: string;
  quoteNumber: string;
  customerCompanyId: string;
  customerName: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  cargoScope: string;
  vehicleType: string;
  weightKg?: number | null;
  freightAmount: number;
  customsHandling: number;
  otherCharges: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  currency: string;
  status: string;
  validUntil?: string | null;
  createdAt: string;
}

interface FreightRate {
  id: string;
  routeId: string;
  routeName: string;
  originCity: string;
  destCity: string;
  distanceKm?: number | null;
  vehicleType: string;
  pricingModel: string;
  rateAmount: number;
  currency: string;
  notes?: string | null;
}

export default function QuotationsPage() {
  const { canOperate, canManage, settings } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'quotations' | 'rates'>('quotations');
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [rates, setRates] = useState<FreightRate[]>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string }>>([]);
  const [routes, setRoutes] = useState<Array<{ id: string; name: string; originCity: string; originCountry: string; destCity: string; destCountry: string; isCrossBorder: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [quoteModal, setQuoteModal] = useState(false);
  const [rateModal, setRateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [qForm, setQForm] = useState({
    customerCompanyId: '',
    routeId: '',
    originCity: 'Kampala',
    originCountry: 'Uganda',
    destCity: '',
    destCountry: 'Uganda',
    cargoScope: 'DOMESTIC',
    vehicleType: 'TRUCK',
    weightKg: '',
    freightAmount: '',
    customsHandling: '0',
    otherCharges: '0',
    vatRate: String(settings.defaultVatRate ?? 18),
    currency: 'UGX',
    validUntil: '',
    notes: '',
  });

  const [rForm, setRForm] = useState({
    routeId: '',
    vehicleType: 'TRUCK',
    pricingModel: 'FLAT',
    rateAmount: '',
    currency: 'UGX',
    notes: '',
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [qRes, rRes, cRes, rtRes] = await Promise.all([
        api.get<{ data: Quotation[] }>('/procurement/quotations'),
        api.get<{ data: FreightRate[] }>('/rates'),
        api.get<{ data: Array<{ id: string; name: string }> }>('/companies'),
        api.get<{ data: Array<{ id: string; name: string; originCity: string; originCountry: string; destCity: string; destCountry: string; isCrossBorder: number }> }>('/routes'),
      ]);
      setQuotations(qRes.data);
      setRates(rRes.data);
      setCompanies(cRes.data);
      setRoutes(rtRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load quotations and rate cards');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleRoutePick = (routeId: string) => {
    const chosen = routes.find((r) => r.id === routeId);
    const matchingRate = rates.find((fr) => fr.routeId === routeId && fr.vehicleType === qForm.vehicleType);
    if (!chosen) {
      setQForm((f) => ({ ...f, routeId }));
      return;
    }
    const crossBorder = Boolean(chosen.isCrossBorder);
    setQForm((f) => ({
      ...f,
      routeId,
      originCity: chosen.originCity,
      originCountry: chosen.originCountry,
      destCity: chosen.destCity,
      destCountry: chosen.destCountry,
      cargoScope: crossBorder ? 'CROSS_BORDER' : 'DOMESTIC',
      vatRate: crossBorder ? '0' : String(settings.defaultVatRate ?? 18),
      freightAmount: matchingRate ? String(matchingRate.rateAmount) : f.freightAmount,
    }));
  };

  const handleCreateQuotation = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/procurement/quotations', {
        ...qForm,
        routeId: qForm.routeId || null,
        weightKg: qForm.weightKg ? Number(qForm.weightKg) : null,
        freightAmount: Number(qForm.freightAmount),
        customsHandling: Number(qForm.customsHandling || 0),
        otherCharges: Number(qForm.otherCharges || 0),
        vatRate: Number(qForm.vatRate || 0),
        validUntil: qForm.validUntil || null,
      });
      setQuoteModal(false);
      setFeedback('Customer freight quotation created.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create quotation');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateRate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/rates', {
        ...rForm,
        rateAmount: Number(rForm.rateAmount),
      });
      setRateModal(false);
      setRForm({ routeId: '', vehicleType: 'TRUCK', pricingModel: 'FLAT', rateAmount: '', currency: 'UGX', notes: '' });
      setFeedback('Corridor freight rate card saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save rate card');
    } finally {
      setSubmitting(false);
    }
  };

  const convertToShipment = async (qId: string) => {
    try {
      const shipment = await api.post<{ id: string }>(`/procurement/quotations/${qId}/convert`);
      navigate(`/shipments/${shipment.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed');
    }
  };

  const removeRate = async (rateId: string) => {
    try {
      await api.delete(`/rates/${rateId}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove rate');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Freight Quotations & Rate Cards"
        subtitle="Manage UGX corridor pricing tables and convert approved customer quotations directly into cargo bookings"
        action={
          tab === 'quotations' ? (
            canOperate() && (
              <Button onClick={() => setQuoteModal(true)}>
                <Plus size={15} /> New Quotation
              </Button>
            )
          ) : (
            canManage() && (
              <Button onClick={() => setRateModal(true)}>
                <Plus size={15} /> Add Corridor Rate
              </Button>
            )
          )
        }
      />

      {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}
      {feedback && <AlertBanner type="success" message={feedback} onClose={() => setFeedback(null)} />}

      {/* Interactive Segmented Tab Control */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
        <button
          type="button"
          onClick={() => setTab('quotations')}
          className={`px-4 py-1.5 text-xs font-medium rounded transition-colors ${
            tab === 'quotations' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Customer Quotations ({quotations.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('rates')}
          className={`px-4 py-1.5 text-xs font-medium rounded transition-colors ${
            tab === 'rates' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          UGX Freight Rate Cards ({rates.length})
        </button>
      </div>

      {tab === 'quotations' ? (
        <SectionCard noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Quote #</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Corridor &amp; Vehicle</th>
                  <th className="px-4 py-3 text-right">Freight + Charges</th>
                  <th className="px-4 py-3 text-right">Total (incl. VAT)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-xs text-slate-500">
                      Loading quotations...
                    </td>
                  </tr>
                ) : quotations.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState
                        title="No customer freight quotations yet"
                        description="Generate a formal UGX freight quote using your East Africa corridor rate cards."
                        action={
                          canOperate() && (
                            <Button onClick={() => setQuoteModal(true)}>
                              <Plus size={15} /> Create First Quotation
                            </Button>
                          )
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  quotations.map((q) => (
                    <tr key={q.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0F2942]">
                        {q.quoteNumber}
                        <p className="text-[11px] font-normal text-slate-400">{formatDateEAT(q.createdAt)}</p>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{q.customerName}</td>
                      <td className="px-4 py-3 text-slate-700">
                        <p>
                          {q.originCity} → {q.destCity}
                        </p>
                        <p className="text-xs text-slate-500">
                          {VEHICLE_TYPE_LABELS[q.vehicleType] || q.vehicleType} · {q.cargoScope.replace(/_/g, ' ')}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right text-slate-700">
                        {formatMoney(q.freightAmount + q.customsHandling + q.otherCharges, q.currency)}
                        {q.vatRate > 0 && <p className="text-[11px] text-slate-400">VAT {q.vatRate}%</p>}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right font-semibold text-slate-900">
                        {formatMoney(q.totalAmount, q.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={q.status}
                          tone={
                            q.status === 'CONVERTED' || q.status === 'ACCEPTED'
                              ? 'success'
                              : q.status === 'REJECTED'
                                ? 'danger'
                                : 'info'
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {q.status !== 'CONVERTED' && canOperate() && (
                          <button
                            type="button"
                            onClick={() => convertToShipment(q.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F2942] hover:underline"
                          >
                            Book Shipment <ArrowRight size={12} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      ) : (
        <SectionCard noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Corridor</th>
                  <th className="px-4 py-3">Vehicle Type</th>
                  <th className="px-4 py-3">Pricing Model</th>
                  <th className="px-4 py-3 text-right">Distance</th>
                  <th className="px-4 py-3 text-right">Rate</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rates.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{r.routeName}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">{VEHICLE_TYPE_LABELS[r.vehicleType] || r.vehicleType}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{r.pricingModel.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3 font-mono text-xs text-right text-slate-600">
                      {r.distanceKm ? `${r.distanceKm} km` : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-right font-semibold text-slate-900">
                      {formatMoney(r.rateAmount, r.currency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{r.notes || '—'}</td>
                    <td className="px-4 py-3 text-right">
                      {canManage() && (
                        <button
                          type="button"
                          onClick={() => removeRate(r.id)}
                          className="p-1 text-slate-400 hover:text-red-700"
                          title="Deactivate rate"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* New Customer Quotation Modal */}
      <Modal open={quoteModal} onClose={() => setQuoteModal(false)} title="Create Customer Freight Quotation" wide>
        <form onSubmit={handleCreateQuotation} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Customer Company" required>
              <select
                className="bcl-input"
                value={qForm.customerCompanyId}
                onChange={(e) => setQForm((f) => ({ ...f, customerCompanyId: e.target.value }))}
                required
              >
                <option value="">Select customer...</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Reference Corridor">
              <select className="bcl-input" value={qForm.routeId} onChange={(e) => handleRoutePick(e.target.value)}>
                <option value="">Custom lane</option>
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
                value={qForm.originCity}
                onChange={(e) => setQForm((f) => ({ ...f, originCity: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Destination City" required>
              <input
                className="bcl-input"
                value={qForm.destCity}
                onChange={(e) => setQForm((f) => ({ ...f, destCity: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Vehicle Type">
              <select
                className="bcl-input"
                value={qForm.vehicleType}
                onChange={(e) => setQForm((f) => ({ ...f, vehicleType: e.target.value }))}
              >
                {Object.entries(VEHICLE_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Cargo Scope">
              <select
                className="bcl-input"
                value={qForm.cargoScope}
                onChange={(e) => setQForm((f) => ({ ...f, cargoScope: e.target.value }))}
              >
                <option value="DOMESTIC">Domestic (Uganda)</option>
                <option value="CROSS_BORDER">Cross-Border (EAC)</option>
                <option value="INTERNATIONAL">International</option>
              </select>
            </FormField>
            <FormField label="Freight Charge (UGX)" required>
              <input
                type="number"
                className="bcl-input font-mono"
                value={qForm.freightAmount}
                onChange={(e) => setQForm((f) => ({ ...f, freightAmount: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Customs / Border Handling (UGX)">
              <input
                type="number"
                className="bcl-input font-mono"
                value={qForm.customsHandling}
                onChange={(e) => setQForm((f) => ({ ...f, customsHandling: e.target.value }))}
              />
            </FormField>
            <FormField label="Other Charges (UGX)">
              <input
                type="number"
                className="bcl-input font-mono"
                value={qForm.otherCharges}
                onChange={(e) => setQForm((f) => ({ ...f, otherCharges: e.target.value }))}
              />
            </FormField>
            <FormField label="VAT Rate (%)" hint="0% for zero-rated cross-border transit; 18% standard domestic Uganda">
              <input
                type="number"
                step="0.5"
                className="bcl-input font-mono"
                value={qForm.vatRate}
                onChange={(e) => setQForm((f) => ({ ...f, vatRate: e.target.value }))}
              />
            </FormField>
          </div>
          <FormField label="Terms / Remarks">
            <textarea
              className="bcl-input"
              rows={2}
              value={qForm.notes}
              onChange={(e) => setQForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setQuoteModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Issue Quotation'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* New Rate Card Modal */}
      <Modal open={rateModal} onClose={() => setRateModal(false)} title="Add Corridor Freight Rate">
        <form onSubmit={handleCreateRate} className="space-y-4">
          <FormField label="Corridor Route" required>
            <select
              className="bcl-input"
              value={rForm.routeId}
              onChange={(e) => setRForm((f) => ({ ...f, routeId: e.target.value }))}
              required
            >
              <option value="">Select corridor...</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Vehicle Type">
              <select
                className="bcl-input"
                value={rForm.vehicleType}
                onChange={(e) => setRForm((f) => ({ ...f, vehicleType: e.target.value }))}
              >
                {Object.entries(VEHICLE_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Pricing Model">
              <select
                className="bcl-input"
                value={rForm.pricingModel}
                onChange={(e) => setRForm((f) => ({ ...f, pricingModel: e.target.value }))}
              >
                <option value="FLAT">Flat Lane Rate</option>
                <option value="PER_TONNE">Per Tonne</option>
                <option value="PER_KM">Per Kilometre</option>
              </select>
            </FormField>
          </div>
          <FormField label="Rate Amount (UGX)" required>
            <input
              type="number"
              className="bcl-input font-mono"
              value={rForm.rateAmount}
              onChange={(e) => setRForm((f) => ({ ...f, rateAmount: e.target.value }))}
              required
            />
          </FormField>
          <FormField label="Notes">
            <input
              className="bcl-input"
              value={rForm.notes}
              onChange={(e) => setRForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Tariff validity or loading conditions"
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setRateModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Rate Card'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
