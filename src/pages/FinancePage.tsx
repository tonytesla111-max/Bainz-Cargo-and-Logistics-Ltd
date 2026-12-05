import { ArrowRightLeft, CheckCircle2, CreditCard, FileMinus, FileText, Plus, Printer, Receipt, Trash2, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import {
  AlertBanner,
  Button,
  EmptyState,
  FormField,
  KpiMetric,
  Modal,
  PageHeader,
  SectionCard,
  StatusText,
  TabBar,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import {
  CARGO_SCOPES,
  CURRENCIES,
  EXPENSE_CATEGORY_LABELS,
  FINANCIAL_STATUS_META,
  formatDate,
  formatMoney,
  formatUgx,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  SHIPMENT_MODES,
  todayIsoDate,
} from '../lib/format';
import { useRegisterTabCreateAction } from '../lib/tabAction';

interface CustomerOpt {
  id: string;
  customerCode?: string | null;
  companyName: string;
  billingCurrency?: string;
}

interface QuotationRow {
  id: string;
  quoteNumber: string;
  customerId: string;
  customerName: string;
  customerCode?: string | null;
  shipmentMode: string;
  cargoScope: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  cargoDescription: string;
  weightKg?: number | null;
  freightAmount: number;
  customsHandling: number;
  handlingStorage: number;
  otherCharges: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  currency: string;
  exchangeRate: number;
  convertedAmountUgx: number;
  status: string;
  validUntil?: string | null;
  notes?: string | null;
  createdAt: string;
}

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
  invoiceId: string;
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

interface ExpenseRow {
  id: string;
  trackingNumber: string;
  category: string;
  vendorName?: string | null;
  description: string;
  amount: number;
  paidAmount: number;
  paymentStatus: string;
  currency: string;
  expenseDate: string;
}

interface ShipmentOpt {
  id: string;
  trackingNumber: string;
  customerId: string;
  customerName: string;
  originCity: string;
  destCity: string;
}

type FinanceTab = 'quotations' | 'invoices' | 'payments' | 'expenses';

export function FinancePage() {
  const { hasRole, branding } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const canFinance = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE');
  const canQuote = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE');

  const [tab, setTab] = useState<FinanceTab>(
    location.pathname === '/quotations' ? 'quotations' : 'quotations'
  );
  const [quotations, setQuotations] = useState<QuotationRow[]>([]);
  const [invoices, setInvoices] = useState<CustomerInvoice[]>([]);
  const [payments, setPayments] = useState<CustomerPayment[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [shipments, setShipments] = useState<ShipmentOpt[]>([]);
  const [companyMeta, setCompanyMeta] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modals
  const [newQuoteOpen, setNewQuoteOpen] = useState(false);
  const [priceQuote, setPriceQuote] = useState<QuotationRow | null>(null);
  const [printQuote, setPrintQuote] = useState<QuotationRow | null>(null);

  const [newInvOpen, setNewInvOpen] = useState(false);
  const [printInv, setPrintInv] = useState<CustomerInvoice | null>(null);
  const [creditTarget, setCreditTarget] = useState<CustomerInvoice | null>(null);

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [newExpOpen, setNewExpOpen] = useState(false);

  // Quotation form
  const [qCustId, setQCustId] = useState('');
  const [qMode, setQMode] = useState('ROAD');
  const [qScope, setQScope] = useState('CROSS_BORDER');
  const [qOriginCity, setQOriginCity] = useState('Mombasa');
  const [qOriginCountry, setQOriginCountry] = useState('Kenya');
  const [qDestCity, setQDestCity] = useState('Kampala');
  const [qDestCountry, setQDestCountry] = useState('Uganda');
  const [qCargo, setQCargo] = useState('');
  const [qWeightKg, setQWeightKg] = useState('');
  const [qFreight, setQFreight] = useState('');
  const [qCustoms, setQCustoms] = useState('0');
  const [qHandling, setQHandling] = useState('0');
  const [qOther, setQOther] = useState('0');
  const [qVat, setQVat] = useState('0');
  const [qCurrency, setQCurrency] = useState('UGX');
  const [qFx, setQFx] = useState('1');
  const [qValidUntil, setQValidUntil] = useState('');
  const [qNotes, setQNotes] = useState('');

  // Edit / Price Quotation form
  const [pqFreight, setPqFreight] = useState('0');
  const [pqCustoms, setPqCustoms] = useState('0');
  const [pqHandling, setPqHandling] = useState('0');
  const [pqOther, setPqOther] = useState('0');
  const [pqVat, setPqVat] = useState('0');
  const [pqCurrency, setPqCurrency] = useState('UGX');
  const [pqFx, setPqFx] = useState('1');
  const [pqValidUntil, setPqValidUntil] = useState('');
  const [pqNotes, setPqNotes] = useState('');

  // New Customer Invoice form
  const [invShipmentId, setInvShipmentId] = useState('');
  const [invCurrency, setInvCurrency] = useState('UGX');
  const [invFx, setInvFx] = useState('1');
  const [invVat, setInvVat] = useState('0');
  const [invDate, setInvDate] = useState(todayIsoDate());
  const [invDue, setInvDue] = useState('');
  const [invItems, setInvItems] = useState([
    { description: 'Cargo Freight & Transport Charges', quantity: '1', unitPrice: '' },
  ]);

  // Credit Note form
  const [cnAmount, setCnAmount] = useState('');
  const [cnReason, setCnReason] = useState('');

  // Record Payment form
  const [pInvoiceId, setPInvoiceId] = useState('');
  const [pAmount, setPAmount] = useState('');
  const [pMethod, setPMethod] = useState('BANK_TRANSFER');
  const [pRef, setPRef] = useState('');
  const [pDate, setPDate] = useState(todayIsoDate());
  const [pNotes, setPNotes] = useState('');

  // Direct Expense form
  const [exShipmentId, setExShipmentId] = useState('');
  const [exCategory, setExCategory] = useState('CLEARING_AGENT');
  const [exVendor, setExVendor] = useState('');
  const [exDesc, setExDesc] = useState('');
  const [exAmount, setExAmount] = useState('');
  const [exPaid, setExPaid] = useState('0');
  const [exCurrency, setExCurrency] = useState('UGX');
  const [exDate, setExDate] = useState(todayIsoDate());

  const [submittingQuote, setSubmittingQuote] = useState(false);
  const [submittingPrice, setSubmittingPrice] = useState(false);
  const [submittingInv, setSubmittingInv] = useState(false);
  const [submittingPay, setSubmittingPay] = useState(false);
  const [submittingCredit, setSubmittingCredit] = useState(false);
  const [submittingExp, setSubmittingExp] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [qRes, ciRes, cpRes, exRes, cRes, shRes, stg] = await Promise.all([
        api.get<{ data: QuotationRow[] }>('/procurement/quotations'),
        api.get<{ data: CustomerInvoice[] }>('/finance/customer-invoices'),
        api.get<{ data: CustomerPayment[] }>('/finance/customer-payments'),
        api.get<{ data: ExpenseRow[] }>('/finance/expenses'),
        api.get<{ data: CustomerOpt[] }>('/customers'),
        api.get<{ data: ShipmentOpt[] }>('/shipments'),
        api.get<Record<string, string | null>>('/settings'),
      ]);
      setQuotations(qRes.data || []);
      setInvoices(ciRes.data || []);
      setPayments(cpRes.data || []);
      setExpenses(exRes.data || []);
      setCustomers(cRes.data || []);
      setShipments(shRes.data || []);
      setCompanyMeta(stg || {});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load quotations and invoices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openPaymentModal = useCallback(
    (invoice?: CustomerInvoice) => {
      const unpaid = invoices.filter((i) => i.balanceDue > 0 && i.status !== 'CANCELLED');
      const target = invoice || unpaid[0] || null;
      setPInvoiceId(target?.id || '');
      setPAmount(target ? String(target.balanceDue) : '');
      setPMethod('BANK_TRANSFER');
      setPRef('');
      setPDate(todayIsoDate());
      setPNotes('');
      setPayModalOpen(true);
    },
    [invoices]
  );

  useEffect(() => {
    const tParam = searchParams.get('tab') as FinanceTab | null;
    const newParam = searchParams.get('new');
    if (tParam && ['quotations', 'invoices', 'payments', 'expenses'].includes(tParam)) {
      setTab(tParam);
    }
    if (newParam) {
      if ((newParam === 'quote' || newParam === 'quotation') && canQuote) {
        setTab('quotations');
        setQCustId((prev) => prev || customers[0]?.id || '');
        setNewQuoteOpen(true);
      } else if ((newParam === 'invoice' || newParam === 'ar_invoice') && canFinance) {
        setTab('invoices');
        setInvShipmentId((prev) => prev || shipments[0]?.id || '');
        setNewInvOpen(true);
      } else if (newParam === 'payment' && canFinance) {
        setTab('payments');
        openPaymentModal();
      } else if (newParam === 'expense' && canFinance) {
        setTab('expenses');
        setExShipmentId((prev) => prev || shipments[0]?.id || '');
        setNewExpOpen(true);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, canQuote, canFinance, customers, shipments, openPaymentModal]);

  useRegisterTabCreateAction(
    tab === 'quotations' && canQuote
      ? {
          label: 'Create Quotation',
          onTrigger: () => {
            setQCustId((prev) => prev || customers[0]?.id || '');
            setNewQuoteOpen(true);
          },
        }
      : tab === 'invoices' && canFinance
        ? {
            label: 'Create Invoice',
            onTrigger: () => {
              setInvShipmentId((prev) => prev || shipments[0]?.id || '');
              setNewInvOpen(true);
            },
          }
        : tab === 'payments' && canFinance
          ? {
              label: 'Record Payment',
              onTrigger: () => openPaymentModal(),
            }
          : tab === 'expenses' && canFinance
            ? {
                label: 'Record Cost',
                onTrigger: () => {
                  setExShipmentId((prev) => prev || shipments[0]?.id || '');
                  setNewExpOpen(true);
                },
              }
            : null,
    [tab, canQuote, canFinance, customers, shipments, openPaymentModal]
  );

  const handleCreateQuotation = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittingQuote(true);
    try {
      await api.post('/procurement/quotations', {
        customerId: qCustId,
        shipmentMode: qMode,
        cargoScope: qScope,
        originCity: qOriginCity,
        originCountry: qOriginCountry,
        destCity: qDestCity,
        destCountry: qDestCountry,
        cargoDescription: qCargo,
        weightKg: qWeightKg ? Number(qWeightKg) : null,
        freightAmount: Number(qFreight) || 0,
        customsHandling: Number(qCustoms) || 0,
        handlingStorage: Number(qHandling) || 0,
        otherCharges: Number(qOther) || 0,
        vatRate: Number(qVat) || 0,
        currency: qCurrency,
        exchangeRate: qCurrency === 'UGX' ? 1 : Number(qFx) || 1,
        validUntil: qValidUntil || null,
        notes: qNotes.trim() || null,
      });
      setNewQuoteOpen(false);
      setQCargo('');
      setQWeightKg('');
      setQFreight('');
      setQNotes('');
      setSuccess('Quotation created and ready.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create quotation.');
    } finally {
      setSubmittingQuote(false);
    }
  };

  const handleUpdateQuotationPricing = async (e: FormEvent) => {
    e.preventDefault();
    if (!priceQuote) return;
    setError(null);
    setSubmittingPrice(true);
    try {
      await api.patch(`/procurement/quotations/${priceQuote.id}`, {
        freightAmount: Number(pqFreight) || 0,
        customsHandling: Number(pqCustoms) || 0,
        handlingStorage: Number(pqHandling) || 0,
        otherCharges: Number(pqOther) || 0,
        vatRate: Number(pqVat) || 0,
        currency: pqCurrency,
        exchangeRate: pqCurrency === 'UGX' ? 1 : Number(pqFx) || 1,
        validUntil: pqValidUntil || null,
        notes: pqNotes.trim() || null,
        status: 'SENT',
      });
      setPriceQuote(null);
      setSuccess('Quotation pricing updated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update quotation.');
    } finally {
      setSubmittingPrice(false);
    }
  };

  const handleQuoteStatus = async (qId: string, status: 'ACCEPTED' | 'REJECTED') => {
    setError(null);
    try {
      await api.patch(`/procurement/quotations/${qId}`, { status });
      setSuccess(`Quotation marked ${status.toLowerCase()}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update quotation status.');
    }
  };

  const handleConvertToShipment = async (qId: string) => {
    setError(null);
    try {
      const sh = await api.post<{ id: string; trackingNumber: string }>(`/procurement/quotations/${qId}/convert`);
      setSuccess(`Converted into shipment ${sh.trackingNumber}.`);
      navigate(`/shipments/${sh.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to convert quotation to shipment.');
    }
  };

  const handleCreateInvoiceFromQuote = async (qId: string) => {
    setError(null);
    try {
      const res = await api.post<{ invoice: { invoiceNumber: string } }>(`/procurement/quotations/${qId}/create-invoice`);
      setSuccess(`Invoice ${res.invoice.invoiceNumber} created.`);
      setTab('invoices');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create invoice from quotation.');
    }
  };

  const handleCreateInvoice = async (e: FormEvent) => {
    e.preventDefault();
    const sh = shipments.find((s) => s.id === invShipmentId);
    if (!sh) return;
    setError(null);
    setSubmittingInv(true);
    try {
      await api.post('/finance/customer-invoices', {
        shipmentId: sh.id,
        customerId: sh.customerId,
        vatRate: Number(invVat) || 0,
        currency: invCurrency,
        exchangeRate: invCurrency === 'UGX' ? 1 : Number(invFx) || 1,
        invoiceDate: invDate,
        dueDate: invDue || null,
        items: invItems.map((i) => ({
          description: i.description,
          quantity: Number(i.quantity) || 1,
          unitPrice: Number(i.unitPrice) || 0,
        })),
      });
      setNewInvOpen(false);
      setInvDue('');
      setInvItems([{ description: 'Cargo Freight & Transport Charges', quantity: '1', unitPrice: '' }]);
      setSuccess('Customer invoice created.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create invoice.');
    } finally {
      setSubmittingInv(false);
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    const inv = invoices.find((i) => i.id === pInvoiceId);
    if (!inv) return;
    setError(null);
    setSubmittingPay(true);
    try {
      await api.post('/finance/customer-payments', {
        invoiceId: inv.id,
        amount: Number(pAmount),
        currency: inv.currency,
        exchangeRate: inv.exchangeRate,
        paymentMethod: pMethod,
        referenceNumber: pRef.trim() || null,
        paymentDate: pDate,
        notes: pNotes.trim() || null,
      });
      setPayModalOpen(false);
      setSuccess('Payment receipt recorded and invoice balance updated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record payment.');
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleIssueCreditNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!creditTarget) return;
    setError(null);
    setSubmittingCredit(true);
    try {
      await api.post(`/finance/customer-invoices/${creditTarget.id}/credit-note`, {
        amount: Number(cnAmount),
        reason: cnReason,
      });
      setCreditTarget(null);
      setCnAmount('');
      setCnReason('');
      setSuccess('Credit note issued and balance adjusted.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to issue credit note.');
    } finally {
      setSubmittingCredit(false);
    }
  };

  const handleCreateExpense = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittingExp(true);
    try {
      await api.post('/finance/expenses', {
        shipmentId: exShipmentId,
        category: exCategory,
        vendorName: exVendor.trim() || null,
        description: exDesc.trim(),
        amount: Number(exAmount),
        paidAmount: Number(exPaid) || 0,
        currency: exCurrency,
        expenseDate: exDate,
      });
      setNewExpOpen(false);
      setExDesc('');
      setExVendor('');
      setExAmount('');
      setExPaid('0');
      setSuccess('Direct shipment cost recorded.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record direct cost.');
    } finally {
      setSubmittingExp(false);
    }
  };

  const handleSettleExpense = async (exp: ExpenseRow) => {
    const remaining = Math.max(0, exp.amount - exp.paidAmount);
    if (remaining <= 0) return;
    setError(null);
    try {
      await api.patch(`/finance/expenses/${exp.id}/pay`, {
        paidAmount: remaining,
        paymentMethod: 'BANK_TRANSFER',
      });
      setSuccess('Direct cost marked paid.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to settle expense.');
    }
  };

  const openInvoices = invoices.filter((i) => i.balanceDue > 0 && i.status !== 'CANCELLED');
  const outstandingUgx = openInvoices.reduce(
    (sum, i) => sum + Number(i.balanceDue || 0) * Number(i.exchangeRate || 1),
    0
  );
  const totalCollectedUgx = payments.reduce((sum, p) => sum + Number(p.convertedAmountUgx || p.amount || 0), 0);
  const totalExpensesUgx = expenses.reduce((sum, ex) => sum + Number(ex.amount || 0), 0);
  const pendingQuotesCount = quotations.filter((q) => ['REQUESTED', 'DRAFT', 'SENT'].includes(q.status)).length;
  const selectedPaymentInvoice = invoices.find((i) => i.id === pInvoiceId);

  return (
    <div className="space-y-5">
      <div className="no-print space-y-5">
        <PageHeader
          title="Quotations & Invoices"
          subtitle={`${pendingQuotesCount} active quotes · ${openInvoices.length} unpaid invoices (${formatUgx(outstandingUgx)})`}
          action={
            tab === 'quotations' && canQuote ? (
              <Button
                variant="accent"
                onClick={() => {
                  setQCustId((prev) => prev || customers[0]?.id || '');
                  setNewQuoteOpen(true);
                }}
              >
                <Plus size={15} /> Create Quotation
              </Button>
            ) : tab === 'invoices' && canFinance ? (
              <Button
                variant="accent"
                onClick={() => {
                  setInvShipmentId((prev) => prev || shipments[0]?.id || '');
                  setNewInvOpen(true);
                }}
              >
                <Receipt size={15} /> Create Invoice
              </Button>
            ) : tab === 'payments' && canFinance ? (
              <Button variant="accent" onClick={() => openPaymentModal()}>
                <CreditCard size={15} /> Record Payment
              </Button>
            ) : tab === 'expenses' && canFinance ? (
              <Button
                variant="accent"
                onClick={() => {
                  setExShipmentId((prev) => prev || shipments[0]?.id || '');
                  setNewExpOpen(true);
                }}
              >
                <Plus size={15} /> Record Cost
              </Button>
            ) : undefined
          }
        />

        <AlertBanner type="error" message={error} onClose={() => setError(null)} />
        <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

        {/* Bento Finance Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiMetric
            label="Active Quotations"
            value={pendingQuotesCount}
            subtext={`${quotations.length} total issued`}
            icon={FileText}
            surface="light"
          />
          <KpiMetric
            label="Outstanding Receivables"
            value={formatUgx(outstandingUgx)}
            subtext={`${openInvoices.length} unpaid invoice${openInvoices.length === 1 ? '' : 's'}`}
            icon={Receipt}
            surface="dark"
          />
          <KpiMetric
            label="Payment Receipts"
            value={payments.length}
            subtext={formatUgx(totalCollectedUgx)}
            icon={CreditCard}
            tone="success"
            surface="soft"
          />
          <KpiMetric
            label="Direct Costs"
            value={expenses.length}
            subtext={totalExpensesUgx > 0 ? `${expenses.filter((e) => e.paymentStatus !== 'PAID').length} unsettled` : 'Logged outlays'}
            icon={Wallet}
            surface="light"
          />
        </div>

        <TabBar
          activeId={tab}
          onChange={setTab}
          tabs={[
            { id: 'quotations', label: 'Quotations', icon: FileText, count: quotations.length },
            { id: 'invoices', label: 'Invoices', icon: Receipt, count: invoices.length },
            { id: 'payments', label: 'Payments', icon: CreditCard, count: payments.length },
            { id: 'expenses', label: 'Direct Costs', icon: Wallet, count: expenses.length },
          ]}
        />

        {/* TAB 1: QUOTATIONS */}
        {tab === 'quotations' && (
          <SectionCard title="Freight Quotations" icon={FileText} noPadding>
            {loading && quotations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading quotations...</div>
            ) : quotations.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No quotations created yet"
                description="Create an itemized freight quotation for a customer, then convert accepted quotes into shipments or invoices."
                action={
                  canQuote && customers.length > 0 ? (
                    <Button
                      variant="accent"
                      size="sm"
                      onClick={() => {
                        setQCustId(customers[0].id);
                        setNewQuoteOpen(true);
                      }}
                    >
                      <Plus size={14} /> Create First Quotation
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100">
                  {quotations.map((q) => {
                    const st = FINANCIAL_STATUS_META[q.status] || { label: q.status, tone: 'neutral' as const };
                    return (
                      <div key={q.id} className="p-3.5 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono font-bold text-[#0B1A2E]">{q.quoteNumber}</p>
                            <p className="font-semibold text-slate-800">{q.customerName}</p>
                          </div>
                          <StatusText label={st.label} tone={st.tone} />
                        </div>
                        <p className="text-slate-600">{q.originCity} → {q.destCity} ({q.shipmentMode})</p>
                        <p className="font-mono font-bold text-[#0B1A2E]">{formatMoney(q.totalAmount, q.currency)}</p>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          <Button size="sm" variant="secondary" onClick={() => setPrintQuote(q)}>
                            <Printer size={13} /> Print
                          </Button>
                          {canQuote && !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(q.status) && (
                            <Button size="sm" variant="soft" onClick={() => handleConvertToShipment(q.id)}>
                              <ArrowRightLeft size={13} /> To Shipment
                            </Button>
                          )}
                          {canFinance && !['REJECTED', 'EXPIRED'].includes(q.status) && q.totalAmount > 0 && (
                            <Button size="sm" onClick={() => handleCreateInvoiceFromQuote(q.id)}>
                              <Receipt size={13} /> Invoice
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Quote #</th>
                        <th className="px-4 py-2.5">Customer</th>
                        <th className="px-4 py-2.5">Corridor &amp; Cargo</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {quotations.map((q) => {
                        const st = FINANCIAL_STATUS_META[q.status] || { label: q.status, tone: 'neutral' as const };
                        return (
                          <tr key={q.id} className="hover:bg-[#F3F6FA]/60 transition-colors">
                            <td className="px-4 py-2.5">
                              <p className="font-mono font-bold text-[#0B1A2E]">{q.quoteNumber}</p>
                              <p className="font-mono text-[11px] text-slate-400">{formatDate(q.createdAt)}</p>
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-slate-900">{q.customerName}</p>
                              {q.customerCode && <p className="font-mono text-[11px] text-slate-400">{q.customerCode}</p>}
                            </td>
                            <td className="px-4 py-2.5 min-w-[180px]">
                              <p className="text-slate-800">{q.originCity} → {q.destCity} ({q.shipmentMode})</p>
                              <p className="text-slate-500 break-words mt-0.5">{q.cargoDescription}</p>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              <p className="font-semibold text-[#0B1A2E]">{formatMoney(q.totalAmount, q.currency)}</p>
                              {q.currency !== 'UGX' && (
                                <p className="text-[11px] text-slate-400">{formatUgx(q.convertedAmountUgx)}</p>
                              )}
                            </td>
                            <td className="px-4 py-2.5"><StatusText label={st.label} tone={st.tone} /></td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button size="sm" variant="ghost" onClick={() => setPrintQuote(q)} title="Print quotation">
                                  <Printer size={13} />
                                </Button>
                                {canQuote && ['REQUESTED', 'DRAFT'].includes(q.status) && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => {
                                      setPriceQuote(q);
                                      setPqFreight(String(q.freightAmount));
                                      setPqCustoms(String(q.customsHandling));
                                      setPqHandling(String(q.handlingStorage));
                                      setPqOther(String(q.otherCharges));
                                      setPqVat(String(q.vatRate || 0));
                                      setPqCurrency(q.currency);
                                      setPqFx(String(q.exchangeRate || 1));
                                      setPqValidUntil(q.validUntil ? q.validUntil.slice(0, 10) : '');
                                      setPqNotes(q.notes || '');
                                    }}
                                  >
                                    Price
                                  </Button>
                                )}
                                {canQuote && q.status === 'SENT' && (
                                  <>
                                    <Button size="sm" variant="soft" onClick={() => handleQuoteStatus(q.id, 'ACCEPTED')}>
                                      Accept
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => handleQuoteStatus(q.id, 'REJECTED')}>
                                      Reject
                                    </Button>
                                  </>
                                )}
                                {canQuote && !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(q.status) && (
                                  <Button size="sm" variant="secondary" onClick={() => handleConvertToShipment(q.id)}>
                                    <ArrowRightLeft size={12} /> Shipment
                                  </Button>
                                )}
                                {canFinance && !['REJECTED', 'EXPIRED'].includes(q.status) && q.totalAmount > 0 && (
                                  <Button size="sm" variant="accent" onClick={() => handleCreateInvoiceFromQuote(q.id)}>
                                    <Receipt size={12} /> Invoice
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

        {/* TAB 2: INVOICES */}
        {tab === 'invoices' && (
          <SectionCard title="Customer Invoices" icon={Receipt} noPadding>
            {invoices.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title="No invoices issued yet"
                description="Create an invoice directly for a shipment or convert any quotation into an invoice."
                action={
                  canFinance && shipments.length > 0 ? (
                    <Button
                      variant="accent"
                      size="sm"
                      onClick={() => {
                        setInvShipmentId(shipments[0].id);
                        setNewInvOpen(true);
                      }}
                    >
                      <Plus size={14} /> Create Invoice
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100">
                  {invoices.map((inv) => {
                    const st = FINANCIAL_STATUS_META[inv.status] || { label: inv.status, tone: 'neutral' as const };
                    return (
                      <div key={inv.id} className="p-3.5 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono font-bold text-[#0B1A2E]">{inv.invoiceNumber}</p>
                            <p className="font-semibold text-slate-800">{inv.customerName}</p>
                          </div>
                          <StatusText label={st.label} tone={st.tone} />
                        </div>
                        <p className="font-mono text-slate-500">{inv.trackingNumber} · {inv.originCity} → {inv.destCity}</p>
                        <p className="font-mono font-semibold text-[#0B1A2E] tabular-nums">
                          Total: {formatMoney(inv.totalAmount, inv.currency)} · Due: {formatMoney(inv.balanceDue, inv.currency)}
                        </p>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          <Button size="sm" variant="secondary" onClick={() => setPrintInv(inv)}>
                            <Printer size={13} /> Print
                          </Button>
                          {canFinance && inv.balanceDue > 0 && (
                            <>
                              <Button size="sm" variant="accent" onClick={() => openPaymentModal(inv)}>
                                <CreditCard size={13} /> Pay
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setCreditTarget(inv)}>
                                <FileMinus size={13} /> Credit
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Invoice #</th>
                        <th className="px-4 py-2.5">Customer &amp; Shipment</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                        <th className="px-4 py-2.5 text-right">Balance Due</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {invoices.map((inv) => {
                        const st = FINANCIAL_STATUS_META[inv.status] || { label: inv.status, tone: 'neutral' as const };
                        return (
                          <tr key={inv.id} className="hover:bg-[#F3F6FA]/60 transition-colors">
                            <td className="px-4 py-2.5">
                              <p className="font-mono font-bold text-[#0B1A2E]">{inv.invoiceNumber}</p>
                              <p className="font-mono text-[11px] text-slate-400">{formatDate(inv.invoiceDate)}</p>
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-slate-900">{inv.customerName}</p>
                              <Link to={`/shipments/${inv.shipmentId}`} className="font-mono text-[11px] text-slate-500 hover:underline">
                                {inv.trackingNumber} · {inv.originCity} → {inv.destCity}
                              </Link>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              <p className="font-semibold text-[#0B1A2E]">{formatMoney(inv.totalAmount, inv.currency)}</p>
                              {inv.creditNotesTotal > 0 && (
                                <p className="text-[11px] text-amber-700">Credit: -{formatMoney(inv.creditNotesTotal, inv.currency)}</p>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              <p className={inv.balanceDue > 0 ? 'font-bold text-amber-700' : 'text-slate-500'}>
                                {formatMoney(inv.balanceDue, inv.currency)}
                              </p>
                              <p className="text-[11px] text-emerald-700">Paid {formatMoney(inv.paidAmount, inv.currency)}</p>
                            </td>
                            <td className="px-4 py-2.5"><StatusText label={st.label} tone={st.tone} /></td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button size="sm" variant="ghost" onClick={() => setPrintInv(inv)} title="Print invoice">
                                  <Printer size={13} />
                                </Button>
                                {canFinance && inv.balanceDue > 0 && (
                                  <>
                                    <Button size="sm" variant="accent" onClick={() => openPaymentModal(inv)}>
                                      <CreditCard size={12} /> Pay
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => setCreditTarget(inv)}>
                                      Credit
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

        {/* TAB 3: PAYMENTS */}
        {tab === 'payments' && (
          <SectionCard title="Customer Payment Receipts" icon={CreditCard} noPadding>
            {payments.length === 0 ? (
              <EmptyState
                icon={CreditCard}
                title="No payments recorded yet"
                description="Record customer payments against issued invoices via Bank Transfer, Mobile Money, Cash, or Cheque."
              />
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100">
                  {payments.map((p) => {
                    const st = FINANCIAL_STATUS_META[p.reconciliationStatus] || { label: p.reconciliationStatus, tone: 'neutral' as const };
                    return (
                      <div key={p.id} className="p-3.5 space-y-1 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono font-bold text-[#0B1A2E]">{p.receiptNumber}</p>
                            <p className="font-semibold text-slate-800">{p.customerName}</p>
                          </div>
                          <StatusText label={st.label} tone={st.tone} />
                        </div>
                        <p className="font-mono text-slate-500">
                          {p.invoiceNumber} · {PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}
                        </p>
                        <div className="flex items-center justify-between pt-0.5">
                          <span className="font-mono text-[11px] text-slate-400">{formatDate(p.paymentDate)}</span>
                          <span className="font-mono font-semibold text-emerald-700">{formatMoney(p.amount, p.currency)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Receipt #</th>
                        <th className="px-4 py-2.5">Customer &amp; Invoice</th>
                        <th className="px-4 py-2.5">Method</th>
                        <th className="px-4 py-2.5 text-right">Amount</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payments.map((p) => {
                        const st = FINANCIAL_STATUS_META[p.reconciliationStatus] || { label: p.reconciliationStatus, tone: 'neutral' as const };
                        return (
                          <tr key={p.id} className="hover:bg-[#F3F6FA]/60 transition-colors">
                            <td className="px-4 py-2.5">
                              <p className="font-mono font-bold text-[#0B1A2E]">{p.receiptNumber}</p>
                              <p className="font-mono text-[11px] text-slate-400">{formatDate(p.paymentDate)}</p>
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-slate-900">{p.customerName}</p>
                              <p className="font-mono text-[11px] text-slate-500">{p.invoiceNumber}</p>
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="text-slate-800">{PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}</p>
                              {p.referenceNumber && <p className="font-mono text-[11px] text-slate-400">Ref: {p.referenceNumber}</p>}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700">
                              {formatMoney(p.amount, p.currency)}
                            </td>
                            <td className="px-4 py-2.5"><StatusText label={st.label} tone={st.tone} /></td>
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

        {/* TAB 4: DIRECT COSTS */}
        {tab === 'expenses' && (
          <SectionCard title="Direct Shipment Costs" icon={Wallet} noPadding>
            {expenses.length === 0 ? (
              <EmptyState
                title="No direct costs recorded"
                description="Log border fees, clearing duties, handling charges, or fuel costs against shipments."
              />
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100">
                  {expenses.map((ex) => {
                    const st = FINANCIAL_STATUS_META[ex.paymentStatus] || { label: ex.paymentStatus, tone: 'neutral' as const };
                    return (
                      <div key={ex.id} className="p-3.5 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono font-bold text-[#0B1A2E]">{ex.trackingNumber}</p>
                            <p className="font-semibold text-slate-800">{EXPENSE_CATEGORY_LABELS[ex.category] || ex.category}</p>
                          </div>
                          <StatusText label={st.label} tone={st.tone} />
                        </div>
                        <p className="text-slate-600">{ex.description}{ex.vendorName ? ` · ${ex.vendorName}` : ''}</p>
                        <div className="flex items-center justify-between pt-0.5">
                          <span className="font-mono font-semibold text-[#0B1A2E]">{formatMoney(ex.amount, ex.currency)}</span>
                          {canFinance && ex.paymentStatus !== 'PAID' && (
                            <Button size="sm" variant="secondary" onClick={() => handleSettleExpense(ex)}>
                              <CheckCircle2 size={12} /> Mark Paid
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Shipment</th>
                        <th className="px-4 py-2.5">Category &amp; Payee</th>
                        <th className="px-4 py-2.5">Description</th>
                        <th className="px-4 py-2.5 text-right">Amount</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {expenses.map((ex) => {
                        const st = FINANCIAL_STATUS_META[ex.paymentStatus] || { label: ex.paymentStatus, tone: 'neutral' as const };
                        return (
                          <tr key={ex.id} className="hover:bg-[#F3F6FA]/60 transition-colors">
                            <td className="px-4 py-2.5 font-mono">
                              <p className="font-semibold text-[#0B1A2E]">{ex.trackingNumber}</p>
                              <p className="text-[11px] text-slate-400">{formatDate(ex.expenseDate)}</p>
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-slate-800">{EXPENSE_CATEGORY_LABELS[ex.category] || ex.category}</p>
                              <p className="text-[11px] text-slate-400">{ex.vendorName || '—'}</p>
                            </td>
                            <td className="px-4 py-2.5 text-slate-700">{ex.description}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#0B1A2E]">
                              {formatMoney(ex.amount, ex.currency)}
                            </td>
                            <td className="px-4 py-2.5"><StatusText label={st.label} tone={st.tone} /></td>
                            <td className="px-4 py-2.5 text-right">
                              {canFinance && ex.paymentStatus !== 'PAID' && (
                                <Button size="sm" variant="secondary" onClick={() => handleSettleExpense(ex)}>
                                  <CheckCircle2 size={12} /> Mark Paid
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
      </div>

      {/* PRINTABLE QUOTATION */}
      {printQuote && (
        <Modal open={Boolean(printQuote)} onClose={() => setPrintQuote(null)} title={`Quotation · ${printQuote.quoteNumber}`} wide printable>
          <div className="space-y-4">
            <div className="flex justify-end gap-2 no-print">
              <Button variant="secondary" onClick={() => setPrintQuote(null)}>Close</Button>
              <Button variant="accent" onClick={() => window.print()}>
                <Printer size={14} /> Print Quotation
              </Button>
            </div>
            <div className="p-6 border border-slate-200 rounded-xl bg-white space-y-5 text-xs">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="flex items-center gap-3">
                  <BrandMark
                    logoUrl={companyMeta.logoUrl || branding.logoUrl}
                    companyName={companyMeta.companyName || branding.companyName}
                    size="lg"
                  />
                  <div>
                    <p className="font-display font-bold text-sm text-[#0B1A2E]">
                      {companyMeta.companyName || branding.companyName}
                    </p>
                    {companyMeta.address && <p className="text-slate-500">{companyMeta.address}</p>}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-lg font-display font-bold text-[#0B1A2E]">FREIGHT QUOTATION</p>
                  <p className="font-mono font-bold text-sm">{printQuote.quoteNumber}</p>
                  <p className="text-slate-500">Issued: {formatDate(printQuote.createdAt)}</p>
                  {printQuote.validUntil && <p className="text-slate-500">Valid until: {formatDate(printQuote.validUntil)}</p>}
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-[11px] font-bold uppercase text-slate-400">Prepared For</p>
                  <p className="font-bold text-sm text-[#0B1A2E] mt-1">{printQuote.customerName}</p>
                  {printQuote.customerCode && <p className="font-mono text-slate-500">{printQuote.customerCode}</p>}
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase text-slate-400">Cargo &amp; Route</p>
                  <p className="font-semibold text-slate-800 mt-1">
                    {printQuote.originCity}, {printQuote.originCountry} → {printQuote.destCity}, {printQuote.destCountry} ({printQuote.shipmentMode})
                  </p>
                  <p className="text-slate-600">{printQuote.cargoDescription}{printQuote.weightKg ? ` (${printQuote.weightKg} kg)` : ''}</p>
                </div>
              </div>
              <table className="w-full text-left border-t border-b border-slate-200">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="py-2 px-3">Charge Component</th>
                    <th className="py-2 px-3 text-right">Amount ({printQuote.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  <tr><td className="py-2 px-3 font-sans">Freight Charge</td><td className="py-2 px-3 text-right">{formatMoney(printQuote.freightAmount, printQuote.currency)}</td></tr>
                  <tr><td className="py-2 px-3 font-sans">Customs &amp; Border Clearance</td><td className="py-2 px-3 text-right">{formatMoney(printQuote.customsHandling, printQuote.currency)}</td></tr>
                  <tr><td className="py-2 px-3 font-sans">Handling &amp; Storage</td><td className="py-2 px-3 text-right">{formatMoney(printQuote.handlingStorage, printQuote.currency)}</td></tr>
                  {printQuote.otherCharges > 0 && (
                    <tr><td className="py-2 px-3 font-sans">Other Charges</td><td className="py-2 px-3 text-right">{formatMoney(printQuote.otherCharges, printQuote.currency)}</td></tr>
                  )}
                  {printQuote.vatAmount > 0 && (
                    <tr><td className="py-2 px-3 font-sans">VAT ({printQuote.vatRate}%)</td><td className="py-2 px-3 text-right">{formatMoney(printQuote.vatAmount, printQuote.currency)}</td></tr>
                  )}
                </tbody>
              </table>
              <div className="flex flex-wrap justify-between gap-4">
                <div className="max-w-xs text-slate-600">
                  {printQuote.notes && (
                    <>
                      <p className="font-bold text-[#0B1A2E] mb-1">Terms &amp; Notes</p>
                      <p className="whitespace-pre-line">{printQuote.notes}</p>
                    </>
                  )}
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="text-slate-500 text-xs">Total Quotation Amount</p>
                  <p className="text-lg font-bold text-[#0B1A2E]">{formatMoney(printQuote.totalAmount, printQuote.currency)}</p>
                </div>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* PRINTABLE A4 INVOICE */}
      {printInv && (
        <Modal open={Boolean(printInv)} onClose={() => setPrintInv(null)} title={`Invoice · ${printInv.invoiceNumber}`} wide printable>
          <div className="space-y-4">
            <div className="flex justify-end gap-2 no-print">
              <Button variant="secondary" onClick={() => setPrintInv(null)}>Close</Button>
              <Button variant="accent" onClick={() => window.print()}>
                <Printer size={14} /> Print Invoice
              </Button>
            </div>
            <div className="p-6 border border-slate-200 rounded-xl bg-white space-y-5 text-xs">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex items-center gap-3">
                    <BrandMark
                      logoUrl={companyMeta.logoUrl || branding.logoUrl}
                      companyName={companyMeta.companyName || branding.companyName}
                      size="lg"
                    />
                    <p className="font-display font-bold text-sm text-[#0B1A2E]">
                      {companyMeta.companyName || branding.companyName}
                    </p>
                  </div>
                  <p className="text-slate-600 mt-2">{companyMeta.address || branding.companyName}</p>
                  {companyMeta.phone && <p className="font-mono text-slate-600">{companyMeta.phone}</p>}
                  {companyMeta.tin && <p className="font-mono text-slate-500">TIN: {companyMeta.tin}</p>}
                </div>
                <div className="text-right">
                  <p className="text-lg font-display font-bold text-[#0B1A2E]">TAX INVOICE</p>
                  <p className="font-mono font-bold text-sm">{printInv.invoiceNumber}</p>
                  <p className="text-slate-500">Date: {formatDate(printInv.invoiceDate)}</p>
                  {printInv.dueDate && <p className="text-slate-500">Due: {formatDate(printInv.dueDate)}</p>}
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-[11px] font-bold uppercase text-slate-400">Bill To</p>
                  <p className="font-bold text-sm text-[#0B1A2E] mt-1">{printInv.customerName}</p>
                  {printInv.customerAddress && <p className="text-slate-600">{printInv.customerAddress}</p>}
                  {printInv.customerTin && <p className="font-mono text-slate-500">TIN: {printInv.customerTin}</p>}
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase text-slate-400">Shipment Reference</p>
                  <p className="font-mono font-semibold text-slate-800 mt-1">{printInv.trackingNumber}</p>
                  <p className="text-slate-600">{printInv.originCity} → {printInv.destCity}</p>
                </div>
              </div>
              <table className="w-full text-left border-t border-b border-slate-200">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="py-2 px-3">Description</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Unit Price</th>
                    <th className="py-2 px-3 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {printInv.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2 px-3">{it.description}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{it.quantity}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatMoney(it.unitPrice, printInv.currency)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">{formatMoney(it.lineTotal, printInv.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-wrap justify-between gap-4">
                <div className="max-w-xs text-slate-600">
                  {companyMeta.paymentInstructions && (
                    <>
                      <p className="font-bold text-[#0B1A2E] mb-1">Payment Instructions</p>
                      <p className="whitespace-pre-line">{companyMeta.paymentInstructions}</p>
                    </>
                  )}
                  {companyMeta.invoiceTerms && (
                    <p className="text-[11px] text-slate-500 mt-2">{companyMeta.invoiceTerms}</p>
                  )}
                </div>
                <div className="text-right font-mono tabular-nums space-y-1">
                  <p>Subtotal: {formatMoney(printInv.subtotal, printInv.currency)}</p>
                  {printInv.vatAmount > 0 && <p>VAT ({printInv.vatRate}%): {formatMoney(printInv.vatAmount, printInv.currency)}</p>}
                  <p className="text-sm font-bold text-[#0B1A2E]">Total: {formatMoney(printInv.totalAmount, printInv.currency)}</p>
                  <p className="text-emerald-700">Paid: {formatMoney(printInv.paidAmount, printInv.currency)}</p>
                  <p className="font-bold text-amber-700">Balance Due: {formatMoney(printInv.balanceDue, printInv.currency)}</p>
                </div>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* CREATE QUOTATION MODAL */}
      <Modal open={newQuoteOpen} onClose={() => setNewQuoteOpen(false)} title="Create Freight Quotation" wide>
        <form onSubmit={handleCreateQuotation} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Customer" required>
              <select className="bcl-input" value={qCustId} onChange={(e) => setQCustId(e.target.value)} required>
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.companyName}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Transport Method">
              <select className="bcl-input" value={qMode} onChange={(e) => setQMode(e.target.value)}>
                {SHIPMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </FormField>
            <FormField label="Origin City" required>
              <input className="bcl-input" value={qOriginCity} onChange={(e) => setQOriginCity(e.target.value)} required />
            </FormField>
            <FormField label="Origin Country" required>
              <input className="bcl-input" value={qOriginCountry} onChange={(e) => setQOriginCountry(e.target.value)} required />
            </FormField>
            <FormField label="Destination City" required>
              <input className="bcl-input" value={qDestCity} onChange={(e) => setQDestCity(e.target.value)} required />
            </FormField>
            <FormField label="Destination Country" required>
              <input className="bcl-input" value={qDestCountry} onChange={(e) => setQDestCountry(e.target.value)} required />
            </FormField>
            <FormField label="Cargo Scope">
              <select className="bcl-input" value={qScope} onChange={(e) => setQScope(e.target.value)}>
                {CARGO_SCOPES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
              </select>
            </FormField>
            <FormField label="Valid Until">
              <input type="date" className="bcl-input font-mono" value={qValidUntil} onChange={(e) => setQValidUntil(e.target.value)} />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <FormField label="Cargo Description" required>
                <input className="bcl-input" value={qCargo} onChange={(e) => setQCargo(e.target.value)} placeholder="e.g. 2x 20ft Industrial Generators" required />
              </FormField>
            </div>
            <FormField label="Estimated Weight (kg)">
              <input type="number" min="0.01" step="0.01" className="bcl-input font-mono" value={qWeightKg} onChange={(e) => setQWeightKg(e.target.value)} placeholder="Optional" />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Freight Charge" required>
              <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={qFreight} onChange={(e) => setQFreight(e.target.value)} required />
            </FormField>
            <FormField label="Customs / Border">
              <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={qCustoms} onChange={(e) => setQCustoms(e.target.value)} />
            </FormField>
            <FormField label="Handling / Storage">
              <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={qHandling} onChange={(e) => setQHandling(e.target.value)} />
            </FormField>
            <FormField label="Other Charges">
              <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={qOther} onChange={(e) => setQOther(e.target.value)} />
            </FormField>
            <FormField label="VAT %">
              <input type="number" min={0} max={50} className="bcl-input font-mono" value={qVat} onChange={(e) => setQVat(e.target.value)} />
            </FormField>
            <FormField label="Currency">
              <select className="bcl-input" value={qCurrency} onChange={(e) => setQCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
          </div>
          {qCurrency !== 'UGX' && (
            <FormField label="UGX Exchange Rate">
              <input type="number" min="0.01" step="0.01" className="bcl-input font-mono" value={qFx} onChange={(e) => setQFx(e.target.value)} />
            </FormField>
          )}
          <FormField label="Notes / Commercial Conditions">
            <textarea rows={2} className="bcl-input" value={qNotes} onChange={(e) => setQNotes(e.target.value)} placeholder="Transit validity, border waiting terms, exclusions..." />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setNewQuoteOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={submittingQuote}>
              {submittingQuote ? 'Saving...' : 'Create Quotation'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* UPDATE QUOTATION PRICING MODAL */}
      <Modal open={Boolean(priceQuote)} onClose={() => setPriceQuote(null)} title={priceQuote ? `Price Quotation · ${priceQuote.quoteNumber}` : 'Price Quotation'}>
        <form onSubmit={handleUpdateQuotationPricing} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Freight Charge" required>
              <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={pqFreight} onChange={(e) => setPqFreight(e.target.value)} required />
            </FormField>
            <FormField label="Customs / Border">
              <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={pqCustoms} onChange={(e) => setPqCustoms(e.target.value)} />
            </FormField>
            <FormField label="Handling / Storage">
              <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={pqHandling} onChange={(e) => setPqHandling(e.target.value)} />
            </FormField>
            <FormField label="Other Charges">
              <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={pqOther} onChange={(e) => setPqOther(e.target.value)} />
            </FormField>
            <FormField label="VAT %">
              <input type="number" min={0} max={50} className="bcl-input font-mono" value={pqVat} onChange={(e) => setPqVat(e.target.value)} />
            </FormField>
            <FormField label="Currency">
              <select className="bcl-input" value={pqCurrency} onChange={(e) => setPqCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="Valid Until">
              <input type="date" className="bcl-input font-mono" value={pqValidUntil} onChange={(e) => setPqValidUntil(e.target.value)} />
            </FormField>
            {pqCurrency !== 'UGX' && (
              <FormField label="UGX Exchange Rate">
                <input type="number" min="0.01" step="0.01" className="bcl-input font-mono" value={pqFx} onChange={(e) => setPqFx(e.target.value)} />
              </FormField>
            )}
          </div>
          <FormField label="Quotation Notes">
            <textarea rows={2} className="bcl-input" value={pqNotes} onChange={(e) => setPqNotes(e.target.value)} placeholder="Pricing assumptions or terms..." />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPriceQuote(null)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={submittingPrice}>
              {submittingPrice ? 'Saving...' : 'Save & Mark Sent'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* CREATE INVOICE MODAL */}
      <Modal open={newInvOpen} onClose={() => setNewInvOpen(false)} title="Create Customer Invoice" wide>
        <form onSubmit={handleCreateInvoice} className="space-y-3.5">
          <FormField label="Shipment" required>
            <select className="bcl-input" value={invShipmentId} onChange={(e) => setInvShipmentId(e.target.value)} required>
              <option value="">Select shipment...</option>
              {shipments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.trackingNumber} — {s.customerName} ({s.originCity} → {s.destCity})
                </option>
              ))}
            </select>
          </FormField>
          <div className="grid sm:grid-cols-4 gap-3">
            <FormField label="Currency">
              <select className="bcl-input" value={invCurrency} onChange={(e) => setInvCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="VAT %">
              <input type="number" min={0} max={50} className="bcl-input font-mono" value={invVat} onChange={(e) => setInvVat(e.target.value)} />
            </FormField>
            <FormField label="Invoice Date" required>
              <input type="date" className="bcl-input font-mono" value={invDate} onChange={(e) => setInvDate(e.target.value)} required />
            </FormField>
            <FormField label="Due Date">
              <input type="date" className="bcl-input font-mono" value={invDue} onChange={(e) => setInvDue(e.target.value)} />
            </FormField>
          </div>
          {invCurrency !== 'UGX' && (
            <FormField label="UGX Exchange Rate">
              <input type="number" min="0.01" step="0.01" className="bcl-input font-mono" value={invFx} onChange={(e) => setInvFx(e.target.value)} />
            </FormField>
          )}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Invoice Line Items</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setInvItems([...invItems, { description: '', quantity: '1', unitPrice: '' }])}
              >
                <Plus size={13} /> Add Line
              </Button>
            </div>
            {invItems.map((it, idx) => (
              <div key={idx} className="grid sm:grid-cols-12 gap-2 items-center">
                <input
                  className="bcl-input sm:col-span-6"
                  placeholder="Charge description"
                  value={it.description}
                  onChange={(e) => setInvItems(invItems.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                  required
                />
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="bcl-input font-mono sm:col-span-2"
                  placeholder="Qty"
                  value={it.quantity}
                  onChange={(e) => setInvItems(invItems.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))}
                  required
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className="bcl-input font-mono sm:col-span-3"
                  placeholder="Unit price"
                  value={it.unitPrice}
                  onChange={(e) => setInvItems(invItems.map((x, i) => (i === idx ? { ...x, unitPrice: e.target.value } : x)))}
                  required
                />
                {invItems.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="sm:col-span-1"
                    onClick={() => setInvItems(invItems.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={13} />
                  </Button>
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setNewInvOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={submittingInv}>
              {submittingInv ? 'Issuing...' : 'Issue Invoice'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* RECORD PAYMENT MODAL */}
      <Modal open={payModalOpen} onClose={() => setPayModalOpen(false)} title="Record Customer Payment">
        <form onSubmit={handleRecordPayment} className="space-y-3.5">
          <FormField label="Invoice" required>
            <select
              className="bcl-input"
              value={pInvoiceId}
              onChange={(e) => {
                setPInvoiceId(e.target.value);
                const found = invoices.find((i) => i.id === e.target.value);
                if (found) setPAmount(String(found.balanceDue));
              }}
              required
            >
              <option value="">Select unpaid invoice...</option>
              {openInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} — {inv.customerName} (Due {formatMoney(inv.balanceDue, inv.currency)})
                </option>
              ))}
            </select>
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label={`Amount (${selectedPaymentInvoice?.currency || 'UGX'})`} required>
              <input type="number" min="0.01" step="0.01" className="bcl-input font-mono" value={pAmount} onChange={(e) => setPAmount(e.target.value)} required />
            </FormField>
            <FormField label="Payment Date" required>
              <input type="date" className="bcl-input font-mono" value={pDate} onChange={(e) => setPDate(e.target.value)} required />
            </FormField>
            <FormField label="Payment Method">
              <select className="bcl-input" value={pMethod} onChange={(e) => setPMethod(e.target.value)}>
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>{PAYMENT_METHOD_LABELS[pm] || pm}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Transaction Reference">
              <input className="bcl-input font-mono" value={pRef} onChange={(e) => setPRef(e.target.value)} placeholder="Bank / MoMo Txn ID" />
            </FormField>
          </div>
          <FormField label="Notes">
            <input className="bcl-input" value={pNotes} onChange={(e) => setPNotes(e.target.value)} placeholder="Optional receipt note" />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPayModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={!pInvoiceId || submittingPay}>
              {submittingPay ? 'Saving...' : 'Save Payment Receipt'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* CREDIT NOTE MODAL */}
      <Modal
        open={Boolean(creditTarget)}
        onClose={() => setCreditTarget(null)}
        title={creditTarget ? `Issue Credit Note · ${creditTarget.invoiceNumber}` : 'Credit Note'}
      >
        <form onSubmit={handleIssueCreditNote} className="space-y-3.5">
          <FormField label={`Credit Amount (${creditTarget?.currency || 'UGX'})`} required>
            <input type="number" min="0.01" step="0.01" className="bcl-input font-mono" value={cnAmount} onChange={(e) => setCnAmount(e.target.value)} required />
          </FormField>
          <FormField label="Reason" required>
            <textarea rows={3} className="bcl-input" value={cnReason} onChange={(e) => setCnReason(e.target.value)} required />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreditTarget(null)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={submittingCredit}>
              {submittingCredit ? 'Issuing...' : 'Issue Credit Note'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* RECORD DIRECT COST MODAL */}
      <Modal open={newExpOpen} onClose={() => setNewExpOpen(false)} title="Record Direct Shipment Cost">
        <form onSubmit={handleCreateExpense} className="space-y-3.5">
          <FormField label="Shipment" required>
            <select className="bcl-input" value={exShipmentId} onChange={(e) => setExShipmentId(e.target.value)} required>
              <option value="">Select shipment...</option>
              {shipments.map((s) => (
                <option key={s.id} value={s.id}>{s.trackingNumber} — {s.originCity} → {s.destCity}</option>
              ))}
            </select>
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Category">
              <select className="bcl-input" value={exCategory} onChange={(e) => setExCategory(e.target.value)}>
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Payee / Authority">
              <input className="bcl-input" value={exVendor} onChange={(e) => setExVendor(e.target.value)} placeholder="e.g. URA / Malaba Port" />
            </FormField>
          </div>
          <FormField label="Description" required>
            <input className="bcl-input" value={exDesc} onChange={(e) => setExDesc(e.target.value)} required />
          </FormField>
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Amount" required>
              <input type="number" min="0.01" step="0.01" className="bcl-input font-mono" value={exAmount} onChange={(e) => setExAmount(e.target.value)} required />
            </FormField>
            <FormField label="Currency">
              <select className="bcl-input" value={exCurrency} onChange={(e) => setExCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="Date" required>
              <input type="date" className="bcl-input font-mono" value={exDate} onChange={(e) => setExDate(e.target.value)} required />
            </FormField>
          </div>
          <FormField label="Amount Already Paid">
            <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={exPaid} onChange={(e) => setExPaid(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setNewExpOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={submittingExp}>
              {submittingExp ? 'Saving...' : 'Save Cost'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
