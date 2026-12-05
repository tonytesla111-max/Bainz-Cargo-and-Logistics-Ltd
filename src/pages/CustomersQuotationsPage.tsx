import { Building2, Edit3, Eye, FileText, Package, Plus, Receipt, Users } from 'lucide-react';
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
  StatusText,
  TabBar,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import {
  CURRENCIES,
  FINANCIAL_STATUS_META,
  formatDate,
  formatMoney,
  formatUgx,
  SHIPMENT_STATUS_META,
} from '../lib/format';
import { useRegisterTabCreateAction } from '../lib/tabAction';

interface CustomerRow {
  id: string;
  customerCode?: string | null;
  companyName: string;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  country: string;
  tin?: string | null;
  billingCurrency: string;
  paymentTermsDays?: number;
  notes?: string | null;
  shipmentCount: number;
  quotationCount?: number;
  invoiceCount?: number;
  outstandingUgx: number;
}

interface CustomerDetailPayload {
  customer: CustomerRow;
  shipments: Array<{
    id: string;
    shipmentNumber: string;
    trackingNumber: string;
    shipmentMode: string;
    originCity: string;
    destCity: string;
    cargoDescription: string;
    status: string;
    bookingDate: string;
    agreedCustomerRevenue?: number | null;
    currency: string;
  }>;
  quotations: Array<{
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
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    shipmentId?: string | null;
    trackingNumber?: string | null;
    totalAmount: number;
    paidAmount: number;
    balanceDue: number;
    currency: string;
    status: string;
    invoiceDate: string;
    dueDate?: string | null;
  }>;
}

