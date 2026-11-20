import { Award, Plus } from 'lucide-react';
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

interface RfqSummary {
  id: string;
  rfqNumber: string;
  title: string;
  shipperName: string;
  originCity: string;
  destCity: string;
  vehicleType: string;
  loadingDate: string;
  basePrice?: number | null;
  currency: string;
  status: string;
  quoteCount: number;
  lowestQuote?: number | null;
}

interface RfqDetail extends RfqSummary {
  description?: string | null;
  awardedQuoteId?: string | null;
  quotes: Array<{
    id: string;
    transporterId: string;
    transporterName: string;
    amount: number;
    currency: string;
    notes?: string | null;
    status: string;
    createdAt: string;
  }>;
}

export default function RfqPage() {
  const { user, canOperate, canManage } = useAuth();
  const navigate = useNavigate();

  const [rfqs, setRfqs] = useState<RfqSummary[]>([]);
  const [selected, setSelected] = useState<RfqDetail | null>(null);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string; type: string }>>([]);
  const [routes, setRoutes] = useState<Array<{ id: string; name: string; originCity: string; originCountry: string; destCity: string; destCountry: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [bidOpen, setBidOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [rfqForm, setRfqForm] = useState({
    title: '',
    shipperCompanyId: '',
    routeId: '',
    originCity: 'Mombasa',
    originCountry: 'Kenya',
    destCity: 'Kampala',
    destCountry: 'Uganda',
    vehicleType: 'TRAILER',
    weightKg: '',
    loadingDate: new Date().toISOString().slice(0, 10),
    basePrice: '',
    description: '',
  });

  const [bidForm, setBidForm] = useState({
    transporterId: '',
    amount: '',
    notes: '',
  });

  const loadList = async () => {
    setLoading(true);
    try {
      const [rfqRes, coRes, rtRes] = await Promise.all([
        api.get<{ data: RfqSummary[] }>('/procurement/rfq'),
        api.get<{ data: Array<{ id: string; name: string; type: string }> }>('/companies'),
        api.get<{ data: Array<{ id: string; name: string; originCity: string; originCountry: string; destCity: string; destCountry: string }> }>('/routes'),
      ]);
      setRfqs(rfqRes.data);
      setCompanies(coRes.data);
      setRoutes(rtRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load RFQs');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: string) => {
    try {
      const detail = await api.get<RfqDetail>(`/procurement/rfq/${id}`);
      setSelected(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load RFQ details');
    }
  };

  useEffect(() => {
    loadList();
  }, []);

  const handleCreateRfq = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.post<{ id: string }>('/procurement/rfq', {
        ...rfqForm,
        routeId: rfqForm.routeId || null,
        weightKg: rfqForm.weightKg ? Number(rfqForm.weightKg) : null,
        basePrice: rfqForm.basePrice ? Number(rfqForm.basePrice) : null,
      });
      setCreateOpen(false);
      setFeedback('Transporter RFQ published.');
      await loadList();
      await loadDetail(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create RFQ');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitBid = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.post(`/procurement/rfq/${selected.id}/quote`, {
        transporterId: user?.role === 'TRANSPORTER' ? undefined : bidForm.transporterId,
        amount: Number(bidForm.amount),
        notes: bidForm.notes,
      });
      setBidOpen(false);
      setBidForm({ transporterId: '', amount: '', notes: '' });
      setFeedback('Transporter bid recorded. Competing transporters can continue submitting bids until awarded.');
      await Promise.all([loadList(), loadDetail(selected.id)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit bid');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAward = async (quoteId: string, createShipment: boolean) => {
    if (!selected) return;
    setError(null);
    try {
      const res = await api.post<{ shipment?: { id: string } | null }>(
        `/procurement/rfq/${selected.id}/award/${quoteId}`,
        { createShipment }
      );
      setFeedback('Transporter quote awarded successfully.');
      await loadList();
      if (res.shipment?.id) {
        navigate(`/shipments/${res.shipment.id}`);
      } else {
        await loadDetail(selected.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to award quote');
    }
  };

  const transporters = companies.filter((c) => c.type === 'TRANSPORTER' || c.type === 'BOTH');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transporter Procurement (RFQ)"
        subtitle="Collect multiple competing UGX transporter quotes, compare rates, and convert awarded contracts into shipments"
        action={
          canOperate() && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> Create RFQ
            </Button>
          )
        }
      />

      {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}
      {feedback && <AlertBanner type="success" message={feedback} onClose={() => setFeedback(null)} />}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* RFQ List */}
        <SectionCard title="Active & Historical RFQs" className="lg:col-span-3" noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">RFQ # &amp; Title</th>
                  <th className="px-4 py-3">Corridor</th>
                  <th className="px-4 py-3 text-right">Lowest Bid</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-xs text-slate-500">
                      Loading RFQs...
                    </td>
                  </tr>
                ) : rfqs.length === 0 ? (
                  <tr>
                    <td colSpan={4}>
                      <EmptyState
                        title="No transporter RFQs found"
                        description="Publish an RFQ to source competitive UGX bids from vetted East African transporters."
                      />
                    </td>
                  </tr>
                ) : (
                  rfqs.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => loadDetail(r.id)}
                      className={`cursor-pointer hover:bg-slate-50 ${
                        selected?.id === r.id ? 'bg-slate-100/80' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-semibold text-[#0F2942]">{r.rfqNumber}</p>
                        <p className="font-medium text-slate-900 text-xs mt-0.5">{r.title}</p>
                        <p className="text-[11px] text-slate-500">{r.shipperName}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <p>
                          {r.originCity} → {r.destCity}
                        </p>
                        <p className="text-[11px] text-slate-500">Load {formatDateEAT(r.loadingDate)}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right">
                        <p className="font-semibold text-slate-900">
                          {r.lowestQuote ? formatMoney(r.lowestQuote, r.currency) : 'No bids'}
                        </p>
                        <p className="text-[11px] text-slate-500">{r.quoteCount} quote(s)</p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={r.status}
                          tone={
                            r.status === 'AWARDED'
                              ? 'success'
                              : r.status === 'CANCELLED'
                                ? 'danger'
                                : r.status === 'QUOTED'
                                  ? 'warning'
                                  : 'info'
                          }
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>

        {/* RFQ Bid Comparison Panel */}
        <SectionCard
          title={selected ? selected.rfqNumber : 'Bid Comparison'}
          subtitle={selected ? selected.title : 'Select an RFQ row to inspect or award transporter bids'}
          className="lg:col-span-2"
          action={
            selected &&
            ['OPEN', 'QUOTED'].includes(selected.status) &&
            (canManage() || user?.role === 'TRANSPORTER') && (
              <Button size="sm" onClick={() => setBidOpen(true)}>
                <Plus size={14} /> Submit Bid
              </Button>
            )
          }
        >
          {!selected ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Choose an RFQ from the left table to view submitted transporter bids and award the winning haulage rate.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="text-xs text-slate-600 space-y-1 pb-3 border-b border-slate-100">
                <p>
                  <span className="text-slate-500">Route:</span>{' '}
                  <strong className="text-slate-900">
                    {selected.originCity} → {selected.destCity}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Vehicle:</span>{' '}
                  {VEHICLE_TYPE_LABELS[selected.vehicleType] || selected.vehicleType}
                  {selected.basePrice ? ` · Target: ${formatMoney(selected.basePrice, selected.currency)}` : ''}
                </p>
                {selected.description && <p className="text-slate-600 pt-1">{selected.description}</p>}
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold text-slate-700">
                  Submitted Quotes ({selected.quotes.length})
                </p>
                {selected.quotes.length === 0 ? (
                  <p className="text-xs text-slate-500">No transporter bids logged yet.</p>
                ) : (
                  selected.quotes.map((q) => (
                    <div
                      key={q.id}
                      className={`p-3.5 rounded-md border ${
                        selected.awardedQuoteId === q.id
                          ? 'border-emerald-300 bg-emerald-50/50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{q.transporterName}</p>
                          <p className="text-[11px] text-slate-500">{formatDateEAT(q.createdAt)}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono text-sm font-bold text-[#0F2942]">
                            {formatMoney(q.amount, q.currency)}
                          </p>
                          <StatusText
                            label={q.status}
                            tone={q.status === 'ACCEPTED' ? 'success' : q.status === 'REJECTED' ? 'danger' : 'info'}
                          />
                        </div>
                      </div>
                      {q.notes && <p className="text-xs text-slate-600 mt-2">{q.notes}</p>}
                      {canManage() && ['OPEN', 'QUOTED'].includes(selected.status) && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-2">
                          <Button size="sm" onClick={() => handleAward(q.id, true)}>
                            <Award size={13} /> Award &amp; Create Shipment
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => handleAward(q.id, false)}>
                            Award Only
                          </Button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Create RFQ Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Publish Transporter RFQ" wide>
        <form onSubmit={handleCreateRfq} className="space-y-4">
          <FormField label="RFQ Title" required>
            <input
              className="bcl-input"
              value={rfqForm.title}
              onChange={(e) => setRfqForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. 40ft Container Haulage — Mombasa to Kampala"
              required
            />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Shipper Client" required>
              <select
                className="bcl-input"
                value={rfqForm.shipperCompanyId}
                onChange={(e) => setRfqForm((f) => ({ ...f, shipperCompanyId: e.target.value }))}
                required
              >
                <option value="">Select shipper...</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Corridor Preset">
              <select
                className="bcl-input"
                value={rfqForm.routeId}
                onChange={(e) => {
                  const rt = routes.find((r) => r.id === e.target.value);
                  setRfqForm((f) => ({
                    ...f,
                    routeId: e.target.value,
                    ...(rt && {
                      originCity: rt.originCity,
                      originCountry: rt.originCountry,
                      destCity: rt.destCity,
                      destCountry: rt.destCountry,
                    }),
                  }));
                }}
              >
                <option value="">Custom corridor</option>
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
                value={rfqForm.originCity}
                onChange={(e) => setRfqForm((f) => ({ ...f, originCity: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Destination City" required>
              <input
                className="bcl-input"
                value={rfqForm.destCity}
                onChange={(e) => setRfqForm((f) => ({ ...f, destCity: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Required Vehicle">
              <select
                className="bcl-input"
                value={rfqForm.vehicleType}
                onChange={(e) => setRfqForm((f) => ({ ...f, vehicleType: e.target.value }))}
              >
                {Object.entries(VEHICLE_TYPE_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Loading Date" required>
              <input
                type="date"
                className="bcl-input font-mono"
                value={rfqForm.loadingDate}
                onChange={(e) => setRfqForm((f) => ({ ...f, loadingDate: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Target Budget (UGX)">
              <input
                type="number"
                className="bcl-input font-mono"
                value={rfqForm.basePrice}
                onChange={(e) => setRfqForm((f) => ({ ...f, basePrice: e.target.value }))}
                placeholder="12000000"
              />
            </FormField>
            <FormField label="Cargo Weight (kg)">
              <input
                type="number"
                className="bcl-input font-mono"
                value={rfqForm.weightKg}
                onChange={(e) => setRfqForm((f) => ({ ...f, weightKg: e.target.value }))}
              />
            </FormField>
          </div>
          <FormField label="Requirements & Border Conditions">
            <textarea
              className="bcl-input"
              rows={2}
              value={rfqForm.description}
              onChange={(e) => setRfqForm((f) => ({ ...f, description: e.target.value }))}
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Publishing...' : 'Publish RFQ'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Submit Transporter Quote Modal */}
      <Modal open={bidOpen} onClose={() => setBidOpen(false)} title="Record Transporter Quote">
        <form onSubmit={handleSubmitBid} className="space-y-4">
          {user?.role !== 'TRANSPORTER' && (
            <FormField label="Transporter Company" required>
              <select
                className="bcl-input"
                value={bidForm.transporterId}
                onChange={(e) => setBidForm((f) => ({ ...f, transporterId: e.target.value }))}
                required
              >
                <option value="">Select transporter...</option>
                {transporters.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <FormField label="Quoted Haulage Rate (UGX)" required>
            <input
              type="number"
              className="bcl-input font-mono"
              value={bidForm.amount}
              onChange={(e) => setBidForm((f) => ({ ...f, amount: e.target.value }))}
              placeholder="11800000"
              required
            />
          </FormField>
          <FormField label="Conditions / Inclusions">
            <textarea
              className="bcl-input"
              rows={2}
              value={bidForm.notes}
              onChange={(e) => setBidForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Transit insurance, border parking, or truck availability..."
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setBidOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Quote'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
