import {
  CheckCircle2,
  CreditCard,
  FileText,
  Plus,
  Printer,
  Receipt,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertBanner,
  Button,
  EmptyState,
  FormField,
  KpiMetric,
  Modal,
  PageHeader,
  SectionCard,
  SkeletonTable,
  StatusText,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import {
  EXPENSE_CATEGORY_LABELS,
  formatDateEAT,
  formatMoney,
  PAYMENT_METHOD_LABELS,
} from '../lib/format';

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  shipmentId: string;
  shipmentNumber: string;
  trackingNumber: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  waybillNo?: string | null;
  companyId: string;
  companyName: string;
  companyAddress?: string | null;
  companyPhone?: string | null;
  companyEmail?: string | null;
  companyTin?: string | null;
  freightAmount: number;
  otherCharges: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  currency: string;
  status: string;
  invoiceDate: string;
  dueDate?: string | null;
  paidDate?: string | null;
  notes?: string | null;
}

interface PaymentRow {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  invoiceTotal: number;
  companyName: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  referenceNumber?: string | null;
  payerName?: string | null;
  payerPhone?: string | null;
  paymentDate: string;
  reconciliationStatus: string;
  notes?: string | null;
  recordedByName?: string | null;
}

interface ExpenseRow {
  id: string;
  shipmentId?: string | null;
  shipmentNumber?: string | null;
  trackingNumber?: string | null;
  vehicleId?: string | null;
  vehicleReg?: string | null;
  transporterCompanyId?: string | null;
  transporterName?: string | null;
  category: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  referenceNumber?: string | null;
  expenseDate: string;
  description: string;
  recordedByName?: string | null;
}

interface ProfitabilityRow {
  id: string;
  shipmentNumber: string;
  trackingNumber: string;
  originCity: string;
  destCity: string;
  cargoScope: string;
  status: string;
  shipperName: string;
  freightRevenue: number;
  fuelCost: number;
  transporterCost: number;
  otherExpenses: number;
  totalExpenses: number;
  netProfit: number;
  marginPct: number;
}

interface ShipmentOption {
  id: string;
  shipmentNumber: string;
  trackingNumber: string;
  shipperCompanyId: string;
  shipperName: string;
  originCity: string;
  destCity: string;
  freightAmount?: number | null;
  currency?: string;
}

interface CompanyOption {
  id: string;
  name: string;
  type: string;
}

interface VehicleOption {
  id: string;
  registrationNo: string;
  type: string;
}