export function CustomersQuotationsPage() {
  const { hasRole } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canEdit = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');

  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Add / Edit Customer modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerRow | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [cCompany, setCCompany] = useState('');
  const [cContact, setCContact] = useState('');
  const [cPhone, setCPhone] = useState('+256');
  const [cEmail, setCEmail] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cCity, setCCity] = useState('Kampala');
  const [cCountry, setCCountry] = useState('Uganda');
  const [cTin, setCTin] = useState('');
  const [cCurrency, setCCurrency] = useState('UGX');
  const [cTerms, setCTerms] = useState('14');
  const [cNotes, setCNotes] = useState('');

  // Customer Detail modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<CustomerDetailPayload | null>(null);
  const [detailTab, setDetailTab] = useState<'shipments' | 'quotations' | 'invoices'>('shipments');

  const loadCustomers = useCallback(async (q?: string) => {
    setLoading(true);
    try {
      const qs = q?.trim() ? `?search=${encodeURIComponent(q.trim())}` : '';
      const res = await api.get<{ data: CustomerRow[] }>(`/customers${qs}`);
      setCustomers(res.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load customer accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadCustomers(search);
    }, 180);
    return () => clearTimeout(t);
  }, [search, loadCustomers]);

  const openCreateModal = useCallback(() => {
    setEditingCustomer(null);
    setFormError(null);
    setCCompany('');
    setCContact('');
    setCPhone('+256');
    setCEmail('');
    setCAddress('');
    setCCity('Kampala');
    setCCountry('Uganda');
    setCTin('');
    setCCurrency('UGX');
    setCTerms('14');
    setCNotes('');
    setFormOpen(true);
  }, []);

  const openEditModal = (cust: CustomerRow) => {
    setEditingCustomer(cust);
    setFormError(null);
    setCCompany(cust.companyName || '');
    setCContact(cust.contactPerson || '');
    setCPhone(cust.phone || '');
    setCEmail(cust.email || '');
    setCAddress(cust.address || '');
    setCCity(cust.city || '');
    setCCountry(cust.country || 'Uganda');
    setCTin(cust.tin || '');
    setCCurrency(cust.billingCurrency || 'UGX');
    setCTerms(String(cust.paymentTermsDays ?? 14));
    setCNotes(cust.notes || '');
    setFormOpen(true);
  };

  useEffect(() => {
    const newAction = searchParams.get('new');
    if (!canEdit || !newAction) return;
    if (newAction === 'customer' || newAction === '1') {
      openCreateModal();
    }
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
  }, [canEdit, openCreateModal, searchParams, setSearchParams]);

  useRegisterTabCreateAction(
    canEdit ? { label: 'Add Customer', onTrigger: openCreateModal } : null,
    [canEdit, openCreateModal]
  );

  const handleSaveCustomer = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        companyName: cCompany.trim(),
        contactPerson: cContact.trim() || null,
        phone: cPhone.trim() || null,
        email: cEmail.trim() || null,
        address: cAddress.trim() || null,
        city: cCity.trim() || null,
        country: cCountry.trim() || 'Uganda',
        tin: cTin.trim() || null,
        billingCurrency: cCurrency,
        paymentTermsDays: Number(cTerms || 14),
        notes: cNotes.trim() || null,
      };
      if (editingCustomer) {
        await api.put(`/customers/${editingCustomer.id}`, payload);
        setSuccess(`Customer "${payload.companyName}" updated.`);
      } else {
        await api.post('/customers', payload);
        setSuccess(`Customer "${payload.companyName}" registered.`);
      }
      setFormOpen(false);
      await loadCustomers(search);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const openCustomerDetail = async (custId: string) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailTab('shipments');
    try {
      const res = await api.get<CustomerDetailPayload>(`/customers/${custId}`);
      setDetail(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load customer profile.');
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const totalOutstandingUgx = customers.reduce((sum, c) => sum + Number(c.outstandingUgx || 0), 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customers"
        subtitle={`${customers.length} registered shippers · Outstanding balances ${formatUgx(totalOutstandingUgx)}`}
        action={
          canEdit && (
            <Button variant="accent" onClick={openCreateModal}>
              <Plus size={15} />
              <span>Add Customer</span>
            </Button>
          )
        }
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      {/* Search Bar directly on canvas */}
      <SearchBar
        value={search}
        onChange={setSearch}
        placeholder="Search by customer code, company, contact, or phone..."
        size="sm"
        className="max-w-md"
      />

      <SectionCard title="Customer Accounts" icon={Building2} noPadding>
        {loading && customers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading customer accounts...</div>
        ) : customers.length === 0 ? (
          <EmptyState
            icon={Users}
            title={search ? 'No matching customers' : 'No customers registered yet'}
            description={
              search
                ? 'Try a different company name, customer code, email, or phone number.'
                : 'Register your first shipper or consignee account before recording cargo bookings.'
            }
            action={
              canEdit && !search ? (
                <Button variant="accent" size="sm" onClick={openCreateModal}>
                  <Plus size={14} /> Add First Customer
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {customers.map((c) => {
                const initials = c.companyName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0] || '')
                  .join('')
                  .toUpperCase() || 'C';
                return (
                <div key={c.id} className="p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-[#E6ECF4] text-[#0B1A2E] font-display font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                        {initials}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs text-[#0B1A2E] break-words">{c.companyName}</p>
                        <p className="font-mono text-[11px] text-slate-500 break-words">{c.customerCode || '—'} · {c.contactPerson || 'No contact'}</p>
                        {(c.email || c.city || c.country) && (
                          <p className="text-[11px] text-slate-500 break-words mt-0.5">
                            {[c.email, [c.city, c.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-[#0B1A2E] tabular-nums shrink-0">
                      {formatUgx(c.outstandingUgx || 0)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className="text-slate-500 tabular-nums">
                      {c.shipmentCount} shipments · {c.phone || '—'}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="secondary" onClick={() => openCustomerDetail(c.id)}>
                        History
                      </Button>
                      {canEdit && (
                        <Button size="sm" variant="ghost" onClick={() => openEditModal(c)}>
                          <Edit3 size={13} />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Contact</th>
                    <th className="px-4 py-2.5">Location</th>
                    <th className="px-4 py-2.5 text-right">Shipments</th>
                    <th className="px-4 py-2.5 text-right">Outstanding</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customers.map((c) => {
                    const initials = c.companyName
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p[0] || '')
                      .join('')
                      .toUpperCase() || 'C';
                    return (
                    <tr key={c.id} className="hover:bg-[#F3F6FA]/60 transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-full bg-[#E6ECF4] text-[#0B1A2E] font-display font-bold text-[11px] flex items-center justify-center shrink-0">
                            {initials}
                          </span>
                          <div>
                            <p className="font-semibold text-[#0B1A2E]">{c.companyName}</p>
                            <p className="font-mono text-[11px] text-slate-400">{c.customerCode || '—'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-800">{c.contactPerson || '—'}</p>
                        <p className="text-slate-500 font-mono">{c.phone || c.email || '—'}</p>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {[c.city, c.country].filter(Boolean).join(', ')}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {c.shipmentCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        <span className={Number(c.outstandingUgx) > 0 ? 'font-bold text-amber-700' : 'text-slate-500'}>
                          {formatUgx(c.outstandingUgx || 0)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button size="sm" variant="secondary" onClick={() => openCustomerDetail(c.id)}>
                            <Eye size={13} /> History
                          </Button>
                          {canEdit && (
                            <Button size="sm" variant="ghost" onClick={() => openEditModal(c)}>
                              <Edit3 size={13} />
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

      {/* Add / Edit Customer Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingCustomer ? `Edit ${editingCustomer.companyName}` : 'Add Customer'}
        wide
      >
        <form onSubmit={handleSaveCustomer} className="space-y-3.5">
          <AlertBanner type="error" message={formError} onClose={() => setFormError(null)} />
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Company / Customer Name" required>
              <input
                className="bcl-input"
                value={cCompany}
                onChange={(e) => setCCompany(e.target.value)}
                placeholder="e.g. Nile Traders Uganda Ltd"
                required
              />
            </FormField>
            <FormField label="Contact Person">
              <input
                className="bcl-input"
                value={cContact}
                onChange={(e) => setCContact(e.target.value)}
                placeholder="Primary contact name"
              />
            </FormField>
            <FormField label="Phone">
              <input
                className="bcl-input font-mono"
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                placeholder="+256 772 000 000"
              />
            </FormField>
            <FormField label="Email Address">
              <input
                type="email"
                className="bcl-input"
                value={cEmail}
                onChange={(e) => setCEmail(e.target.value)}
                placeholder="logistics@company.com"
              />
            </FormField>
            <FormField label="City">
              <input
                className="bcl-input"
                value={cCity}
                onChange={(e) => setCCity(e.target.value)}
                placeholder="Kampala"
              />
            </FormField>
            <FormField label="Country">
              <input
                className="bcl-input"
                value={cCountry}
                onChange={(e) => setCCountry(e.target.value)}
                placeholder="Uganda"
              />
            </FormField>
            <FormField label="Physical / Billing Address">
              <input
                className="bcl-input"
                value={cAddress}
                onChange={(e) => setCAddress(e.target.value)}
                placeholder="Street / Plot / Industrial Area"
              />
            </FormField>
            <FormField label="TIN / Tax ID">
              <input
                className="bcl-input font-mono"
                value={cTin}
                onChange={(e) => setCTin(e.target.value)}
                placeholder="100XXXXXXX"
              />
            </FormField>
            <FormField label="Billing Currency">
              <select className="bcl-input" value={cCurrency} onChange={(e) => setCCurrency(e.target.value)}>
                {CURRENCIES.map((cur) => (
                  <option key={cur} value={cur}>{cur}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Payment Terms (Days)">
              <input
                type="number"
                min={0}
                max={180}
                className="bcl-input font-mono"
                value={cTerms}
                onChange={(e) => setCTerms(e.target.value)}
              />
            </FormField>
          </div>
          <FormField label="Account Notes">
            <textarea
              rows={2}
              className="bcl-input"
              value={cNotes}
              onChange={(e) => setCNotes(e.target.value)}
              placeholder="Delivery preferences, billing contacts, or instructions..."
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={saving}>
              {saving ? 'Saving...' : editingCustomer ? 'Update Customer' : 'Register Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Customer Detail & History Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detail ? `${detail.customer.companyName}` : 'Customer Profile'}
        wide
      >
        {detailLoading || !detail ? (
          <div className="py-10 text-center text-xs text-slate-500">Loading customer history...</div>
        ) : (
          <div className="space-y-4">
            <div className="pb-3.5 border-b border-slate-100 grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              <div>
                <span className="text-slate-400 block">Customer Code</span>
                <span className="font-mono font-bold text-[#0B1A2E]">{detail.customer.customerCode || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Primary Contact</span>
                <span className="font-medium text-slate-800">{detail.customer.contactPerson || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Phone &amp; Email</span>
                <span className="text-slate-800">
                  {detail.customer.phone || '—'} {detail.customer.email ? `· ${detail.customer.email}` : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Location</span>
                <span className="text-slate-800">
                  {[detail.customer.address, detail.customer.city, detail.customer.country].filter(Boolean).join(', ')}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">TIN &amp; Currency</span>
                <span className="font-mono text-slate-800">
                  {detail.customer.tin || 'No TIN'} · {detail.customer.billingCurrency}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Payment Terms</span>
                <span className="text-slate-800">{detail.customer.paymentTermsDays ?? 14} days</span>
              </div>
            </div>

            <TabBar
              activeId={detailTab}
              onChange={setDetailTab}
              tabs={[
                { id: 'shipments', label: 'Shipments', icon: Package, count: detail.shipments.length },
                { id: 'quotations', label: 'Quotations', icon: FileText, count: detail.quotations.length },
                { id: 'invoices', label: 'Invoices', icon: Receipt, count: detail.invoices.length },
              ]}
            />

            {detailTab === 'shipments' && (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-black/[0.06] rounded-xl">
                {detail.shipments.length === 0 ? (
                  <EmptyState icon={Building2} title="No shipments yet" description="Bookings created for this customer will appear here." />
                ) : (
                  detail.shipments.map((s) => {
                    const meta = SHIPMENT_STATUS_META[s.status] || { label: s.status, tone: 'neutral' as const };
                    return (
                      <Link
                        key={s.id}
                        to={`/shipments/${s.id}`}
                        onClick={() => setDetailOpen(false)}
                        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 text-xs"
                      >
                        <div>
                          <p className="font-mono font-bold text-[#0B1A2E]">
                            {s.trackingNumber} <span className="font-normal text-slate-500">({s.shipmentNumber})</span>
                          </p>
                          <p className="text-slate-600 mt-0.5">
                            {s.originCity} → {s.destCity} · {s.cargoDescription}
                          </p>
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <StatusText label={meta.label} tone={meta.tone} />
                          <p className="font-mono text-[11px] text-slate-400">{formatDate(s.bookingDate)}</p>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            )}

            {detailTab === 'quotations' && (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-black/[0.06] rounded-xl">
                {detail.quotations.length === 0 ? (
                  <EmptyState title="No quotations yet" description="Quotations issued for this customer will appear here." />
                ) : (
                  detail.quotations.map((q) => {
                    const meta = FINANCIAL_STATUS_META[q.status] || { label: q.status, tone: 'neutral' as const };
                    return (
                      <div key={q.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                        <div>
                          <p className="font-mono font-bold text-[#0B1A2E]">{q.quoteNumber}</p>
                          <p className="text-slate-600 mt-0.5">
                            {q.originCity} → {q.destCity} · {q.cargoDescription}
                          </p>
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <p className="font-mono font-semibold text-[#0B1A2E]">{formatMoney(q.totalAmount, q.currency)}</p>
                          <StatusText label={meta.label} tone={meta.tone} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {detailTab === 'invoices' && (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-black/[0.06] rounded-xl">
                {detail.invoices.length === 0 ? (
                  <EmptyState title="No invoices yet" description="Customer invoices will appear here once issued." />
                ) : (
                  detail.invoices.map((inv) => {
                    const meta = FINANCIAL_STATUS_META[inv.status] || { label: inv.status, tone: 'neutral' as const };
                    return (
                      <div key={inv.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                        <div>
                          <p className="font-mono font-bold text-[#0B1A2E]">{inv.invoiceNumber}</p>
                          <p className="text-slate-500">
                            {inv.trackingNumber ? `Shipment ${inv.trackingNumber} · ` : ''}
                            Issued {formatDate(inv.invoiceDate)}
                          </p>
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <p className="font-mono font-semibold text-[#0B1A2E]">
                            {formatMoney(inv.totalAmount, inv.currency)}
                            {inv.balanceDue > 0 ? ` (Due: ${formatMoney(inv.balanceDue, inv.currency)})` : ''}
                          </p>
                          <StatusText label={meta.label} tone={meta.tone} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
