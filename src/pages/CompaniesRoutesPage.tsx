import { Edit2, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertBanner,
  Button,
  FormField,
  Modal,
  PageHeader,
  SectionCard,
  StatusText,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

interface CompanyRow {
  id: string;
  name: string;
  type: string;
  tin?: string | null;
  registrationNo?: string | null;
  city?: string | null;
  district?: string | null;
  country: string;
  phone?: string | null;
  email?: string | null;
  contactPerson?: string | null;
  address?: string | null;
}

interface RouteRow {
  id: string;
  name: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  borderPosts?: string | null;
  distanceKm?: number | null;
  estimatedDays?: number | null;
  isCrossBorder: number;
}

interface GoodsRow {
  id: string;
  name: string;
  description?: string | null;
  isHazardous: number;
  isPerishable: number;
}

export default function CompaniesRoutesPage() {
  const { canManage } = useAuth();
  const [tab, setTab] = useState<'companies' | 'routes' | 'goods'>('companies');
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [goods, setGoods] = useState<GoodsRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [coModal, setCoModal] = useState(false);
  const [editCoId, setEditCoId] = useState<string | null>(null);
  const [rtModal, setRtModal] = useState(false);
  const [editRtId, setEditRtId] = useState<string | null>(null);
  const [gdModal, setGdModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [coForm, setCoForm] = useState({
    name: '',
    type: 'SHIPPER',
    tin: '',
    registrationNo: '',
    address: '',
    city: 'Kampala',
    district: 'Kampala',
    country: 'Uganda',
    phone: '+256 ',
    email: '',
    contactPerson: '',
  });

  const [rtForm, setRtForm] = useState({
    name: '',
    originCity: 'Kampala',
    originCountry: 'Uganda',
    destCity: '',
    destCountry: 'Uganda',
    borderPosts: '',
    distanceKm: '',
    estimatedDays: '',
  });

  const [gdForm, setGdForm] = useState({
    name: '',
    description: '',
    isHazardous: false,
    isPerishable: false,
  });

  const loadAll = async () => {
    try {
      const [co, rt, gd] = await Promise.all([
        api.get<{ data: CompanyRow[] }>('/companies'),
        api.get<{ data: RouteRow[] }>('/routes'),
        api.get<{ data: GoodsRow[] }>('/goods'),
      ]);
      setCompanies(co.data);
      setRoutes(rt.data);
      setGoods(gd.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load network masters');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openCompanyForm = (c?: CompanyRow) => {
    if (c) {
      setEditCoId(c.id);
      setCoForm({
        name: c.name,
        type: c.type,
        tin: c.tin || '',
        registrationNo: c.registrationNo || '',
        address: c.address || '',
        city: c.city || '',
        district: c.district || '',
        country: c.country || 'Uganda',
        phone: c.phone || '',
        email: c.email || '',
        contactPerson: c.contactPerson || '',
      });
    } else {
      setEditCoId(null);
      setCoForm({
        name: '',
        type: 'SHIPPER',
        tin: '',
        registrationNo: '',
        address: '',
        city: 'Kampala',
        district: 'Kampala',
        country: 'Uganda',
        phone: '+256 ',
        email: '',
        contactPerson: '',
      });
    }
    setCoModal(true);
  };

  const handleSaveCompany = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        ...coForm,
        phone: coForm.phone.trim() === '+256' ? null : coForm.phone.trim(),
      };
      if (editCoId) {
        await api.put(`/companies/${editCoId}`, payload);
        setFeedback('Company details updated.');
      } else {
        await api.post('/companies', payload);
        setFeedback('Company added to network.');
      }
      setCoModal(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save company');
    } finally {
      setSubmitting(false);
    }
  };

  const openRouteForm = (r?: RouteRow) => {
    if (r) {
      setEditRtId(r.id);
      setRtForm({
        name: r.name,
        originCity: r.originCity,
        originCountry: r.originCountry,
        destCity: r.destCity,
        destCountry: r.destCountry,
        borderPosts: r.borderPosts || '',
        distanceKm: r.distanceKm != null ? String(r.distanceKm) : '',
        estimatedDays: r.estimatedDays != null ? String(r.estimatedDays) : '',
      });
    } else {
      setEditRtId(null);
      setRtForm({
        name: '',
        originCity: 'Kampala',
        originCountry: 'Uganda',
        destCity: '',
        destCountry: 'Uganda',
        borderPosts: '',
        distanceKm: '',
        estimatedDays: '',
      });
    }
    setRtModal(true);
  };

  const handleSaveRoute = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        ...rtForm,
        distanceKm: rtForm.distanceKm ? Number(rtForm.distanceKm) : null,
        estimatedDays: rtForm.estimatedDays ? Number(rtForm.estimatedDays) : null,
      };
      if (editRtId) {
        await api.put(`/routes/${editRtId}`, payload);
        setFeedback('Corridor updated.');
      } else {
        await api.post('/routes', payload);
        setFeedback('East Africa route added.');
      }
      setRtModal(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save route');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveGoods = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/goods', gdForm);
      setGdModal(false);
      setGdForm({ name: '', description: '', isHazardous: false, isPerishable: false });
      setFeedback('Cargo category created.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save cargo category');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Companies, Corridors & Cargo Types"
        subtitle="Configure shippers, transporters, customs brokers, Ugandan & East African routes, and cargo classifications"
        action={
          canManage() && (
            <Button
              onClick={() =>
                tab === 'companies' ? openCompanyForm() : tab === 'routes' ? openRouteForm() : setGdModal(true)
              }
            >
              <Plus size={15} />
              {tab === 'companies' ? 'Add Company' : tab === 'routes' ? 'Add Corridor' : 'Add Cargo Type'}
            </Button>
          )
        }
      />

      {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}
      {feedback && <AlertBanner type="success" message={feedback} onClose={() => setFeedback(null)} />}

      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
        {(
          [
            ['companies', `Companies (${companies.length})`],
            ['routes', `East Africa Corridors (${routes.length})`],
            ['goods', `Cargo Types (${goods.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-4 py-1.5 text-xs font-medium rounded transition-colors ${
              tab === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'companies' && (
        <SectionCard noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Company Name</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">TIN / Reg #</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {companies.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{c.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">{c.type}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {c.tin || c.registrationNo || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {[c.city, c.country].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <p>{c.contactPerson || '—'}</p>
                      {c.phone && <p className="font-mono text-[11px] text-slate-500">{c.phone}</p>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManage() && (
                        <button
                          type="button"
                          onClick={() => openCompanyForm(c)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F2942] hover:underline"
                        >
                          <Edit2 size={12} /> Edit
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

      {tab === 'routes' && (
        <SectionCard noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Corridor Name</th>
                  <th className="px-4 py-3">Origin → Destination</th>
                  <th className="px-4 py-3">Border Post(s)</th>
                  <th className="px-4 py-3 text-right">Distance</th>
                  <th className="px-4 py-3 text-right">Est. Transit</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {routes.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {r.name}
                      <span className="text-xs text-slate-400 ml-2">
                        · {r.isCrossBorder ? 'Cross-Border' : 'Domestic'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {r.originCity}, {r.originCountry} → {r.destCity}, {r.destCountry}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{r.borderPosts || 'None'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-right text-slate-700">
                      {r.distanceKm ? `${r.distanceKm} km` : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-right text-slate-700">
                      {r.estimatedDays ? `${r.estimatedDays} day(s)` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManage() && (
                        <button
                          type="button"
                          onClick={() => openRouteForm(r)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F2942] hover:underline"
                        >
                          <Edit2 size={12} /> Edit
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

      {tab === 'goods' && (
        <SectionCard noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Cargo Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Handling Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {goods.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{g.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{g.description || '—'}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {g.isHazardous ? <StatusText label="Hazardous" tone="danger" /> : null}
                        {g.isPerishable ? <StatusText label="Perishable" tone="warning" /> : null}
                        {!g.isHazardous && !g.isPerishable ? <StatusText label="Standard" tone="neutral" /> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* Company Modal */}
      <Modal
        open={coModal}
        onClose={() => setCoModal(false)}
        title={editCoId ? 'Edit Company' : 'Add Trading Partner / Client'}
        wide
      >
        <form onSubmit={handleSaveCompany} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Company Name" required>
              <input
                className="bcl-input"
                value={coForm.name}
                onChange={(e) => setCoForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Company Type" required>
              <select
                className="bcl-input"
                value={coForm.type}
                onChange={(e) => setCoForm((f) => ({ ...f, type: e.target.value }))}
              >
                <option value="SHIPPER">Shipper / Client</option>
                <option value="TRANSPORTER">Transporter / Carrier</option>
                <option value="BROKER">Clearing &amp; Forwarding Broker</option>
                <option value="CONSIGNEE">Consignee</option>
                <option value="BOTH">Shipper &amp; Transporter</option>
              </select>
            </FormField>
            <FormField label="TIN (Tax Identification Number)">
              <input
                className="bcl-input font-mono"
                value={coForm.tin}
                onChange={(e) => setCoForm((f) => ({ ...f, tin: e.target.value }))}
              />
            </FormField>
            <FormField label="Registration Number">
              <input
                className="bcl-input font-mono"
                value={coForm.registrationNo}
                onChange={(e) => setCoForm((f) => ({ ...f, registrationNo: e.target.value }))}
              />
            </FormField>
            <FormField label="City / Town">
              <input
                className="bcl-input"
                value={coForm.city}
                onChange={(e) => setCoForm((f) => ({ ...f, city: e.target.value }))}
              />
            </FormField>
            <FormField label="Country">
              <input
                className="bcl-input"
                value={coForm.country}
                onChange={(e) => setCoForm((f) => ({ ...f, country: e.target.value }))}
              />
            </FormField>
            <FormField label="Contact Person">
              <input
                className="bcl-input"
                value={coForm.contactPerson}
                onChange={(e) => setCoForm((f) => ({ ...f, contactPerson: e.target.value }))}
              />
            </FormField>
            <FormField label="Telephone">
              <input
                className="bcl-input font-mono"
                value={coForm.phone}
                onChange={(e) => setCoForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </FormField>
            <FormField label="Email">
              <input
                type="email"
                className="bcl-input"
                value={coForm.email}
                onChange={(e) => setCoForm((f) => ({ ...f, email: e.target.value }))}
              />
            </FormField>
            <FormField label="Physical Address">
              <input
                className="bcl-input"
                value={coForm.address}
                onChange={(e) => setCoForm((f) => ({ ...f, address: e.target.value }))}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setCoModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Company'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Route Modal */}
      <Modal
        open={rtModal}
        onClose={() => setRtModal(false)}
        title={editRtId ? 'Edit Corridor Route' : 'Add East Africa Corridor'}
      >
        <form onSubmit={handleSaveRoute} className="space-y-4">
          <FormField label="Corridor Name" required>
            <input
              className="bcl-input"
              value={rtForm.name}
              onChange={(e) => setRtForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Kampala → Kigali via Katuna"
              required
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Origin City" required>
              <input
                className="bcl-input"
                value={rtForm.originCity}
                onChange={(e) => setRtForm((f) => ({ ...f, originCity: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Origin Country" required>
              <input
                className="bcl-input"
                value={rtForm.originCountry}
                onChange={(e) => setRtForm((f) => ({ ...f, originCountry: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Destination City" required>
              <input
                className="bcl-input"
                value={rtForm.destCity}
                onChange={(e) => setRtForm((f) => ({ ...f, destCity: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Destination Country" required>
              <input
                className="bcl-input"
                value={rtForm.destCountry}
                onChange={(e) => setRtForm((f) => ({ ...f, destCountry: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Distance (km)">
              <input
                type="number"
                className="bcl-input font-mono"
                value={rtForm.distanceKm}
                onChange={(e) => setRtForm((f) => ({ ...f, distanceKm: e.target.value }))}
              />
            </FormField>
            <FormField label="Est. Transit Days">
              <input
                type="number"
                className="bcl-input font-mono"
                value={rtForm.estimatedDays}
                onChange={(e) => setRtForm((f) => ({ ...f, estimatedDays: e.target.value }))}
              />
            </FormField>
          </div>
          <FormField label="Border Posts (optional)">
            <input
              className="bcl-input"
              value={rtForm.borderPosts}
              onChange={(e) => setRtForm((f) => ({ ...f, borderPosts: e.target.value }))}
              placeholder="Malaba, Busia, Katuna, Elegu, Mutukula"
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setRtModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Corridor'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Goods Modal */}
      <Modal open={gdModal} onClose={() => setGdModal(false)} title="Add Cargo Category">
        <form onSubmit={handleSaveGoods} className="space-y-4">
          <FormField label="Category Name" required>
            <input
              className="bcl-input"
              value={gdForm.name}
              onChange={(e) => setGdForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </FormField>
          <FormField label="Description">
            <textarea
              className="bcl-input"
              rows={2}
              value={gdForm.description}
              onChange={(e) => setGdForm((f) => ({ ...f, description: e.target.value }))}
            />
          </FormField>
          <div className="flex gap-6 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={gdForm.isHazardous}
                onChange={(e) => setGdForm((f) => ({ ...f, isHazardous: e.target.checked }))}
              />
              Hazardous / Regulated
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={gdForm.isPerishable}
                onChange={(e) => setGdForm((f) => ({ ...f, isPerishable: e.target.checked }))}
              />
              Perishable / Cold-Chain
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setGdModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Cargo Type'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
