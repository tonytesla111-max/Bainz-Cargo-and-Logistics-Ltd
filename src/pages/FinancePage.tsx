import { ArrowDownLeft, ArrowUpRight, CheckCircle2, CreditCard, FileMinus, FileSpreadsheet, Layers, Plus, Printer, Receipt, Trash2, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { PiloTabHero } from '../components/PiloTabHero';
import { AlertBanner, Button, EmptyState, FormField, Modal, SectionCard, StatusText } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { useRegisterTabCreateAction } from '../lib/tabAction';
import {
  CURRENCIES,
  EXPENSE_CATEGORY_LABELS,
  FINANCIAL_STATUS_META,
  formatDate,
  formatMoney,
  formatUgx,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  todayIsoDate,
} from '../lib/format';

interface CustomerInvoice {
  id: string;
  invoiceNumber: string;
  shipmentId: string;
  trackingNumber: string;
  originCity: string;
  destCity: string;
  customerId: string;
  customerName: string;
  customerAddress?: string | null;
  customerPhone?: string | null;
  customerTin?: string | null;
  subtotal: number;
  vatRate: number;
  vatAmount: number;
  creditNotesTotal: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  currency: string;
  exchangeRate: number;
  convertedTotalUgx: number;
  status: string;
  invoiceDate: string;
  dueDate?: string | null;
  items: Array<{ id: string; description: string; quantity: number; unitPrice: number; lineTotal: number }>;
  creditNotes: Array<{ id: string; creditNoteNumber: string; amount: number; reason: string; issuedAt: string }>;
}

interface CustomerPayment {
  id: string;
  receiptNumber: string;
  invoiceNumber: string;
  customerName: string;
  amount: number;
  currency: string;
  convertedAmountUgx: number;
  paymentMethod: string;
  referenceNumber?: string | null;
  paymentDate: string;
  reconciliationStatus: string;
}

interface TransporterInvoice {
  id: string;
  supplierInvoiceNo: string;
  shipmentId: string;
  trackingNumber: string;
  transporterId: string;
  transporterName: string;
  bankName?: string | null;
  bankAccountNo?: string | null;
  mobileMoneyNumber?: string | null;
  amount: number;
  paidAmount: number;
  balanceDue: number;
  currency: string;
  exchangeRate: number;
  convertedAmountUgx: number;
  status: string;
  invoiceDate: string;
}

interface TransporterPayment {
  id: string;
  voucherNumber: string;
  supplierInvoiceNo: string;
  transporterName: string;
  trackingNumber: string;
  amount: number;
  currency: string;
  convertedAmountUgx: number;
  paymentMethod: string;
  referenceNumber?: string | null;
  paymentDate: string;
}

interface ExpenseRow {
  id: string;
  trackingNumber: string;
  category: string;
  vendorName?: string | null;
  clearingAgentName?: string | null;
  description: string;
  amount: number;
  paidAmount: number;
  paymentStatus: string;
  currency: string;
  convertedAmountUgx: number;
  expenseDate: string;
}

interface ProfitRow {
  id: string;
  trackingNumber: string;
  customerName: string;
  originCity: string;
  destCity: string;
  shipmentMode: string;
  revenueBasisUgx: number;
  customerReceivedUgx: number;
  transporterBilledUgx: number;
  clearingCostUgx: number;
  handlingCostUgx: number;
  otherCostUgx: number;
  totalAccruedCostsUgx: number;
  grossContributionUgx: number;
  grossMarginPct: number;
  cashContributionUgx: number;
}

interface ShipmentOpt {
  id: string;
  trackingNumber: string;
  customerId: string;
  customerName: string;
  originCity: string;
  destCity: string;
}

interface TransporterOpt {
  id: string;
  businessName: string;
}

export function FinancePage() {
  const { hasRole, branding } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canFinance = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE');

  const [tab, setTab] = useState<'ar_invoices' | 'ar_payments' | 'ap_invoices' | 'ap_payments' | 'expenses' | 'profitability'>('ar_invoices');
  const [arInvoices, setArInvoices] = useState<CustomerInvoice[]>([]);
  const [arPayments, setArPayments] = useState<CustomerPayment[]>([]);
  const [apInvoices, setApInvoices] = useState<TransporterInvoice[]>([]);
  const [apPayments, setApPayments] = useState<TransporterPayment[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [profitRows, setProfitRows] = useState<ProfitRow[]>([]);
  const [shipments, setShipments] = useState<ShipmentOpt[]>([]);
  const [transporters, setTransporters] = useState<TransporterOpt[]>([]);
  const [companyMeta, setCompanyMeta] = useState<Record<string, string | null>>({});

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modals
  const [printInvoice, setPrintInvoice] = useState<CustomerInvoice | null>(null);
  const [newArOpen, setNewArOpen] = useState(false);
  const [payArTarget, setPayArTarget] = useState<CustomerInvoice | null>(null);
  const [creditTarget, setCreditTarget] = useState<CustomerInvoice | null>(null);
  const [newApOpen, setNewApOpen] = useState(false);
  const [payApTarget, setPayApTarget] = useState<TransporterInvoice | null>(null);
  const [newExpOpen, setNewExpOpen] = useState(false);

  // New Customer Invoice state
  const [arShipmentId, setArShipmentId] = useState('');
  const [arCurrency, setArCurrency] = useState('UGX');
  const [arFx, setArFx] = useState('1');
  const [arVat, setArVat] = useState('0');
  const [arDate, setArDate] = useState(todayIsoDate());
  const [arDue, setArDue] = useState('');
  const [arItems, setArItems] = useState([{ description: 'Freight Forwarding & Transport Coordination', quantity: '1', unitPrice: '8500000' }]);

  // Customer Payment state
  const [pAmount, setPAmount] = useState('');
  const [pMethod, setPMethod] = useState('BANK_TRANSFER');
  const [pRef, setPRef] = useState('');
  const [pDate, setPDate] = useState(todayIsoDate());

  // Credit Note state
  const [cnAmount, setCnAmount] = useState('');
  const [cnReason, setCnReason] = useState('');

  // Transporter Invoice state
  const [apNo, setApNo] = useState('');
  const [apShipmentId, setApShipmentId] = useState('');
  const [apTransporterId, setApTransporterId] = useState('');
  const [apAmount, setApAmount] = useState('');
  const [apCurrency, setApCurrency] = useState('UGX');
  const [apFx, setApFx] = useState('1');
  const [apDate, setApDate] = useState(todayIsoDate());

  // Transporter Settlement state
  const [tpAmount, setTpAmount] = useState('');
  const [tpMethod, setTpMethod] = useState('BANK_TRANSFER');
  const [tpRef, setTpRef] = useState('');
  const [tpDate, setTpDate] = useState(todayIsoDate());

  // Direct Expense state
  const [exShipmentId, setExShipmentId] = useState('');
  const [exCategory, setExCategory] = useState('CLEARING_AGENT');
  const [exVendor, setExVendor] = useState('');
  const [exDesc, setExDesc] = useState('');
  const [exAmount, setExAmount] = useState('');
  const [exPaid, setExPaid] = useState('0');
  const [exCurrency, setExCurrency] = useState('UGX');
  const [exFx, setExFx] = useState('1');
  const [exDate, setExDate] = useState(todayIsoDate());

  const loadAll = useCallback(async () => {
    try {
      const [ci, cp, ti, tp, ex, sh, tr, stg] = await Promise.all([
        api.get<{ data: CustomerInvoice[] }>('/finance/customer-invoices'),
        api.get<{ data: CustomerPayment[] }>('/finance/customer-payments'),
        api.get<{ data: TransporterInvoice[] }>('/finance/transporter-invoices'),
        canFinance ? api.get<{ data: TransporterPayment[] }>('/finance/transporter-payments') : Promise.resolve({ data: [] }),
        api.get<{ data: ExpenseRow[] }>('/finance/expenses'),
        api.get<{ data: ShipmentOpt[] }>('/shipments'),
        api.get<{ data: TransporterOpt[] }>('/transporters'),
        api.get<Record<string, string | null>>('/settings'),
      ]);
      setArInvoices(ci.data || []);
      setArPayments(cp.data || []);
      setApInvoices(ti.data || []);
      setApPayments(tp.data || []);
      setExpenses(ex.data || []);
      setShipments(sh.data || []);
      setTransporters(tr.data || []);
      setCompanyMeta(stg || {});
      if (canFinance) {
        const pf = await api.get<{ data: ProfitRow[] }>('/finance/profitability');
        setProfitRows(pf.data || []);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load financial ledgers.');
    }
  }, [canFinance]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const newAction = searchParams.get('new');
    if (!newAction) return;
    if (newAction === 'ar_invoice' && canFinance) {
      setTab('ar_invoices');
      setArShipmentId((prev) => prev || shipments[0]?.id || '');
      setNewArOpen(true);
    } else if (newAction === 'expense' && canFinance) {
      setTab('expenses');
      setExShipmentId((prev) => prev || shipments[0]?.id || '');
      setNewExpOpen(true);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, canFinance, shipments]);

  useRegisterTabCreateAction(
    canFinance
      ? tab === 'ap_invoices' || tab === 'ap_payments'
        ? {
            label: 'Log Bill',
            onTrigger: () => {
              setApShipmentId(shipments[0]?.id || '');
              setApTransporterId(transporters[0]?.id || '');
              setNewApOpen(true);
            },
          }
        : tab === 'expenses'
          ? {
              label: 'Log Expense',
              onTrigger: () => {
                setExShipmentId(shipments[0]?.id || '');
                setNewExpOpen(true);
              },
            }
          : {
              label: 'Issue Invoice',
              onTrigger: () => {
                setArShipmentId(shipments[0]?.id || '');
                setNewArOpen(true);
              },
            }
      : null,
    [canFinance, tab, shipments, transporters]
  );

  useEffect(() => {
    if (newArOpen && !arShipmentId && shipments[0]?.id) {
      setArShipmentId(shipments[0].id);
    }
    if (newExpOpen && !exShipmentId && shipments[0]?.id) {
      setExShipmentId(shipments[0].id);
    }
  }, [newArOpen, arShipmentId, newExpOpen, exShipmentId, shipments]);

  const handleCreateArInvoice = async (e: FormEvent) => {
    e.preventDefault();
    const sh = shipments.find((s) => s.id === arShipmentId);
    if (!sh) return;
    setError(null);
    try {
      await api.post('/finance/customer-invoices', {
        shipmentId: sh.id,
        customerId: sh.customerId,
        vatRate: Number(arVat) || 0,
        currency: arCurrency,
        exchangeRate: arCurrency === 'UGX' ? 1 : Number(arFx) || 1,
        invoiceDate: arDate,
        dueDate: arDue || null,
        items: arItems.map((i) => ({ description: i.description, quantity: Number(i.quantity) || 1, unitPrice: Number(i.unitPrice) || 0 })),
      });
      setNewArOpen(false);
      setSuccess('Customer invoice issued.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to issue customer invoice.');
    }
  };

  const handleRecordArPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payArTarget) return;
    setError(null);
    try {
      await api.post('/finance/customer-payments', {
        invoiceId: payArTarget.id,
        amount: Number(pAmount),
        currency: payArTarget.currency,
        exchangeRate: payArTarget.exchangeRate,
        paymentMethod: pMethod,
        referenceNumber: pRef || null,
        paymentDate: pDate,
      });
      setPayArTarget(null);
      setPRef('');
      setSuccess('Customer payment recorded and invoice balance reconciled.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record payment.');
    }
  };

  const handleIssueCreditNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!creditTarget) return;
    setError(null);
    try {
      await api.post(`/finance/customer-invoices/${creditTarget.id}/credit-note`, {
        amount: Number(cnAmount),
        reason: cnReason,
      });
      setCreditTarget(null);
      setCnAmount('');
      setCnReason('');
      setSuccess('Credit note issued and receivable balance adjusted.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to issue credit note.');
    }
  };

  const handleCreateApInvoice = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/finance/transporter-invoices', {
        supplierInvoiceNo: apNo,
        shipmentId: apShipmentId,
        transporterId: apTransporterId,
        amount: Number(apAmount),
        currency: apCurrency,
        exchangeRate: apCurrency === 'UGX' ? 1 : Number(apFx) || 1,
        invoiceDate: apDate,
      });
      setNewApOpen(false);
      setApNo('');
      setApAmount('');
      setSuccess('Transporter supplier invoice logged.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to log transporter invoice.');
    }
  };

  const handleApproveAp = async (id: string, status: 'APPROVED' | 'DISPUTED') => {
    setError(null);
    try {
      await api.patch(`/finance/transporter-invoices/${id}/approve`, { status });
      setSuccess(`Transporter invoice marked ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Approval update failed.');
    }
  };

  const handleRecordApPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payApTarget) return;
    setError(null);
    try {
      await api.post('/finance/transporter-payments', {
        transporterInvoiceId: payApTarget.id,
        amount: Number(tpAmount),
        currency: payApTarget.currency,
        exchangeRate: payApTarget.exchangeRate,
        paymentMethod: tpMethod,
        referenceNumber: tpRef || null,
        paymentDate: tpDate,
      });
      setPayApTarget(null);
      setTpRef('');
      setSuccess('Transporter settlement payout recorded.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record transporter settlement.');
    }
  };

  const handleCreateExpense = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/finance/expenses', {
        shipmentId: exShipmentId,
        category: exCategory,
        vendorName: exVendor || null,
        description: exDesc,
        amount: Number(exAmount),
        paidAmount: Number(exPaid) || 0,
        currency: exCurrency,
        exchangeRate: exCurrency === 'UGX' ? 1 : Number(exFx) || 1,
        expenseDate: exDate,
      });
      setNewExpOpen(false);
      setExDesc('');
      setExAmount('');
      setSuccess('Direct shipment expense recorded.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record expense.');
    }
  };

  const handleSettleExpense = async (exp: ExpenseRow) => {
    const remaining = Math.max(0, exp.amount - exp.paidAmount);
    if (remaining <= 0) return;
    try {
      await api.patch(`/finance/expenses/${exp.id}/pay`, {
        paidAmount: remaining,
        paymentMethod: 'BANK_TRANSFER',
      });
      setSuccess('Direct expense settled.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to settle expense.');
    }
  };

  const totalArUgx = arInvoices.reduce((s, i) => s + Number(i.convertedTotalUgx || 0), 0);
  const totalArDueUgx = arInvoices.reduce((s, i) => s + Number(i.balanceDue || 0) * Number(i.exchangeRate || 1), 0);
  const arCollectedPct = totalArUgx > 0 ? Math.max(0, Math.min(100, Math.round(((totalArUgx - totalArDueUgx) / totalArUgx) * 100))) : 0;

  const totalApUgx = apInvoices.reduce((s, i) => s + Number(i.convertedAmountUgx || 0), 0);
  const totalExpUgx = expenses.reduce((s, e) => s + Number(e.convertedAmountUgx || 0), 0);
  const totalProfitUgx = profitRows.reduce((s, p) => s + Number(p.grossContributionUgx || 0), 0);
  const avgMarginPct =
    profitRows.length > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(profitRows.reduce((s, p) => s + Number(p.grossMarginPct || 0), 0) / profitRows.length)
          )
        )
      : arCollectedPct;

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <PiloTabHero
          title="Finance & Dual Ledgers"
          subtitle="Receivables (AR), Transporter Payables (AP), expenses & margins"
          primaryAction={
            canFinance
              ? tab === 'ap_invoices' || tab === 'ap_payments'
                ? {
                    title: 'Log Transporter Bill',
                    subtitle: 'Record supplier invoice for management approval',
                    onClick: () => {
                      setApShipmentId(shipments[0]?.id || '');
                      setApTransporterId(transporters[0]?.id || '');
                      setNewApOpen(true);
                    },
                  }
                : tab === 'expenses'
                  ? {
                      title: 'Log Direct Expense',
                      subtitle: 'Record duties, border fees & handling outlays',
                      onClick: () => {
                        setExShipmentId(shipments[0]?.id || '');
                        setNewExpOpen(true);
                      },
                    }
                  : {
                      title: 'Issue Customer Invoice',
                      subtitle: 'Generate VAT-compliant receivable',
                      onClick: () => {
                        setArShipmentId(shipments[0]?.id || '');
                        setNewArOpen(true);
                      },
                    }
              : undefined
          }
          leftMetric={{
            value: tab === 'ap_invoices' || tab === 'ap_payments' ? formatUgx(totalApUgx) : formatUgx(totalArDueUgx),
            label: tab === 'ap_invoices' || tab === 'ap_payments' ? 'Total AP Billed' : 'Open AR Balance',
            subtext: `${arInvoices.length} AR · ${apInvoices.length} AP · ${formatUgx(totalExpUgx)} exp`,
          }}
          rightMetric={{
            value: tab === 'profitability' ? formatUgx(totalProfitUgx) : `${arCollectedPct}%`,
            label: tab === 'profitability' ? 'Gross Contribution' : 'AR Collection Rate',
            subtext: tab === 'profitability' ? `${avgMarginPct}% avg margin` : `${arPayments.length} receipts logged`,
            progressPct: tab === 'profitability' ? avgMarginPct : arCollectedPct,
          }}
          tabs={[
            { id: 'ar_invoices', label: 'AR Invoices', icon: Receipt, badge: arInvoices.length },
            { id: 'ar_payments', label: 'AR Receipts', icon: ArrowDownLeft, badge: arPayments.length },
            { id: 'ap_invoices', label: 'AP Bills', icon: FileSpreadsheet, badge: apInvoices.length },
            { id: 'ap_payments', label: 'AP Payouts', icon: ArrowUpRight, badge: apPayments.length },
            { id: 'expenses', label: 'Expenses', icon: Layers, badge: expenses.length },
            { id: 'profitability', label: 'Margins', icon: TrendingUp, badge: profitRows.length },
          ]}
          activeTab={tab}
          onTabChange={(id) => setTab(id as typeof tab)}
        />

        <AlertBanner type="error" message={error} onClose={() => setError(null)} />
        <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

        {/* TAB 1: CUSTOMER INVOICES (AR) */}
        {tab === 'ar_invoices' && (
          <SectionCard
            title="Customer Invoices (Accounts Receivable)"
            action={
              canFinance && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setArShipmentId(shipments[0]?.id || '');
                    setNewArOpen(true);
                  }}
                >
                  <Plus size={13} /> Issue Invoice
                </Button>
              )
            }
            noPadding
          >
            {arInvoices.length === 0 ? (
              <EmptyState
                title="No customer invoices issued yet"
                description={
                  shipments.length === 0
                    ? 'Book your first shipment first, then issue a VAT-compliant invoice against it.'
                    : 'Issue your first customer invoice to track receivables, receipts, and credit notes.'
                }
                action={
                  canFinance ? (
                    shipments.length === 0 ? (
                      <Link to="/shipments?new=1">
                        <Button size="sm"><Plus size={13} /> Book First Cargo</Button>
                      </Link>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => {
                          setArShipmentId(shipments[0]?.id || '');
                          setNewArOpen(true);
                        }}
                      >
                        <Plus size={13} /> Issue First Invoice
                      </Button>
                    )
                  ) : undefined
                }
              />
            ) : (
              <>
            <div className="md:hidden divide-y divide-slate-100">
              {arInvoices.map((inv) => {
                const st = FINANCIAL_STATUS_META[inv.status] || { label: inv.status, tone: 'neutral' as const };
                return (
                  <div key={inv.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-[#0B1A2E]">{inv.invoiceNumber}</p>
                        <p className="font-semibold text-slate-800">{inv.customerName}</p>
                      </div>
                      <StatusText label={st.label} tone={st.tone} />
                    </div>
                    <p className="font-mono text-slate-500">{inv.trackingNumber} · {inv.originCity} → {inv.destCity}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#0B1A2E]">
                        Total: {formatMoney(inv.totalAmount, inv.currency)} · Due: {formatMoney(inv.balanceDue, inv.currency)}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setPrintInvoice(inv)}>
                          <Printer size={13} /> Print
                        </Button>
                        {canFinance && inv.balanceDue > 0 && (
                          <>
                            <Button size="sm" onClick={() => { setPayArTarget(inv); setPAmount(String(inv.balanceDue)); }}>
                              <CreditCard size={13} /> Receipt
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => setCreditTarget(inv)}>
                              <FileMinus size={13} /> Credit
                            </Button>
                          </>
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
                    <th className="px-4 py-3 font-medium">Invoice / Date</th>
                    <th className="px-4 py-3 font-medium">Customer &amp; Shipment</th>
                    <th className="px-4 py-3 font-medium text-right">Net Total</th>
                    <th className="px-4 py-3 font-medium text-right">Paid / Balance</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {arInvoices.map((inv) => {
                    const st = FINANCIAL_STATUS_META[inv.status] || { label: inv.status, tone: 'neutral' as const };
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <p className="font-mono font-semibold text-slate-900">{inv.invoiceNumber}</p>
                          <p className="text-slate-500 font-mono">{formatDate(inv.invoiceDate)}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{inv.customerName}</p>
                          <p className="text-slate-500 font-mono">{inv.trackingNumber} · {inv.originCity} → {inv.destCity}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          <p className="font-semibold text-slate-900">{formatMoney(inv.totalAmount, inv.currency)}</p>
                          {inv.currency !== 'UGX' && <p className="text-[11px] text-slate-500">FX {inv.exchangeRate} · {formatUgx(inv.convertedTotalUgx)}</p>}
                          {inv.creditNotesTotal > 0 && <p className="text-[11px] text-amber-700">Credit: -{formatMoney(inv.creditNotesTotal, inv.currency)}</p>}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          <p className="text-emerald-700">Paid: {formatMoney(inv.paidAmount, inv.currency)}</p>
                          <p className={inv.balanceDue > 0 ? 'font-bold text-amber-700' : 'text-slate-500'}>
                            Due: {formatMoney(inv.balanceDue, inv.currency)}
                          </p>
                        </td>
                        <td className="px-4 py-3"><StatusText label={st.label} tone={st.tone} /></td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button size="sm" variant="secondary" onClick={() => setPrintInvoice(inv)}>
                              <Printer size={13} /> Print
                            </Button>
                            {canFinance && inv.balanceDue > 0 && (
                              <>
                                <Button size="sm" onClick={() => { setPayArTarget(inv); setPAmount(String(inv.balanceDue)); }}>
                                  <CreditCard size={13} /> Receipt
                                </Button>
                                <Button size="sm" variant="secondary" onClick={() => setCreditTarget(inv)}>
                                  <FileMinus size={13} /> Credit
                                </Button>
                              </>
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

        {/* TAB 2: CUSTOMER PAYMENTS */}
        {tab === 'ar_payments' && (
          <SectionCard title="Customer Payment Receipts & Reconciliation" noPadding>
            {arPayments.length === 0 ? (
              <EmptyState
                title="No customer payment receipts logged yet"
                description="Once you issue an invoice and record a bank or mobile money receipt, reconciled receipts appear here."
              />
            ) : (
              <>
            <div className="md:hidden divide-y divide-slate-100">
              {arPayments.map((p) => {
                const st = FINANCIAL_STATUS_META[p.reconciliationStatus] || { label: p.reconciliationStatus, tone: 'neutral' as const };
                return (
                  <div key={p.id} className="p-4 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono font-bold text-[#0B1A2E]">{p.receiptNumber} · {formatDate(p.paymentDate)}</span>
                      <StatusText label={st.label} tone={st.tone} />
                    </div>
                    <p className="font-semibold text-slate-800">{p.customerName} ({p.invoiceNumber})</p>
                    <div className="flex justify-between text-slate-600">
                      <span>{PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}</span>
                      <span className="font-mono font-semibold text-emerald-700">{formatMoney(p.amount, p.currency)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-medium">Receipt / Date</th>
                    <th className="px-4 py-3 font-medium">Customer &amp; Invoice</th>
                    <th className="px-4 py-3 font-medium">Method &amp; Reference</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                    <th className="px-4 py-3 font-medium">Reconciliation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {arPayments.map((p) => {
                    const st = FINANCIAL_STATUS_META[p.reconciliationStatus] || { label: p.reconciliationStatus, tone: 'neutral' as const };
                    return (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono">
                          <p className="font-semibold text-slate-900">{p.receiptNumber}</p>
                          <p className="text-slate-500">{formatDate(p.paymentDate)}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{p.customerName}</p>
                          <p className="font-mono text-slate-500">{p.invoiceNumber}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p>{PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}</p>
                          <p className="font-mono text-slate-500">{p.referenceNumber || '—'}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                          {formatMoney(p.amount, p.currency)}
                        </td>
                        <td className="px-4 py-3"><StatusText label={st.label} tone={st.tone} /></td>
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

        {/* TAB 3: TRANSPORTER BILLS (AP) */}
        {tab === 'ap_invoices' && (
          <SectionCard
            title="Transporter Invoices (Accounts Payable)"
            subtitle="Approve supplier bills before issuing settlement payouts"
            action={
              canFinance && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setApShipmentId(shipments[0]?.id || '');
                    setApTransporterId(transporters[0]?.id || '');
                    setNewApOpen(true);
                  }}
                >
                  <Plus size={13} /> Log Bill
                </Button>
              )
            }
            noPadding
          >
            {apInvoices.length === 0 ? (
              <EmptyState
                title="No transporter supplier bills logged yet"
                description="Log incoming invoices from partner transporters here for approval and settlement."
                action={
                  canFinance && shipments.length > 0 && transporters.length > 0 ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setApShipmentId(shipments[0].id);
                        setApTransporterId(transporters[0].id);
                        setNewApOpen(true);
                      }}
                    >
                      <Plus size={13} /> Log First Bill
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
            <div className="md:hidden divide-y divide-slate-100">
              {apInvoices.map((ti) => {
                const st = FINANCIAL_STATUS_META[ti.status] || { label: ti.status, tone: 'neutral' as const };
                return (
                  <div key={ti.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-[#0B1A2E]">{ti.supplierInvoiceNo}</p>
                        <p className="font-semibold text-slate-800">{ti.transporterName} ({ti.trackingNumber})</p>
                      </div>
                      <StatusText label={st.label} tone={st.tone} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#0B1A2E]">
                        Billed: {formatMoney(ti.amount, ti.currency)} · Due: {formatMoney(ti.balanceDue, ti.currency)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {canFinance && ti.status === 'PENDING_APPROVAL' && (
                          <Button size="sm" variant="secondary" onClick={() => handleApproveAp(ti.id, 'APPROVED')}>
                            <CheckCircle2 size={13} /> Approve
                          </Button>
                        )}
                        {canFinance && ['APPROVED', 'PARTIALLY_PAID'].includes(ti.status) && ti.balanceDue > 0 && (
                          <Button size="sm" onClick={() => { setPayApTarget(ti); setTpAmount(String(ti.balanceDue)); }}>
                            Settle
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
                    <th className="px-4 py-3 font-medium">Supplier Bill / Date</th>
                    <th className="px-4 py-3 font-medium">Transporter &amp; Shipment</th>
                    <th className="px-4 py-3 font-medium text-right">Billed / Balance</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {apInvoices.map((ti) => {
                    const st = FINANCIAL_STATUS_META[ti.status] || { label: ti.status, tone: 'neutral' as const };
                    return (
                      <tr key={ti.id}>
                        <td className="px-4 py-3 font-mono">
                          <p className="font-semibold text-slate-900">{ti.supplierInvoiceNo}</p>
                          <p className="text-slate-500">{formatDate(ti.invoiceDate)}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{ti.transporterName}</p>
                          <p className="font-mono text-slate-500">{ti.trackingNumber}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          <p className="font-semibold text-slate-900">{formatMoney(ti.amount, ti.currency)}</p>
                          <p className={ti.balanceDue > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700'}>
                            Due: {formatMoney(ti.balanceDue, ti.currency)}
                          </p>
                        </td>
                        <td className="px-4 py-3"><StatusText label={st.label} tone={st.tone} /></td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canFinance && ti.status === 'PENDING_APPROVAL' && (
                              <Button size="sm" variant="secondary" onClick={() => handleApproveAp(ti.id, 'APPROVED')}>
                                <CheckCircle2 size={13} /> Approve
                              </Button>
                            )}
                            {canFinance && ['APPROVED', 'PARTIALLY_PAID'].includes(ti.status) && ti.balanceDue > 0 && (
                              <Button size="sm" onClick={() => { setPayApTarget(ti); setTpAmount(String(ti.balanceDue)); }}>
                                Settle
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

        {/* TAB 4: TRANSPORTER SETTLEMENTS */}
        {tab === 'ap_payments' && (
          <SectionCard title="Transporter Settlement Vouchers" noPadding>
            {apPayments.length === 0 ? (
              <EmptyState
                title="No transporter payouts issued yet"
                description="Approved transporter supplier bills settled via Bank or Mobile Money generate payment vouchers here."
              />
            ) : (
              <>
            <div className="md:hidden divide-y divide-slate-100">
              {apPayments.map((tp) => (
                <div key={tp.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-mono font-bold text-[#0B1A2E]">{tp.voucherNumber} · {formatDate(tp.paymentDate)}</span>
                    <span className="font-mono font-semibold text-[#0B1A2E]">{formatMoney(tp.amount, tp.currency)}</span>
                  </div>
                  <p className="font-semibold text-slate-800">{tp.transporterName}</p>
                  <p className="font-mono text-slate-500">{tp.supplierInvoiceNo} · {tp.trackingNumber}</p>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-medium">Voucher / Date</th>
                    <th className="px-4 py-3 font-medium">Transporter &amp; Bill</th>
                    <th className="px-4 py-3 font-medium">Method &amp; Ref</th>
                    <th className="px-4 py-3 font-medium text-right">Amount Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {apPayments.map((tp) => (
                    <tr key={tp.id}>
                      <td className="px-4 py-3 font-mono">
                        <p className="font-semibold text-slate-900">{tp.voucherNumber}</p>
                        <p className="text-slate-500">{formatDate(tp.paymentDate)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{tp.transporterName}</p>
                        <p className="font-mono text-slate-500">{tp.supplierInvoiceNo} · {tp.trackingNumber}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p>{PAYMENT_METHOD_LABELS[tp.paymentMethod] || tp.paymentMethod}</p>
                        <p className="font-mono text-slate-500">{tp.referenceNumber || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                        {formatMoney(tp.amount, tp.currency)}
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

        {/* TAB 5: DIRECT SHIPMENT EXPENSES */}
        {tab === 'expenses' && (
          <SectionCard
            title="Clearing, Duties, Handling & Direct Shipment Expenses"
            action={
              canFinance && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setExShipmentId(shipments[0]?.id || '');
                    setNewExpOpen(true);
                  }}
                >
                  <Plus size={13} /> Add Expense
                </Button>
              )
            }
            noPadding
          >
            {expenses.length === 0 ? (
              <EmptyState
                title="No direct shipment expenses logged yet"
                description="Track border duties, clearing fees, port handling, and permits per shipment to measure true gross margin."
                action={
                  canFinance && shipments.length > 0 ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setExShipmentId(shipments[0].id);
                        setNewExpOpen(true);
                      }}
                    >
                      <Plus size={13} /> Log First Expense
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
            <div className="md:hidden divide-y divide-slate-100">
              {expenses.map((ex) => {
                const st = FINANCIAL_STATUS_META[ex.paymentStatus] || { label: ex.paymentStatus, tone: 'neutral' as const };
                return (
                  <div key={ex.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-[#0B1A2E]">{ex.trackingNumber} · {formatDate(ex.expenseDate)}</p>
                        <p className="font-semibold text-slate-800">{EXPENSE_CATEGORY_LABELS[ex.category] || ex.category}</p>
                      </div>
                      <StatusText label={st.label} tone={st.tone} />
                    </div>
                    <p className="text-slate-600">{ex.description}</p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#0B1A2E]">{formatUgx(ex.convertedAmountUgx)}</span>
                      {canFinance && ex.paymentStatus !== 'PAID' && (
                        <Button size="sm" variant="secondary" onClick={() => handleSettleExpense(ex)}>
                          Mark Settled
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date &amp; Shipment</th>
                    <th className="px-4 py-3 font-medium">Category &amp; Description</th>
                    <th className="px-4 py-3 font-medium text-right">Accrued (UGX)</th>
                    <th className="px-4 py-3 font-medium">Payment Status</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expenses.map((ex) => {
                    const st = FINANCIAL_STATUS_META[ex.paymentStatus] || { label: ex.paymentStatus, tone: 'neutral' as const };
                    return (
                      <tr key={ex.id}>
                        <td className="px-4 py-3 font-mono">
                          <p className="font-semibold text-slate-900">{ex.trackingNumber}</p>
                          <p className="text-slate-500">{formatDate(ex.expenseDate)}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{EXPENSE_CATEGORY_LABELS[ex.category] || ex.category}</p>
                          <p className="text-slate-600">{ex.description}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">{formatUgx(ex.convertedAmountUgx)}</td>
                        <td className="px-4 py-3"><StatusText label={st.label} tone={st.tone} /></td>
                        <td className="px-4 py-3 text-right">
                          {canFinance && ex.paymentStatus !== 'PAID' && (
                            <Button size="sm" variant="secondary" onClick={() => handleSettleExpense(ex)}>
                              Mark Settled
                            </Button>
                          )}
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

        {/* TAB 6: SHIPMENT PROFITABILITY */}
        {tab === 'profitability' && (
          <SectionCard
            title="Shipment Gross Contribution (Accrued vs. Cash)"
            subtitle="Revenue minus outsourced transporter bills, clearing agent fees, customs duties, handling, and direct shipment costs"
            noPadding
          >
            {profitRows.length === 0 ? (
              <EmptyState
                title="No shipment profitability data yet"
                description="Book a shipment and log its customer invoice and partner expenses to see real-time gross margin."
              />
            ) : (
              <>
            <div className="md:hidden divide-y divide-slate-100">
              {profitRows.map((r) => (
                <div key={r.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono font-bold text-[#0B1A2E]">{r.trackingNumber}</p>
                      <p className="text-slate-600">{r.customerName} · {r.originCity} → {r.destCity}</p>
                    </div>
                    <span className={`font-mono font-bold ${r.grossContributionUgx >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                      {formatUgx(r.grossContributionUgx)} ({r.grossMarginPct}%)
                    </span>
                  </div>
                  <p className="font-mono text-slate-500">
                    Rev {formatUgx(r.revenueBasisUgx)} · Costs {formatUgx(r.totalAccruedCostsUgx)}
                  </p>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-medium">Shipment &amp; Customer</th>
                    <th className="px-4 py-3 font-medium text-right">Revenue (UGX)</th>
                    <th className="px-4 py-3 font-medium text-right">Transporter</th>
                    <th className="px-4 py-3 font-medium text-right">Clearing &amp; Direct</th>
                    <th className="px-4 py-3 font-medium text-right">Gross Contribution</th>
                    <th className="px-4 py-3 font-medium text-right">Cash Position</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {profitRows.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-slate-900">{r.trackingNumber}</p>
                        <p className="text-slate-600">{r.customerName} · {r.originCity} → {r.destCity}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">{formatUgx(r.revenueBasisUgx)}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">{formatUgx(r.transporterBilledUgx)}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">
                        {formatUgx(r.clearingCostUgx + r.handlingCostUgx + r.otherCostUgx)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono font-bold ${r.grossContributionUgx >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {formatUgx(r.grossContributionUgx)} ({r.grossMarginPct}%)
                      </td>
                      <td className={`px-4 py-3 text-right font-mono ${r.cashContributionUgx >= 0 ? 'text-slate-800' : 'text-amber-700'}`}>
                        {formatUgx(r.cashContributionUgx)}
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
      </div>

      {/* Corporate Print Invoice Modal (Safe @media print — zero window.open/document.write) */}
      <Modal
        open={Boolean(printInvoice)}
        onClose={() => setPrintInvoice(null)}
        title={`Invoice ${printInvoice?.invoiceNumber || ''}`}
        wide
      >
        {printInvoice && (
          <div className="space-y-5 print-surface">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4 gap-4">
              <div className="flex items-start gap-3">
                <BrandMark logoUrl={branding.logoUrl} companyName={branding.companyName} size="lg" />
                <div>
                  <h2 className="font-display text-xl font-bold text-[#0B1A2E]">{branding.companyName}</h2>
                  {companyMeta.address && <p className="text-xs text-slate-600 mt-1">{companyMeta.address}</p>}
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">
                    {[companyMeta.phone, companyMeta.email, companyMeta.tin ? `TIN: ${companyMeta.tin}` : null].filter(Boolean).join(' · ') || 'Configure legal details in Settings'}
                  </p>
                </div>
              </div>
              <div className="text-right text-xs font-mono">
                <p className="font-bold text-base text-slate-900">{printInvoice.invoiceNumber}</p>
                <p className="text-slate-500">Issued: {formatDate(printInvoice.invoiceDate)}</p>
                {printInvoice.dueDate && <p className="text-slate-500">Due: {formatDate(printInvoice.dueDate)}</p>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-slate-500 uppercase font-semibold">Bill To</p>
                <p className="font-bold text-slate-900 mt-1">{printInvoice.customerName}</p>
                {printInvoice.customerAddress && <p className="text-slate-600">{printInvoice.customerAddress}</p>}
                {printInvoice.customerTin && <p className="font-mono text-slate-600">TIN: {printInvoice.customerTin}</p>}
              </div>
              <div className="text-right">
                <p className="text-slate-500 uppercase font-semibold">Shipment Reference</p>
                <p className="font-mono font-bold text-slate-900 mt-1">{printInvoice.trackingNumber}</p>
                <p className="text-slate-600">{printInvoice.originCity} → {printInvoice.destCity}</p>
              </div>
            </div>

            <table className="w-full text-left text-xs border border-slate-200">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Description</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Unit Price</th>
                  <th className="px-3 py-2 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {printInvoice.items.map((it) => (
                  <tr key={it.id}>
                    <td className="px-3 py-2">{it.description}</td>
                    <td className="px-3 py-2 text-right font-mono">{it.quantity}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatMoney(it.unitPrice, printInvoice.currency)}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">{formatMoney(it.lineTotal, printInvoice.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-end">
              <dl className="w-64 space-y-1.5 text-xs font-mono">
                <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd>{formatMoney(printInvoice.subtotal, printInvoice.currency)}</dd></div>
                {printInvoice.vatAmount > 0 && (
                  <div className="flex justify-between"><dt className="text-slate-500">VAT ({printInvoice.vatRate}%)</dt><dd>{formatMoney(printInvoice.vatAmount, printInvoice.currency)}</dd></div>
                )}
                {printInvoice.creditNotesTotal > 0 && (
                  <div className="flex justify-between text-amber-700"><dt>Credit Notes</dt><dd>-{formatMoney(printInvoice.creditNotesTotal, printInvoice.currency)}</dd></div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900">
                  <dt>Total</dt><dd>{formatMoney(printInvoice.totalAmount, printInvoice.currency)}</dd>
                </div>
                <div className="flex justify-between text-emerald-700"><dt>Paid</dt><dd>{formatMoney(printInvoice.paidAmount, printInvoice.currency)}</dd></div>
                <div className="flex justify-between font-bold text-amber-800"><dt>Balance Due</dt><dd>{formatMoney(printInvoice.balanceDue, printInvoice.currency)}</dd></div>
              </dl>
            </div>

            {companyMeta.paymentInstructions && (
              <div className="text-xs text-slate-600 border-t border-slate-200 pt-3">
                <p className="font-semibold text-slate-800">Payment Instructions</p>
                <p className="mt-0.5 whitespace-pre-wrap">{companyMeta.paymentInstructions}</p>
              </div>
            )}

            <div className="flex justify-end gap-2 no-print pt-2">
              <Button variant="secondary" onClick={() => setPrintInvoice(null)}>Close</Button>
              <Button onClick={() => window.print()}><Printer size={14} /> Print / Save PDF</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* New Customer Invoice Modal */}
      <Modal open={newArOpen} onClose={() => setNewArOpen(false)} title="Issue Customer Invoice (AR)" wide>
        <form onSubmit={handleCreateArInvoice} className="space-y-4">
          <FormField label="Shipment" required>
            {shipments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 flex items-center justify-between gap-2">
                <span>No shipments booked yet.</span>
                <Link to="/shipments?new=1" onClick={() => setNewArOpen(false)} className="font-semibold text-[#0B1A2E] underline">
                  Book your first cargo →
                </Link>
              </div>
            ) : (
              <select className="bcl-input" value={arShipmentId} onChange={(e) => setArShipmentId(e.target.value)} required>
                <option value="">Select shipment...</option>
                {shipments.map((s) => (
                  <option key={s.id} value={s.id}>{s.trackingNumber} — {s.customerName} ({s.originCity} → {s.destCity})</option>
                ))}
              </select>
            )}
          </FormField>
          <div className="grid sm:grid-cols-5 gap-3">
            <FormField label="Currency">
              <select className="bcl-input" value={arCurrency} onChange={(e) => setArCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="FX to UGX">
              <input type="number" step="0.01" className="bcl-input font-mono" disabled={arCurrency === 'UGX'} value={arCurrency === 'UGX' ? '1' : arFx} onChange={(e) => setArFx(e.target.value)} />
            </FormField>
            <FormField label="VAT %">
              <input type="number" step="0.1" className="bcl-input font-mono" value={arVat} onChange={(e) => setArVat(e.target.value)} />
            </FormField>
            <FormField label="Invoice Date" required>
              <input type="date" className="bcl-input font-mono" value={arDate} onChange={(e) => setArDate(e.target.value)} required />
            </FormField>
            <FormField label="Due Date">
              <input type="date" className="bcl-input font-mono" value={arDue} onChange={(e) => setArDue(e.target.value)} />
            </FormField>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">Line Items</span>
              <Button type="button" size="sm" variant="secondary" onClick={() => setArItems([...arItems, { description: '', quantity: '1', unitPrice: '0' }])}>
                <Plus size={12} /> Add Line
              </Button>
            </div>
            {arItems.map((it, idx) => (
              <div key={idx} className="grid sm:grid-cols-12 gap-2 items-center">
                <input
                  className="bcl-input text-xs sm:col-span-7"
                  placeholder="Charge description"
                  value={it.description}
                  onChange={(e) => { const next = [...arItems]; next[idx] = { ...it, description: e.target.value }; setArItems(next); }}
                  required
                />
                <input
                  type="number"
                  className="bcl-input text-xs font-mono sm:col-span-2"
                  value={it.quantity}
                  onChange={(e) => { const next = [...arItems]; next[idx] = { ...it, quantity: e.target.value }; setArItems(next); }}
                  required
                />
                <input
                  type="number"
                  step="0.01"
                  className="bcl-input text-xs font-mono sm:col-span-2"
                  value={it.unitPrice}
                  onChange={(e) => { const next = [...arItems]; next[idx] = { ...it, unitPrice: e.target.value }; setArItems(next); }}
                  required
                />
                <button
                  type="button"
                  onClick={() => arItems.length > 1 && setArItems(arItems.filter((_, i) => i !== idx))}
                  className="text-red-600 hover:text-red-800 p-2 sm:col-span-1"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewArOpen(false)}>Cancel</Button>
            <Button type="submit">Issue Customer Invoice</Button>
          </div>
        </form>
      </Modal>

      {/* Customer Receipt Modal */}
      <Modal open={Boolean(payArTarget)} onClose={() => setPayArTarget(null)} title={`Record Customer Receipt · ${payArTarget?.invoiceNumber || ''}`}>
        <form onSubmit={handleRecordArPayment} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label={`Amount Received (${payArTarget?.currency || 'UGX'})`} required>
              <input type="number" step="0.01" className="bcl-input font-mono" value={pAmount} onChange={(e) => setPAmount(e.target.value)} required />
            </FormField>
            <FormField label="Payment Method" required>
              <select className="bcl-input" value={pMethod} onChange={(e) => setPMethod(e.target.value)}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m] || m}</option>)}
              </select>
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Bank / MoMo Transaction Ref">
              <input className="bcl-input font-mono" value={pRef} onChange={(e) => setPRef(e.target.value)} placeholder="Prevents duplicate entries" />
            </FormField>
            <FormField label="Payment Date" required>
              <input type="date" className="bcl-input font-mono" value={pDate} onChange={(e) => setPDate(e.target.value)} required />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPayArTarget(null)}>Cancel</Button>
            <Button type="submit">Record &amp; Reconcile Receipt</Button>
          </div>
        </form>
      </Modal>

      {/* Issue Credit Note Modal */}
      <Modal open={Boolean(creditTarget)} onClose={() => setCreditTarget(null)} title={`Issue Credit Note · ${creditTarget?.invoiceNumber || ''}`}>
        <form onSubmit={handleIssueCreditNote} className="space-y-4">
          <FormField label={`Credit Amount (${creditTarget?.currency || 'UGX'})`} required>
            <input type="number" step="0.01" className="bcl-input font-mono" value={cnAmount} onChange={(e) => setCnAmount(e.target.value)} required />
          </FormField>
          <FormField label="Reason for Credit Note" required>
            <textarea className="bcl-input min-h-[80px]" value={cnReason} onChange={(e) => setCnReason(e.target.value)} required />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreditTarget(null)}>Cancel</Button>
            <Button type="submit">Issue Credit Note</Button>
          </div>
        </form>
      </Modal>

      {/* Log Transporter Bill Modal */}
      <Modal open={newApOpen} onClose={() => setNewApOpen(false)} title="Log Transporter Supplier Invoice (AP)">
        <form onSubmit={handleCreateApInvoice} className="space-y-4">
          <FormField label="Supplier Invoice Number" required>
            <input className="bcl-input font-mono" value={apNo} onChange={(e) => setApNo(e.target.value)} placeholder="e.g. EAH-2026-091" required />
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Transporter" required>
              <select className="bcl-input" value={apTransporterId} onChange={(e) => setApTransporterId(e.target.value)} required>
                {transporters.map((t) => <option key={t.id} value={t.id}>{t.businessName}</option>)}
              </select>
            </FormField>
            <FormField label="Shipment" required>
              <select className="bcl-input" value={apShipmentId} onChange={(e) => setApShipmentId(e.target.value)} required>
                {shipments.map((s) => <option key={s.id} value={s.id}>{s.trackingNumber} — {s.originCity} → {s.destCity}</option>)}
              </select>
            </FormField>
          </div>
          <div className="grid sm:grid-cols-4 gap-3">
            <FormField label="Amount" required>
              <input type="number" step="0.01" className="bcl-input font-mono" value={apAmount} onChange={(e) => setApAmount(e.target.value)} required />
            </FormField>
            <FormField label="Currency">
              <select className="bcl-input" value={apCurrency} onChange={(e) => setApCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="FX to UGX">
              <input type="number" step="0.01" className="bcl-input font-mono" disabled={apCurrency === 'UGX'} value={apCurrency === 'UGX' ? '1' : apFx} onChange={(e) => setApFx(e.target.value)} />
            </FormField>
            <FormField label="Invoice Date" required>
              <input type="date" className="bcl-input font-mono" value={apDate} onChange={(e) => setApDate(e.target.value)} required />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewApOpen(false)}>Cancel</Button>
            <Button type="submit">Log Supplier Invoice</Button>
          </div>
        </form>
      </Modal>

      {/* Settle Transporter Invoice Modal */}
      <Modal open={Boolean(payApTarget)} onClose={() => setPayApTarget(null)} title={`Settle Transporter Bill · ${payApTarget?.supplierInvoiceNo || ''}`}>
        <form onSubmit={handleRecordApPayment} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label={`Settlement Amount (${payApTarget?.currency || 'UGX'})`} required>
              <input type="number" step="0.01" className="bcl-input font-mono" value={tpAmount} onChange={(e) => setTpAmount(e.target.value)} required />
            </FormField>
            <FormField label="Payment Method">
              <select className="bcl-input" value={tpMethod} onChange={(e) => setTpMethod(e.target.value)}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m] || m}</option>)}
              </select>
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Bank / MoMo Reference">
              <input className="bcl-input font-mono" value={tpRef} onChange={(e) => setTpRef(e.target.value)} />
            </FormField>
            <FormField label="Payout Date" required>
              <input type="date" className="bcl-input font-mono" value={tpDate} onChange={(e) => setTpDate(e.target.value)} required />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPayApTarget(null)}>Cancel</Button>
            <Button type="submit">Issue Settlement Voucher</Button>
          </div>
        </form>
      </Modal>

      {/* Log Direct Expense Modal */}
      <Modal open={newExpOpen} onClose={() => setNewExpOpen(false)} title="Log Direct Shipment Expense">
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Shipment" required>
              {shipments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 flex items-center justify-between gap-2">
                  <span>No shipments booked yet.</span>
                  <Link to="/shipments?new=1" onClick={() => setNewExpOpen(false)} className="font-semibold text-[#0B1A2E] underline">
                    Book cargo →
                  </Link>
                </div>
              ) : (
                <select className="bcl-input" value={exShipmentId} onChange={(e) => setExShipmentId(e.target.value)} required>
                  <option value="">Select shipment...</option>
                  {shipments.map((s) => <option key={s.id} value={s.id}>{s.trackingNumber} — {s.originCity} → {s.destCity}</option>)}
                </select>
              )}
            </FormField>
            <FormField label="Expense Category">
              <select className="bcl-input" value={exCategory} onChange={(e) => setExCategory(e.target.value)}>
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Service Provider / Vendor">
              <input className="bcl-input" value={exVendor} onChange={(e) => setExVendor(e.target.value)} placeholder="Clearing agent / Port / Warehouse" />
            </FormField>
            <FormField label="Date" required>
              <input type="date" className="bcl-input font-mono" value={exDate} onChange={(e) => setExDate(e.target.value)} required />
            </FormField>
          </div>
          <FormField label="Description" required>
            <input className="bcl-input" value={exDesc} onChange={(e) => setExDesc(e.target.value)} required />
          </FormField>
          <div className="grid sm:grid-cols-4 gap-3">
            <FormField label="Total Cost" required>
              <input type="number" step="0.01" className="bcl-input font-mono" value={exAmount} onChange={(e) => setExAmount(e.target.value)} required />
            </FormField>
            <FormField label="Already Paid">
              <input type="number" step="0.01" className="bcl-input font-mono" value={exPaid} onChange={(e) => setExPaid(e.target.value)} />
            </FormField>
            <FormField label="Currency">
              <select className="bcl-input" value={exCurrency} onChange={(e) => setExCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="FX to UGX">
              <input type="number" step="0.01" className="bcl-input font-mono" disabled={exCurrency === 'UGX'} value={exCurrency === 'UGX' ? '1' : exFx} onChange={(e) => setExFx(e.target.value)} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewExpOpen(false)}>Cancel</Button>
            <Button type="submit">Record Expense</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
