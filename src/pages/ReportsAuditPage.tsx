import { AlertTriangle, BarChart3, Building2, CreditCard, Download, FileText, History, Package, Printer, Receipt, Users, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertBanner,
  Button,
  EmptyState,
  KpiMetric,
  PageHeader,
  SectionCard,
  StatusText,
  TabBar,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import {
  downloadCsv,
  FINANCIAL_STATUS_META,
  formatDate,
  formatDateTime,
  formatUgx,
  SHIPMENT_STATUS_META,
} from '../lib/format';

interface ReportSummary {
  customerInvoices: Array<{
    invoiceNumber: string;
    invoiceDate: string;
    customerName: string;
    trackingNumber: string;
    convertedTotalUgx: number;
    paidAmount: number;
    exchangeRate: number;
    balanceDue: number;
    status: string;
  }>;
  transporterInvoices: Array<{
    supplierInvoiceNo: string;
    invoiceDate: string;
    transporterName: string;
    trackingNumber: string;
    convertedAmountUgx: number;
    balanceDue: number;
    exchangeRate: number;
    status: string;
  }>;
  expenses: Array<{
    expenseDate: string;
    trackingNumber: string;
    category: string;
    description: string;
    convertedAmountUgx: number;
    paymentStatus: string;
  }>;
  shipmentsByStatus: Array<{
    status: string;
    count: number;
  }>;
  delayedShipments: Array<{
    id: string;
    shipmentNumber: string;
    trackingNumber: string;
    originCity: string;
    destCity: string;
    status: string;
    deliveryDeadline?: string | null;
    customerName: string;
  }>;
  shipmentsByCustomer: Array<{
    id: string;
    customerCode?: string | null;
    companyName: string;
    shipmentCount: number;
    deliveredCount: number;
    agreedRevenueUgx: number;
  }>;
}

interface AuditLog {
  id: string;
  action: string;
  entity: string;
  entityId?: string | null;
  userName?: string | null;
  userRole?: string | null;
  createdAt: string;
}

interface PipelineSummary {
  pendingBookings: number;
  registeredCustomers: number;
  pendingQuotations: number;
  outstandingInvoicesCount: number;
  outstandingInvoicesAmountUgx: number;
}

export function ReportsAuditPage() {
  const { hasRole } = useAuth();
  const canAudit = hasRole('SUPER_ADMIN', 'MANAGEMENT');
  const canOperate = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');

  const [tab, setTab] = useState<'operations' | 'financial' | 'audit'>('operations');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [pipeline, setPipeline] = useState<PipelineSummary | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const [rep, dash, logs] = await Promise.all([
        api.get<ReportSummary>(`/finance/reports/summary?${qs.toString()}`),
        api.get<{ summary: PipelineSummary }>('/finance/analytics/dashboard').catch(() => null),
        canAudit ? api.get<{ data: AuditLog[] }>('/finance/audit-logs') : Promise.resolve({ data: [] }),
      ]);
      setReport(rep);
      if (dash?.summary) setPipeline(dash.summary);
      setAuditLogs(logs.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load operational reports.');
    } finally {
      setLoading(false);
    }
  }, [from, to, canAudit]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const totalArBilled = report?.customerInvoices.reduce((s, r) => s + Number(r.convertedTotalUgx || 0), 0) || 0;
  const totalOutstanding =
    report?.customerInvoices.reduce((s, r) => s + Number(r.balanceDue || 0) * Number(r.exchangeRate || 1), 0) || 0;
  const totalDirectExp = report?.expenses.reduce((s, r) => s + Number(r.convertedAmountUgx || 0), 0) || 0;
  const totalShipmentsCount = report?.shipmentsByStatus.reduce((s, r) => s + Number(r.count || 0), 0) || 0;

  const exportCsv = () => {
    if (!report) return;
    downloadCsv(
      `bainz-operations-report-${from || 'all'}-${to || 'latest'}.csv`,
      ['Type', 'Ref', 'Date', 'Party', 'Tracking No', 'Amount UGX', 'Status'],
      [
        ...report.customerInvoices.map((i) => [
          'Customer Invoice',
          i.invoiceNumber,
          i.invoiceDate,
          i.customerName,
          i.trackingNumber,
          i.convertedTotalUgx,
          i.status,
        ]),
        ...report.expenses.map((e) => [
          'Direct Cost',
          e.category,
          e.expenseDate,
          e.description,
          e.trackingNumber,
          -e.convertedAmountUgx,
          e.paymentStatus,
        ]),
        ...report.shipmentsByCustomer.map((c) => [
          'Customer Volume',
          c.customerCode || '-',
          '',
          c.companyName,
          `${c.shipmentCount} shipments`,
          c.agreedRevenueUgx,
          `${c.deliveredCount} delivered`,
        ]),
      ]
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Operational & Financial Reports"
        subtitle="Real-time cargo volume, delay tracking, customer activity, and revenue summaries"
        action={
          <div className="flex flex-wrap gap-2 no-print">
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer size={14} /> Print
            </Button>
            <Button variant="accent" onClick={exportCsv} disabled={!report}>
              <Download size={14} /> Export CSV
            </Button>
          </div>
        }
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />

      {/* Bento KPI Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiMetric
          label="Total Shipments"
          value={totalShipmentsCount}
          icon={Package}
          surface="light"
        />
        <KpiMetric
          label="Delayed / Overdue"
          value={report?.delayedShipments.length || 0}
          icon={AlertTriangle}
          tone={(report?.delayedShipments.length || 0) > 0 ? 'danger' : 'default'}
          surface="light"
        />
        <KpiMetric
          label="Invoiced Revenue (UGX Eq.)"
          value={formatUgx(totalArBilled)}
          icon={Receipt}
          surface="dark"
        />
        <KpiMetric
          label="Outstanding Receivables"
          value={formatUgx(totalOutstanding)}
          icon={Wallet}
          tone={totalOutstanding > 0 ? 'warning' : 'success'}
          surface="soft"
        />
      </div>

      {/* Pipeline & Commercial Summary Strip + Quick Shortcuts (relocated from homepage) */}
      <div className="bg-slate-100 border border-black/[0.05] rounded-[24px] overflow-hidden grid grid-cols-2 sm:grid-cols-4 gap-px">
        <Link to="/shipments?status=BOOKING_RECEIVED" className="bg-white px-4 py-3 hover:bg-[#F3F6FA]/70 transition-colors">
          <p className="text-[11px] font-medium text-slate-500">Pending Bookings</p>
          <p className="mt-0.5 font-display text-lg font-bold text-[#0B1A2E] tabular-nums">
            {pipeline ? pipeline.pendingBookings : '—'}
          </p>
        </Link>
        <Link to="/customers" className="bg-white px-4 py-3 hover:bg-[#F3F6FA]/70 transition-colors">
          <p className="text-[11px] font-medium text-slate-500">Registered Customers</p>
          <p className="mt-0.5 font-display text-lg font-bold text-[#0B1A2E] tabular-nums">
            {pipeline ? pipeline.registeredCustomers : '—'}
          </p>
        </Link>
        <Link to="/finance" className="bg-white px-4 py-3 hover:bg-[#F3F6FA]/70 transition-colors">
          <p className="text-[11px] font-medium text-slate-500">Pending Quotations</p>
          <p className="mt-0.5 font-display text-lg font-bold text-[#0B1A2E] tabular-nums">
            {pipeline ? pipeline.pendingQuotations : '—'}
          </p>
        </Link>
        <Link to="/finance?tab=invoices" className="bg-white px-4 py-3 hover:bg-[#F3F6FA]/70 transition-colors">
          <p className="text-[11px] font-medium text-slate-500">Outstanding Invoices</p>
          <p className="mt-0.5 font-display text-lg font-bold text-[#0B1A2E] tabular-nums">
            {pipeline ? pipeline.outstandingInvoicesCount : '—'}
            {pipeline && pipeline.outstandingInvoicesAmountUgx > 0 && (
              <span className="ml-1.5 text-[11px] font-mono font-medium text-amber-700 break-words">
                ({formatUgx(pipeline.outstandingInvoicesAmountUgx)})
              </span>
            )}
          </p>
        </Link>
      </div>

      {/* Commercial & Customer Quick Shortcuts */}
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <div
          className={`bg-white border border-black/[0.06] rounded-2xl sm:rounded-full grid grid-cols-1 ${
            canOperate ? 'min-[480px]:grid-cols-3' : 'min-[480px]:grid-cols-2'
          } sm:inline-flex sm:items-center divide-y min-[480px]:divide-y-0 min-[480px]:divide-x divide-slate-100 overflow-hidden`}
        >
          {canOperate && (
            <Link
              to="/customers?new=1"
              className="min-h-[36px] px-4 py-1.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#0B1A2E] hover:bg-[#E6ECF4] transition-colors whitespace-nowrap"
            >
              <Building2 size={13} className="text-[#FF6B00] shrink-0" />
              <span>Add Customer</span>
            </Link>
          )}
          <Link
            to="/finance?new=quote"
            className="min-h-[36px] px-4 py-1.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#0B1A2E] hover:bg-[#E6ECF4] transition-colors whitespace-nowrap"
          >
            <FileText size={13} className="text-[#FF6B00] shrink-0" />
            <span>Create Quotation</span>
          </Link>
          <Link
            to="/finance?tab=payments&new=payment"
            className="min-h-[36px] px-4 py-1.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#0B1A2E] hover:bg-[#E6ECF4] transition-colors whitespace-nowrap"
          >
            <CreditCard size={13} className="text-[#FF6B00] shrink-0" />
            <span>Record Payment</span>
          </Link>
        </div>
      </div>

      {/* Tabs + Inline Date Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <TabBar
          activeId={tab}
          onChange={setTab}
          tabs={[
            { id: 'operations', label: 'Operational Reports', icon: BarChart3 },
            { id: 'financial', label: 'Invoices & Direct Costs', icon: Receipt },
            ...(canAudit ? [{ id: 'audit' as const, label: 'Activity Audit', icon: History, count: auditLogs.length }] : []),
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="From date"
            className="bcl-input font-mono w-auto h-9 py-1 px-3.5 rounded-full text-xs"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            aria-label="To date"
            className="bcl-input font-mono w-auto h-9 py-1 px-3.5 rounded-full text-xs"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          {(from || to) && (
            <Button variant="ghost" size="sm" onClick={() => { setFrom(''); setTo(''); }}>
              Reset
            </Button>
          )}
        </div>
      </div>

      {loading && !report ? (
        <div className="p-8 text-center text-xs text-slate-500">Generating report data...</div>
      ) : (
        <>
          {tab === 'operations' && report && (
            <div className="space-y-5">
              <div className="grid lg:grid-cols-2 gap-5">
                <SectionCard title="Shipments by Status" icon={Package} noPadding>
                  {report.shipmentsByStatus.length === 0 ? (
                    <EmptyState title="No shipments recorded" description="Booked cargo counts will appear here." />
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {report.shipmentsByStatus.map((row) => {
                        const meta = SHIPMENT_STATUS_META[row.status] || { label: row.status, tone: 'neutral' as const };
                        return (
                          <div key={row.status} className="px-4 py-2.5 flex items-center justify-between text-xs">
                            <StatusText label={meta.label} tone={meta.tone} />
                            <span className="font-mono font-bold text-[#0B1A2E] tabular-nums">{row.count}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </SectionCard>

                <SectionCard title="Delayed & Past-Deadline Shipments" icon={AlertTriangle} noPadding>
                  {report.delayedShipments.length === 0 ? (
                    <EmptyState title="Zero delayed shipments" description="All active shipments are currently on schedule." />
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {report.delayedShipments.map((s) => (
                        <Link
                          key={s.id}
                          to={`/shipments/${s.id}`}
                          className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-mono font-bold text-[#0B1A2E] flex items-center gap-1.5">
                              <AlertTriangle size={13} className="text-red-600 shrink-0" />
                              <span>{s.trackingNumber}</span>
                            </p>
                            <p className="text-slate-600 break-words">
                              {s.customerName} · {s.originCity} → {s.destCity}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <StatusText
                              label={SHIPMENT_STATUS_META[s.status]?.label || s.status}
                              tone={SHIPMENT_STATUS_META[s.status]?.tone || 'danger'}
                            />
                            <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                              ETA {formatDate(s.deliveryDeadline)}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </SectionCard>
              </div>

              <SectionCard title="Shipments by Customer" icon={Users} noPadding>
                {report.shipmentsByCustomer.length === 0 ? (
                  <EmptyState title="No active customers" description="Customer shipment volume will appear here." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Customer</th>
                          <th className="px-4 py-2.5 text-right">Total Shipments</th>
                          <th className="px-4 py-2.5 text-right">Delivered</th>
                          <th className="px-4 py-2.5 text-right">Agreed Revenue (UGX Eq.)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.shipmentsByCustomer.map((c) => (
                          <tr key={c.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-[#0B1A2E]">{c.companyName}</p>
                              {c.customerCode && <p className="font-mono text-[11px] text-slate-400">{c.customerCode}</p>}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">{c.shipmentCount}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">{c.deliveredCount}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#0B1A2E]">
                              {formatUgx(c.agreedRevenueUgx)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>
            </div>
          )}

          {tab === 'financial' && report && (
            <div className="grid lg:grid-cols-2 gap-5">
              <SectionCard title="Customer Invoices" icon={Receipt} noPadding>
                {report.customerInvoices.length === 0 ? (
                  <EmptyState title="No invoices in range" description="Adjust date filters or issue an invoice." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Invoice</th>
                          <th className="px-4 py-2.5">Customer</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Total (UGX)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.customerInvoices.map((i) => {
                          const st = FINANCIAL_STATUS_META[i.status] || { label: i.status, tone: 'neutral' as const };
                          return (
                            <tr key={i.invoiceNumber}>
                              <td className="px-4 py-2.5 font-mono font-semibold text-[#0B1A2E]">
                                {i.invoiceNumber}
                                <span className="block text-[11px] font-normal text-slate-500">{formatDate(i.invoiceDate)}</span>
                              </td>
                              <td className="px-4 py-2.5">{i.customerName}</td>
                              <td className="px-4 py-2.5"><StatusText label={st.label} tone={st.tone} /></td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                                {formatUgx(i.convertedTotalUgx)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>

              <SectionCard
                title="Direct Shipment Costs"
                icon={Wallet}
                subtitle={`Total recorded: ${formatUgx(totalDirectExp)}`}
                noPadding
              >
                {report.expenses.length === 0 ? (
                  <EmptyState title="No direct costs in range" description="Direct border, customs, or handling outlays appear here." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Shipment &amp; Date</th>
                          <th className="px-4 py-2.5">Description</th>
                          <th className="px-4 py-2.5 text-right">Amount (UGX)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.expenses.map((e, idx) => (
                          <tr key={`${e.trackingNumber}-${idx}`}>
                            <td className="px-4 py-2.5 font-mono">
                              {e.trackingNumber}
                              <span className="block text-[11px] text-slate-500">{formatDate(e.expenseDate)}</span>
                            </td>
                            <td className="px-4 py-2.5 text-slate-700">{e.description}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                              {formatUgx(e.convertedAmountUgx)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>
            </div>
          )}

          {tab === 'audit' && canAudit && (
            <SectionCard title="System Activity Audit Log" icon={History} subtitle="Latest 200 recorded actions" noPadding>
              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sticky top-0">
                    <tr>
                      <th className="px-4 py-2.5">Timestamp (EAT)</th>
                      <th className="px-4 py-2.5">User &amp; Role</th>
                      <th className="px-4 py-2.5">Action</th>
                      <th className="px-4 py-2.5">Entity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-2 font-mono text-slate-500 whitespace-nowrap">{formatDateTime(a.createdAt)}</td>
                        <td className="px-4 py-2 font-medium text-slate-900">
                          {a.userName || 'System'} <span className="text-slate-400">({a.userRole || '—'})</span>
                        </td>
                        <td className="px-4 py-2 font-mono text-[#0B1A2E]">{a.action}</td>
                        <td className="px-4 py-2 text-slate-600">{a.entity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}
        </>
      )}
    </div>
  );
}