const INVOICE_STATUS_META: Record<string, { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  ISSUED: { label: 'Issued', tone: 'info' },
  PARTIALLY_PAID: { label: 'Partially Paid', tone: 'warning' },
  PAID: { label: 'Paid in Full', tone: 'success' },
  DISPUTED: { label: 'Disputed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};

const RECON_META: Record<string, { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }> = {
  RECORDED: { label: 'Recorded', tone: 'info' },
  RECONCILED: { label: 'Reconciled', tone: 'success' },
  FLAGGED: { label: 'Flagged', tone: 'danger' },
};

type TabKey = 'invoices' | 'payments' | 'expenses' | 'profitability';

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function FinancePage() {
  const { settings, canManage, canOperate, hasRole } = useAuth();
  const isTransporter = hasRole('TRANSPORTER');
  const [tab, setTab] = useState<TabKey>('invoices');

  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [profitability, setProfitability] = useState<ProfitabilityRow[]>([]);
  const [shipments, setShipments] = useState<ShipmentOption[]>([]);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState('');

  // Modals
  const [showCreateInvoice, setShowCreateInvoice] = useState(false);
  const [showRecordPayment, setShowRecordPayment] = useState(false);
  const [showCreateExpense, setShowCreateExpense] = useState(false);
  const [printInvoice, setPrintInvoice] = useState<InvoiceRow | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Invoice form
  const [invForm, setInvForm] = useState({
    shipmentId: '',
    companyId: '',
    freightAmount: '',
    otherCharges: '0',
    vatRate: String(settings.defaultVatRate ?? 18),
    currency: settings.defaultCurrency || 'UGX',
    invoiceDate: todayIso(),
    dueDate: '',
    notes: '',
  });

  // Payment form
  const [payForm, setPayForm] = useState({
    invoiceId: '',
    amount: '',
    currency: settings.defaultCurrency || 'UGX',
    paymentMethod: 'BANK_TRANSFER',
    referenceNumber: '',
    payerName: '',
    payerPhone: '',
    paymentDate: todayIso(),
    notes: '',
  });

  // Expense form
  const [expForm, setExpForm] = useState({
    shipmentId: '',
    vehicleId: '',
    transporterCompanyId: '',
    category: 'FUEL',
    amount: '',
    currency: settings.defaultCurrency || 'UGX',
    paymentMethod: 'CASH',
    referenceNumber: '',
    expenseDate: todayIso(),
    description: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const invRes = await api.get<{ data: InvoiceRow[] }>('/finance/invoices');
      setInvoices(invRes.data || []);

      if (!isTransporter) {
        const [payRes, expRes, profRes, shpRes, compRes, vehRes] = await Promise.all([
          api.get<{ data: PaymentRow[] }>('/finance/payments'),
          api.get<{ data: ExpenseRow[] }>('/finance/expenses'),
          canManage() || hasRole('VIEWER')
            ? api.get<{ data: ProfitabilityRow[] }>('/finance/profitability')
            : Promise.resolve({ data: [] as ProfitabilityRow[] }),
          api.get<{ data: ShipmentOption[] }>('/shipments'),
          api.get<{ data: CompanyOption[] }>('/companies'),
          api.get<{ data: VehicleOption[] }>('/fleet'),
        ]);
        setPayments(payRes.data || []);
        setExpenses(expRes.data || []);
        setProfitability(profRes.data || []);
        setShipments(shpRes.data || []);
        setCompanies(compRes.data || []);
        setVehicles(vehRes.data || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load financial records.');
    } finally {
      setLoading(false);
    }
  }, [isTransporter, canManage, hasRole]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Derived totals
  const totals = useMemo(() => {
    const activeInv = invoices.filter((i) => i.status !== 'CANCELLED');
    const billed = activeInv.reduce((sum, i) => sum + Number(i.totalAmount || 0), 0);
    const collected = activeInv.reduce((sum, i) => sum + Number(i.paidAmount || 0), 0);
    const outstanding = activeInv
      .filter((i) => ['ISSUED', 'PARTIALLY_PAID', 'DISPUTED'].includes(i.status))
      .reduce((sum, i) => sum + Number(i.balanceDue || 0), 0);
    const expTotal = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    return { billed, collected, outstanding, expTotal };
  }, [invoices, expenses]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((i) => {
      if (invoiceStatusFilter && i.status !== invoiceStatusFilter) return false;
      if (invoiceSearch.trim()) {
        const q = invoiceSearch.toLowerCase();
        return (
          i.invoiceNumber.toLowerCase().includes(q) ||
          i.companyName.toLowerCase().includes(q) ||
          i.trackingNumber.toLowerCase().includes(q) ||
          i.shipmentNumber.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [invoices, invoiceStatusFilter, invoiceSearch]);

  const filteredExpenses = useMemo(() => {
    if (!expenseCategoryFilter) return expenses;
    return expenses.filter((e) => e.category === expenseCategoryFilter);
  }, [expenses, expenseCategoryFilter]);

  // Live invoice preview math
  const invSubtotal = (Number(invForm.freightAmount) || 0) + (Number(invForm.otherCharges) || 0);
  const invVatAmt = Math.round((invSubtotal * (Number(invForm.vatRate) || 0)) / 100);
  const invTotal = invSubtotal + invVatAmt;

  const handleShipmentSelectForInvoice = (shipmentId: string) => {
    const shp = shipments.find((s) => s.id === shipmentId);
    setInvForm((prev) => ({
      ...prev,
      shipmentId,
      companyId: shp?.shipperCompanyId || prev.companyId,
      freightAmount: shp?.freightAmount ? String(shp.freightAmount) : prev.freightAmount,
      currency: shp?.currency || prev.currency,
    }));
  };

  const openPaymentModalForInvoice = (inv?: InvoiceRow) => {
    setPayForm({
      invoiceId: inv?.id || '',
      amount: inv && inv.balanceDue > 0 ? String(inv.balanceDue) : '',
      currency: inv?.currency || settings.defaultCurrency || 'UGX',
      paymentMethod: 'BANK_TRANSFER',
      referenceNumber: '',
      payerName: inv?.companyName || '',
      payerPhone: inv?.companyPhone || '',
      paymentDate: todayIso(),
      notes: '',
    });
    setShowRecordPayment(true);
  };

  const handleCreateInvoice = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/finance/invoices', {
        shipmentId: invForm.shipmentId,
        companyId: invForm.companyId,
        freightAmount: Number(invForm.freightAmount),
        otherCharges: Number(invForm.otherCharges || 0),
        vatRate: Number(invForm.vatRate || 0),
        currency: invForm.currency,
        invoiceDate: invForm.invoiceDate,
        dueDate: invForm.dueDate || null,
        notes: invForm.notes || null,
      });
      setShowCreateInvoice(false);
      setSuccess('Customer invoice issued successfully.');
      setInvForm({
        shipmentId: '',
        companyId: '',
        freightAmount: '',
        otherCharges: '0',
        vatRate: String(settings.defaultVatRate ?? 18),
        currency: settings.defaultCurrency || 'UGX',
        invoiceDate: todayIso(),
        dueDate: '',
        notes: '',
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInvoiceStatusChange = async (id: string, status: string) => {
    setError(null);
    try {
      await api.put(`/finance/invoices/${id}`, { status });
      setSuccess(`Invoice status updated to ${INVOICE_STATUS_META[status]?.label || status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update invoice.');
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/finance/payments', {
        invoiceId: payForm.invoiceId,
        amount: Number(payForm.amount),
        currency: payForm.currency,
        paymentMethod: payForm.paymentMethod,
        referenceNumber: payForm.referenceNumber || null,
        payerName: payForm.payerName || null,
        payerPhone: payForm.payerPhone || null,
        paymentDate: payForm.paymentDate,
        notes: payForm.notes || null,
      });
      setShowRecordPayment(false);
      setSuccess('Payment recorded and invoice balance updated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReconcile = async (paymentId: string, reconciliationStatus: 'RECORDED' | 'RECONCILED' | 'FLAGGED') => {
    setError(null);
    try {
      await api.patch(`/finance/payments/${paymentId}/reconcile`, { reconciliationStatus });
      setSuccess(`Payment marked as ${reconciliationStatus.toLowerCase()}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update reconciliation status.');
    }
  };

  const handleCreateExpense = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/finance/expenses', {
        shipmentId: expForm.shipmentId || null,
        vehicleId: expForm.vehicleId || null,
        transporterCompanyId: expForm.transporterCompanyId || null,
        category: expForm.category,
        amount: Number(expForm.amount),
        currency: expForm.currency,
        paymentMethod: expForm.paymentMethod,
        referenceNumber: expForm.referenceNumber || null,
        expenseDate: expForm.expenseDate,
        description: expForm.description,
      });
      setShowCreateExpense(false);
      setSuccess('Operating expense recorded.');
      setExpForm({
        shipmentId: '',
        vehicleId: '',
        transporterCompanyId: '',
        category: 'FUEL',
        amount: '',
        currency: settings.defaultCurrency || 'UGX',
        paymentMethod: 'CASH',
        referenceNumber: '',
        expenseDate: todayIso(),
        description: '',
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record expense.');
    } finally {
      setSubmitting(false);
    }
  };

  const invoicePayments = useMemo(() => {
    if (!printInvoice) return [];
    return payments.filter((p) => p.invoiceId === printInvoice.id);
  }, [printInvoice, payments]);

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <PageHeader
          title="Invoices, Payments & Operating Costs"
          subtitle="UGX billing, partial payment reconciliation (Bank, Cash, MTN Mobile Money, Airtel Money), expenses, and shipment margins."
          action={
            <div className="flex flex-wrap items-center gap-2">
              {canOperate() && !isTransporter && (
                <Button variant="secondary" onClick={() => setShowCreateExpense(true)}>
                  <Wallet size={15} />
                  Record Expense
                </Button>
              )}
              {canManage() && (
                <>
                  <Button variant="secondary" onClick={() => openPaymentModalForInvoice()}>
                    <CreditCard size={15} />
                    Record Payment
                  </Button>
                  <Button onClick={() => setShowCreateInvoice(true)}>
                    <Plus size={15} />
                    Issue Invoice
                  </Button>
                </>
              )}
            </div>
          }
        />

        {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}
        {success && <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />}

        {/* Financial KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiMetric
            label="Total Invoiced (Active)"
            value={formatMoney(totals.billed, settings.defaultCurrency)}
            subtext={`${invoices.filter((i) => i.status !== 'CANCELLED').length} active invoices`}
          />
          <KpiMetric
            label="Payments Collected"
            value={formatMoney(totals.collected, settings.defaultCurrency)}
            tone="success"
            subtext={`${payments.length} recorded receipts`}
          />
          <KpiMetric
            label="Outstanding Receivables"
            value={formatMoney(totals.outstanding, settings.defaultCurrency)}
            tone={totals.outstanding > 0 ? 'warning' : 'default'}
            subtext="Unpaid & partially paid balances"
          />
          {!isTransporter && (
            <KpiMetric
              label="Operating & Fuel Costs"
              value={formatMoney(totals.expTotal, settings.defaultCurrency)}
              subtext={`${expenses.length} logged expense vouchers`}
            />
          )}
        </div>

        {/* Section tabs */}
        <div className="border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
          {[
            { key: 'invoices' as TabKey, label: `Invoices (${invoices.length})`, icon: Receipt },
            ...(!isTransporter
              ? [
                  { key: 'payments' as TabKey, label: `Payments & Reconciliation (${payments.length})`, icon: CreditCard },
                  { key: 'expenses' as TabKey, label: `Expenses & Payables (${expenses.length})`, icon: Wallet },
                  { key: 'profitability' as TabKey, label: 'Shipment Profitability', icon: TrendingUp },
                ]
              : []),
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                tab === key
                  ? 'border-[#0F2942] text-[#0F2942]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* ── TAB 1: INVOICES ── */}
        {tab === 'invoices' && (
          <SectionCard
            title="Customer Invoices"
            subtitle="Sequential invoices with configurable VAT and partial payment tracking."
            noPadding
            action={
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  placeholder="Search invoice, client, tracking..."
                  className="bcl-input !w-56 !min-h-[34px] !py-1 text-xs"
                />
                <select
                  value={invoiceStatusFilter}
                  onChange={(e) => setInvoiceStatusFilter(e.target.value)}
                  className="bcl-input !w-40 !min-h-[34px] !py-1 text-xs"
                >
                  <option value="">All Statuses</option>
                  {Object.entries(INVOICE_STATUS_META).map(([k, m]) => (
                    <option key={k} value={k}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Invoice / Date</th>
                    <th className="px-4 py-3">Client &amp; Shipment</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Balance Due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                {loading ? (
                  <SkeletonTable rows={4} cols={7} />
                ) : filteredInvoices.length === 0 ? (
                  <tbody>
                    <tr>
                      <td colSpan={7}>
                        <EmptyState
                          title="No invoices match your filter"
                          description="Issue a customer invoice linked to any shipment or adjust your filter criteria."
                        />
                      </td>
                    </tr>
                  </tbody>
                ) : (
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredInvoices.map((inv) => {
                      const st = INVOICE_STATUS_META[inv.status] || { label: inv.status, tone: 'neutral' as const };
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 align-top">
                            <p className="font-mono text-xs font-semibold text-slate-900">{inv.invoiceNumber}</p>
                            <p className="text-xs text-slate-500 mt-0.5">Issued {formatDateEAT(inv.invoiceDate)}</p>
                            {inv.dueDate && (
                              <p className="text-[11px] text-slate-400">Due {formatDateEAT(inv.dueDate)}</p>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <p className="font-medium text-slate-900">{inv.companyName}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              <Link
                                to={`/shipments/${inv.shipmentId}`}
                                className="font-mono text-[#0F2942] hover:underline"
                              >
                                {inv.trackingNumber}
                              </Link>{' '}
                              · {inv.originCity} → {inv.destCity}
                            </p>
                          </td>
                          <td className="px-4 py-3 align-top text-right font-mono text-xs font-semibold text-slate-900">
                            {formatMoney(inv.totalAmount, inv.currency)}
                            {inv.vatRate > 0 && (
                              <p className="text-[11px] font-normal text-slate-400">incl. {inv.vatRate}% VAT</p>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-right font-mono text-xs text-emerald-700">
                            {formatMoney(inv.paidAmount, inv.currency)}
                          </td>
                          <td className="px-4 py-3 align-top text-right font-mono text-xs font-semibold text-slate-900">
                            {formatMoney(inv.balanceDue, inv.currency)}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <StatusText label={st.label} tone={st.tone} />
                          </td>
                          <td className="px-4 py-3 align-top text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setPrintInvoice(inv)}
                                title="View printable invoice"
                              >
                                <Printer size={13} />
                                Print
                              </Button>
                              {canManage() && inv.balanceDue > 0 && inv.status !== 'CANCELLED' && (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={() => openPaymentModalForInvoice(inv)}
                                >
                                  Pay
                                </Button>
                              )}
                              {canManage() && inv.status === 'ISSUED' && inv.paidAmount === 0 && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleInvoiceStatusChange(inv.id, 'CANCELLED')}
                                >
                                  Cancel
                                </Button>
                              )}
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
        )}

        {/* ── TAB 2: PAYMENTS & RECONCILIATION ── */}
        {tab === 'payments' && !isTransporter && (
          <div className="space-y-4">
            <AlertBanner
              type="info"
              message="Manual Payment Reference Ledger: Record verified Cash, Bank Transfer/EFT, Cheque, MTN Mobile Money, and Airtel Money references for reconciliation. Automatic online payment gateway processing is not enabled."
            />
            <SectionCard
              title="Payment Receipts & Reconciliation"
              subtitle="Track partial and full settlements against customer invoices."
              noPadding
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3">Date &amp; Invoice</th>
                      <th className="px-4 py-3">Client / Payer</th>
                      <th className="px-4 py-3">Channel &amp; Reference</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Reconciliation</th>
                      {canManage() && <th className="px-4 py-3 text-right">Verify</th>}
                    </tr>
                  </thead>
                  {loading ? (
                    <SkeletonTable rows={4} cols={6} />
                  ) : payments.length === 0 ? (
                    <tbody>
                      <tr>
                        <td colSpan={6}>
                          <EmptyState
                            title="No payments recorded yet"
                            description="Record a Bank, Cash, MTN Mobile Money, or Airtel Money payment against any issued invoice."
                          />
                        </td>
                      </tr>
                    </tbody>
                  ) : (
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {payments.map((p) => {
                        const rm = RECON_META[p.reconciliationStatus] || {
                          label: p.reconciliationStatus,
                          tone: 'neutral' as const,
                        };
                        return (
                          <tr key={p.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 align-top">
                              <p className="text-xs font-medium text-slate-900">{formatDateEAT(p.paymentDate)}</p>
                              <p className="font-mono text-xs text-slate-500 mt-0.5">{p.invoiceNumber}</p>
                            </td>
                            <td className="px-4 py-3 align-top">
                              <p className="font-medium text-slate-900">{p.companyName}</p>
                              {(p.payerName || p.payerPhone) && (
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {[p.payerName, p.payerPhone].filter(Boolean).join(' · ')}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3 align-top">
                              <p className="text-xs font-medium text-slate-800">
                                {PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}
                              </p>
                              <p className="font-mono text-xs text-slate-500 mt-0.5">
                                Ref: {p.referenceNumber || '—'}
                              </p>
                            </td>
                            <td className="px-4 py-3 align-top text-right font-mono text-xs font-semibold text-emerald-700">
                              {formatMoney(p.amount, p.currency)}
                            </td>
                            <td className="px-4 py-3 align-top">
                              <StatusText label={rm.label} tone={rm.tone} />
                            </td>
                            {canManage() && (
                              <td className="px-4 py-3 align-top text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {p.reconciliationStatus !== 'RECONCILED' && (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => handleReconcile(p.id, 'RECONCILED')}
                                    >
                                      <CheckCircle2 size={13} />
                                      Reconcile
                                    </Button>
                                  )}
                                  {p.reconciliationStatus !== 'FLAGGED' && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => handleReconcile(p.id, 'FLAGGED')}
                                    >
                                      Flag
                                    </Button>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  )}
                </table>
              </div>
            </SectionCard>
          </div>
        )}

        {/* ── TAB 3: EXPENSES & TRANSPORTER PAYABLES ── */}
        {tab === 'expenses' && !isTransporter && (
          <SectionCard
            title="Operating Expenses & Transporter Payouts"
            subtitle="Fuel, border & customs disbursements, driver allowances, maintenance, and subcontractor settlements."
            noPadding
            action={
              <select
                value={expenseCategoryFilter}
                onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                className="bcl-input !w-52 !min-h-[34px] !py-1 text-xs"
              >
                <option value="">All Categories</option>
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Date &amp; Category</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Linked Shipment / Asset</th>
                    <th className="px-4 py-3">Payment Channel</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                {loading ? (
                  <SkeletonTable rows={4} cols={5} />
                ) : filteredExpenses.length === 0 ? (
                  <tbody>
                    <tr>
                      <td colSpan={5}>
                        <EmptyState
                          title="No expenses recorded"
                          description="Log fuel vouchers, border handling disbursements, or transporter payouts to track true shipment margins."
                        />
                      </td>
                    </tr>
                  </tbody>
                ) : (
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredExpenses.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 align-top">
                          <p className="text-xs font-medium text-slate-900">{formatDateEAT(e.expenseDate)}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {EXPENSE_CATEGORY_LABELS[e.category] || e.category}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <p className="text-sm text-slate-900">{e.description}</p>
                          {e.transporterName && (
                            <p className="text-xs text-slate-500 mt-0.5">Payee: {e.transporterName}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-xs text-slate-600">
                          {e.trackingNumber && (
                            <Link
                              to={`/shipments/${e.shipmentId}`}
                              className="font-mono text-[#0F2942] hover:underline block"
                            >
                              {e.trackingNumber}
                            </Link>
                          )}
                          {e.vehicleReg && <span className="font-mono text-slate-500">{e.vehicleReg}</span>}
                          {!e.trackingNumber && !e.vehicleReg && 'General Overhead'}
                        </td>
                        <td className="px-4 py-3 align-top text-xs text-slate-600">
                          <p>{PAYMENT_METHOD_LABELS[e.paymentMethod] || e.paymentMethod}</p>
                          {e.referenceNumber && <p className="font-mono text-slate-500">Ref: {e.referenceNumber}</p>}
                        </td>
                        <td className="px-4 py-3 align-top text-right font-mono text-xs font-semibold text-slate-900">
                          {formatMoney(e.amount, e.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                )}
              </table>
            </div>
          </SectionCard>
        )}

        {/* ── TAB 4: SHIPMENT PROFITABILITY ── */}
        {tab === 'profitability' && !isTransporter && (
          <SectionCard
            title="Shipment Profitability Analysis"
            subtitle="Direct freight revenue minus fuel, transporter payouts, and corridor operating costs."
            noPadding
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Shipment &amp; Corridor</th>
                    <th className="px-4 py-3 text-right">Freight Revenue</th>
                    <th className="px-4 py-3 text-right">Fuel</th>
                    <th className="px-4 py-3 text-right">Transporter</th>
                    <th className="px-4 py-3 text-right">Other Costs</th>
                    <th className="px-4 py-3 text-right">Net Margin</th>
                    <th className="px-4 py-3 text-right">Margin %</th>
                  </tr>
                </thead>
                {loading ? (
                  <SkeletonTable rows={5} cols={7} />
                ) : profitability.length === 0 ? (
                  <tbody>
                    <tr>
                      <td colSpan={7}>
                        <EmptyState
                          title="No shipment profitability data yet"
                          description="Book shipments and attach trip expenses to see per-shipment profitability."
                        />
                      </td>
                    </tr>
                  </tbody>
                ) : (
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {profitability.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 align-top">
                          <Link
                            to={`/shipments/${row.id}`}
                            className="font-mono text-xs font-semibold text-[#0F2942] hover:underline"
                          >
                            {row.trackingNumber}
                          </Link>
                          <p className="text-xs text-slate-700 mt-0.5">
                            {row.originCity} → {row.destCity}
                          </p>
                          <p className="text-[11px] text-slate-500">{row.shipperName}</p>
                        </td>
                        <td className="px-4 py-3 align-top text-right font-mono text-xs font-medium text-slate-900">
                          {formatMoney(row.freightRevenue, settings.defaultCurrency)}
                        </td>
                        <td className="px-4 py-3 align-top text-right font-mono text-xs text-slate-600">
                          {formatMoney(row.fuelCost, settings.defaultCurrency)}
                        </td>
                        <td className="px-4 py-3 align-top text-right font-mono text-xs text-slate-600">
                          {formatMoney(row.transporterCost, settings.defaultCurrency)}
                        </td>
                        <td className="px-4 py-3 align-top text-right font-mono text-xs text-slate-600">
                          {formatMoney(row.otherExpenses, settings.defaultCurrency)}
                        </td>
                        <td
                          className={`px-4 py-3 align-top text-right font-mono text-xs font-semibold ${
                            row.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatMoney(row.netProfit, settings.defaultCurrency)}
                        </td>
                        <td
                          className={`px-4 py-3 align-top text-right font-mono text-xs font-semibold ${
                            row.marginPct >= 20
                              ? 'text-emerald-700'
                              : row.marginPct >= 0
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {row.marginPct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                )}
              </table>
            </div>
          </SectionCard>
        )}
      </div>

      {/* ── MODAL: ISSUE INVOICE ── */}
      <Modal
        open={showCreateInvoice}
        onClose={() => setShowCreateInvoice(false)}
        title="Issue Customer Invoice"
        subtitle="Sequential invoice number is generated automatically from Company Settings."
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <FormField label="Shipment" required>
            <select
              required
              value={invForm.shipmentId}
              onChange={(e) => handleShipmentSelectForInvoice(e.target.value)}
              className="bcl-input"
            >
              <option value="">Select shipment...</option>
              {shipments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.trackingNumber} — {s.originCity} → {s.destCity} ({s.shipperName})
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="Bill To Client" required>
            <select
              required
              value={invForm.companyId}
              onChange={(e) => setInvForm({ ...invForm, companyId: e.target.value })}
              className="bcl-input"
            >
              <option value="">Select customer...</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Freight Amount" required>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={invForm.freightAmount}
                onChange={(e) => setInvForm({ ...invForm, freightAmount: e.target.value })}
                className="bcl-input font-mono"
              />
            </FormField>
            <FormField label="Other / Handling Charges">
              <input
                type="number"
                min="0"
                step="any"
                value={invForm.otherCharges}
                onChange={(e) => setInvForm({ ...invForm, otherCharges: e.target.value })}
                className="bcl-input font-mono"
              />
            </FormField>
            <FormField label="VAT Rate (%)">
              <input
                type="number"
                min="0"
                max="50"
                step="0.5"
                value={invForm.vatRate}
                onChange={(e) => setInvForm({ ...invForm, vatRate: e.target.value })}
                className="bcl-input font-mono"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Currency">
              <select
                value={invForm.currency}
                onChange={(e) => setInvForm({ ...invForm, currency: e.target.value })}
                className="bcl-input"
              >
                <option value="UGX">UGX</option>
                <option value="USD">USD</option>
                <option value="KES">KES</option>
                <option value="TZS">TZS</option>
                <option value="RWF">RWF</option>
              </select>
            </FormField>
            <FormField label="Invoice Date" required>
              <input
                type="date"
                required
                value={invForm.invoiceDate}
                onChange={(e) => setInvForm({ ...invForm, invoiceDate: e.target.value })}
                className="bcl-input"
              />
            </FormField>
            <FormField label="Due Date">
              <input
                type="date"
                value={invForm.dueDate}
                onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })}
                className="bcl-input"
              />
            </FormField>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 text-xs space-y-1">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono">{formatMoney(invSubtotal, invForm.currency)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>VAT ({invForm.vatRate || 0}%)</span>
              <span className="font-mono">{formatMoney(invVatAmt, invForm.currency)}</span>
            </div>
            <div className="flex justify-between font-semibold text-slate-900 pt-1.5 border-t border-slate-200 text-sm">
              <span>Invoice Total</span>
              <span className="font-mono">{formatMoney(invTotal, invForm.currency)}</span>
            </div>
          </div>

          <FormField label="Invoice Notes">
            <textarea
              rows={2}
              value={invForm.notes}
              onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })}
              placeholder="Optional cargo reference, border clearance breakdown, or PO number"
              className="bcl-input"
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowCreateInvoice(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Issuing...' : 'Issue Invoice'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ── MODAL: RECORD PAYMENT ── */}
      <Modal
        open={showRecordPayment}
        onClose={() => setShowRecordPayment(false)}
        title="Record Customer Payment"
        subtitle="Supports partial or full settlements via Cash, Bank Transfer, Cheque, MTN Mobile Money, or Airtel Money."
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <FormField label="Invoice" required>
            <select
              required
              value={payForm.invoiceId}
              onChange={(e) => {
                const inv = invoices.find((i) => i.id === e.target.value);
                setPayForm((prev) => ({
                  ...prev,
                  invoiceId: e.target.value,
                  amount: inv ? String(inv.balanceDue) : prev.amount,
                  currency: inv?.currency || prev.currency,
                  payerName: inv?.companyName || prev.payerName,
                }));
              }}
              className="bcl-input"
            >
              <option value="">Select open invoice...</option>
              {invoices
                .filter((i) => i.status !== 'CANCELLED' && i.balanceDue > 0)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.invoiceNumber} — {i.companyName} (Bal: {formatMoney(i.balanceDue, i.currency)})
                  </option>
                ))}
            </select>
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Amount Received" required>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                className="bcl-input font-mono"
              />
            </FormField>
            <FormField label="Payment Date" required>
              <input
                type="date"
                required
                value={payForm.paymentDate}
                onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
                className="bcl-input"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Payment Channel" required>
              <select
                value={payForm.paymentMethod}
                onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
                className="bcl-input"
              >
                {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Transaction / Receipt Reference" hint="Bank EFT ref, MTN MoMo ID, Airtel ID, or Cash voucher">
              <input
                type="text"
                value={payForm.referenceNumber}
                onChange={(e) => setPayForm({ ...payForm, referenceNumber: e.target.value })}
                placeholder="e.g. MOMO-260320-88412"
                className="bcl-input font-mono"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Payer Name">
              <input
                type="text"
                value={payForm.payerName}
                onChange={(e) => setPayForm({ ...payForm, payerName: e.target.value })}
                className="bcl-input"
              />
            </FormField>
            <FormField label="Payer Phone (+256)">
              <input
                type="text"
                value={payForm.payerPhone}
                onChange={(e) => setPayForm({ ...payForm, payerPhone: e.target.value })}
                placeholder="+256 7XX XXX XXX"
                className="bcl-input"
              />
            </FormField>
          </div>

          <FormField label="Reconciliation Notes">
            <textarea
              rows={2}
              value={payForm.notes}
              onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
              className="bcl-input"
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowRecordPayment(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Payment'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ── MODAL: RECORD EXPENSE ── */}
      <Modal
        open={showCreateExpense}
        onClose={() => setShowCreateExpense(false)}
        title="Record Operating Expense"
        subtitle="Link costs to a shipment, vehicle, or transporter to compute true net margins."
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Expense Category" required>
              <select
                value={expForm.category}
                onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                className="bcl-input"
              >
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Expense Date" required>
              <input
                type="date"
                required
                value={expForm.expenseDate}
                onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })}
                className="bcl-input"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Amount" required>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={expForm.amount}
                onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                className="bcl-input font-mono"
              />
            </FormField>
            <FormField label="Currency">
              <select
                value={expForm.currency}
                onChange={(e) => setExpForm({ ...expForm, currency: e.target.value })}
                className="bcl-input"
              >
                <option value="UGX">UGX</option>
                <option value="USD">USD</option>
                <option value="KES">KES</option>
                <option value="TZS">TZS</option>
                <option value="RWF">RWF</option>
              </select>
            </FormField>
            <FormField label="Payment Method">
              <select
                value={expForm.paymentMethod}
                onChange={(e) => setExpForm({ ...expForm, paymentMethod: e.target.value })}
                className="bcl-input"
              >
                {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <FormField label="Description" required>
            <input
              type="text"
              required
              value={expForm.description}
              onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
              placeholder="e.g. Diesel refill at Jinja depot (420L) or Malaba border handling fee"
              className="bcl-input"
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Linked Shipment (Optional)">
              <select
                value={expForm.shipmentId}
                onChange={(e) => setExpForm({ ...expForm, shipmentId: e.target.value })}
                className="bcl-input"
              >
                <option value="">None</option>
                {shipments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.trackingNumber} ({s.originCity}→{s.destCity})
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Linked Vehicle (Optional)">
              <select
                value={expForm.vehicleId}
                onChange={(e) => setExpForm({ ...expForm, vehicleId: e.target.value })}
                className="bcl-input"
              >
                <option value="">None</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registrationNo}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Transporter Payee (Optional)">
              <select
                value={expForm.transporterCompanyId}
                onChange={(e) => setExpForm({ ...expForm, transporterCompanyId: e.target.value })}
                className="bcl-input"
              >
                <option value="">None</option>
                {companies
                  .filter((c) => ['TRANSPORTER', 'BOTH', 'BROKER'].includes(c.type))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </FormField>
          </div>

          <FormField label="Receipt / Mobile Money / Voucher Reference">
            <input
              type="text"
              value={expForm.referenceNumber}
              onChange={(e) => setExpForm({ ...expForm, referenceNumber: e.target.value })}
              placeholder="Voucher or transaction ID"
              className="bcl-input font-mono"
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowCreateExpense(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Expense'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ── SAFE REACT PRINTABLE INVOICE VIEW (Zero window.open / document.write) ── */}
      {printInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 overflow-y-auto p-4 sm:p-8 print:static print:bg-white print:p-0">
          <div className="max-w-3xl mx-auto bg-white rounded-lg border border-slate-200 shadow-2xl print-surface">
            {/* Non-printable action bar */}
            <div className="no-print flex items-center justify-between px-6 py-3.5 border-b border-slate-200 bg-slate-50 rounded-t-lg">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <FileText size={16} />
                <span>Invoice Preview — {printInvoice.invoiceNumber}</span>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={() => window.print()}>
                  <Printer size={14} />
                  Print / Save PDF
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setPrintInvoice(null)}>
                  Close
                </Button>
              </div>
            </div>

            {/* Printable corporate invoice layout */}
            <div className="p-8 space-y-6 text-slate-900">
              <div className="flex items-start justify-between gap-6 border-b-2 border-[#0F2942] pb-6">
                <div className="flex items-start gap-4">
                  {settings.logoUrl ? (
                    <img
                      src={settings.logoUrl}
                      alt={settings.companyName}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 object-contain border border-slate-200 rounded p-1"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded bg-[#0F2942] text-white font-display font-bold text-lg flex items-center justify-center shrink-0">
                      BC
                    </div>
                  )}
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#0F2942]">{settings.companyName}</h2>
                    <div className="text-xs text-slate-600 space-y-0.5 mt-1">
                      {settings.address && <p>{settings.address}</p>}
                      {(settings.phone || settings.secondaryPhone) && (
                        <p>Tel: {[settings.phone, settings.secondaryPhone].filter(Boolean).join(' / ')}</p>
                      )}
                      {(settings.email || settings.website) && (
                        <p>{[settings.email, settings.website].filter(Boolean).join(' · ')}</p>
                      )}
                      {settings.registrationNo && <p>Reg. No: {settings.registrationNo}</p>}
                      {settings.tin && <p>TIN: {settings.tin}</p>}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-display text-2xl font-bold tracking-tight text-slate-900">INVOICE</p>
                  <p className="font-mono text-sm font-semibold text-[#0F2942] mt-1">{printInvoice.invoiceNumber}</p>
                  <div className="text-xs text-slate-600 mt-2 space-y-0.5">
                    <p>Date: {formatDateEAT(printInvoice.invoiceDate)}</p>
                    {printInvoice.dueDate && <p>Due Date: {formatDateEAT(printInvoice.dueDate)}</p>}
                    <p>Status: {INVOICE_STATUS_META[printInvoice.status]?.label || printInvoice.status}</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
                <div className="space-y-1">
                  <p className="font-semibold text-slate-500 uppercase tracking-wider">Bill To</p>
                  <p className="text-sm font-semibold text-slate-900">{printInvoice.companyName}</p>
                  {printInvoice.companyAddress && <p className="text-slate-600">{printInvoice.companyAddress}</p>}
                  {printInvoice.companyPhone && <p className="text-slate-600">Tel: {printInvoice.companyPhone}</p>}
                  {printInvoice.companyEmail && <p className="text-slate-600">{printInvoice.companyEmail}</p>}
                  {printInvoice.companyTin && <p className="text-slate-600">TIN: {printInvoice.companyTin}</p>}
                </div>
                <div className="space-y-1 sm:text-right">
                  <p className="font-semibold text-slate-500 uppercase tracking-wider">Shipment Reference</p>
                  <p className="font-mono text-sm font-semibold text-slate-900">{printInvoice.trackingNumber}</p>
                  <p className="text-slate-700">
                    {printInvoice.originCity}, {printInvoice.originCountry} → {printInvoice.destCity},{' '}
                    {printInvoice.destCountry}
                  </p>
                  <p className="text-slate-600">Shipment Ref: {printInvoice.shipmentNumber}</p>
                  {printInvoice.waybillNo && <p className="text-slate-600">Waybill / B/L: {printInvoice.waybillNo}</p>}
                </div>
              </div>

              {/* Line items table */}
              <table className="w-full text-left border-collapse border border-slate-200 text-sm">
                <thead>
                  <tr className="bg-slate-100 text-xs font-semibold text-slate-700 border-b border-slate-200">
                    <th className="px-4 py-2.5">Description</th>
                    <th className="px-4 py-2.5 text-right">Amount ({printInvoice.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        Freight &amp; Haulage Services ({printInvoice.originCity} → {printInvoice.destCity})
                      </p>
                      <p className="text-xs text-slate-500">Tracking: {printInvoice.trackingNumber}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {formatMoney(printInvoice.freightAmount, printInvoice.currency)}
                    </td>
                  </tr>
                  {Number(printInvoice.otherCharges) > 0 && (
                    <tr>
                      <td className="px-4 py-3 text-slate-800">Handling, Documentation &amp; Ancillary Charges</td>
                      <td className="px-4 py-3 text-right font-mono">
                        {formatMoney(printInvoice.otherCharges, printInvoice.currency)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Totals block */}
              <div className="flex justify-end">
                <div className="w-full sm:w-80 space-y-1.5 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono">
                      {formatMoney(
                        Number(printInvoice.freightAmount) + Number(printInvoice.otherCharges),
                        printInvoice.currency
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>VAT ({printInvoice.vatRate}%)</span>
                    <span className="font-mono">{formatMoney(printInvoice.vatAmount, printInvoice.currency)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 text-base pt-2 border-t border-slate-300">
                    <span>Total Amount</span>
                    <span className="font-mono">{formatMoney(printInvoice.totalAmount, printInvoice.currency)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 text-xs">
                    <span>Amount Paid</span>
                    <span className="font-mono">{formatMoney(printInvoice.paidAmount, printInvoice.currency)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-slate-900 text-sm pt-1 border-t border-slate-200">
                    <span>Balance Due</span>
                    <span className="font-mono">{formatMoney(printInvoice.balanceDue, printInvoice.currency)}</span>
                  </div>
                </div>
              </div>

              {/* Payment history if any */}
              {invoicePayments.length > 0 && (
                <div className="pt-4 border-t border-slate-200">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                    Recorded Settlements
                  </p>
                  <div className="space-y-1 text-xs">
                    {invoicePayments.map((p) => (
                      <div key={p.id} className="flex justify-between text-slate-700">
                        <span>
                          {formatDateEAT(p.paymentDate)} · {PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}
                          {p.referenceNumber ? ` (Ref: ${p.referenceNumber})` : ''}
                        </span>
                        <span className="font-mono font-medium">{formatMoney(p.amount, p.currency)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Payment instructions & terms from CompanySettings */}
              {(settings.paymentInstructions || settings.invoiceTerms || printInvoice.notes) && (
                <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-slate-600">
                  {settings.paymentInstructions && (
                    <div>
                      <p className="font-semibold text-slate-800 mb-1">Payment Instructions</p>
                      <p className="whitespace-pre-line">{settings.paymentInstructions}</p>
                    </div>
                  )}
                  {(settings.invoiceTerms || printInvoice.notes) && (
                    <div>
                      <p className="font-semibold text-slate-800 mb-1">Terms &amp; Notes</p>
                      {settings.invoiceTerms && <p className="whitespace-pre-line">{settings.invoiceTerms}</p>}
                      {printInvoice.notes && <p className="mt-1 text-slate-700">{printInvoice.notes}</p>}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
