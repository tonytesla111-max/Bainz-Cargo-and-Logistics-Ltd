import { Download, FileSpreadsheet, Package, Printer, ShieldCheck, Wallet } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertBanner,
  Button,
  EmptyState,
  KpiMetric,
  PageHeader,
  SectionCard,
  SkeletonTable,
  StatusText,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import {
  EXPENSE_CATEGORY_LABELS,
  exportToCsv,
  formatDateEAT,
  formatDateTimeEAT,
  formatMoney,
  formatWeight,
  PAYMENT_METHOD_LABELS,
  SHIPMENT_STATUS_META,
} from '../lib/format';

interface ReportSummaryResponse {
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    invoiceDate: string;
    companyName: string;
    trackingNumber: string;
    originCity: string;
    destCity: string;
    totalAmount: number;
    paidAmount: number;
    balanceDue: number;
    currency: string;
    status: string;
  }>;
  shipments: Array<{
    id: string;
    shipmentNumber: string;
    trackingNumber: string;
    loadingDate?: string | null;
    shipperName: string;
    originCity: string;
    originCountry: string;
    destCity: string;
    destCountry: string;
    cargoScope: string;
    weightKg?: number | null;
    freightAmount?: number | null;
    currency?: string;
    status: string;
    vehicleReg?: string | null;
    driverName?: string | null;
  }>;
  expenses: Array<{
    id: string;
    expenseDate: string;
    category: string;
    description: string;
    trackingNumber?: string | null;
    vehicleReg?: string | null;
    transporterName?: string | null;
    paymentMethod: string;
    referenceNumber?: string | null;
    amount: number;
    currency: string;
  }>;
}

interface AuditLogRow {
  id: string;
  userId?: string | null;
  userName?: string | null;
  userEmail?: string | null;
  userRole?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  ipAddress?: string | null;
  metadata?: string | null;
  createdAt: string;
}

type ReportTab = 'shipments' | 'invoices' | 'expenses' | 'audit';

export default function ReportsAuditPage() {
  const { settings, isAdmin, hasRole } = useAuth();
  const canViewReports = isAdmin() || hasRole('MANAGER', 'VIEWER');

  const [tab, setTab] = useState<ReportTab>('shipments');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [report, setReport] = useState<ReportSummaryResponse>({ invoices: [], shipments: [], expenses: [] });
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const query = qs.toString() ? `?${qs.toString()}` : '';

      const tasks: Promise<unknown>[] = [];
      if (canViewReports) {
        tasks.push(
          api.get<ReportSummaryResponse>(`/finance/reports/summary${query}`).then((res) => setReport(res))
        );
      }
      if (isAdmin()) {
        tasks.push(
          api.get<{ data: AuditLogRow[] }>('/finance/audit-logs').then((res) => setAuditLogs(res.data || []))
        );
      }
      await Promise.all(tasks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, canViewReports, isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summaryStats = useMemo(() => {
    const shipmentFreight = report.shipments.reduce((s, r) => s + Number(r.freightAmount || 0), 0);
    const invoicedTotal = report.invoices
      .filter((i) => i.status !== 'CANCELLED')
      .reduce((s, i) => s + Number(i.totalAmount || 0), 0);
    const balanceTotal = report.invoices
      .filter((i) => i.status !== 'CANCELLED')
      .reduce((s, i) => s + Number(i.balanceDue || 0), 0);
    const expenseTotal = report.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    return { shipmentFreight, invoicedTotal, balanceTotal, expenseTotal };
  }, [report]);

  const handleExportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (tab === 'shipments') {
      exportToCsv(
        `bainz-shipments-report-${stamp}.csv`,
        ['Tracking No', 'Shipment No', 'Loading Date', 'Shipper', 'Origin', 'Destination', 'Scope', 'Weight (kg)', 'Vehicle', 'Driver', 'Freight', 'Currency', 'Status'],
        report.shipments.map((s) => [
          s.trackingNumber,
          s.shipmentNumber,
          formatDateEAT(s.loadingDate),
          s.shipperName,
          `${s.originCity}, ${s.originCountry}`,
          `${s.destCity}, ${s.destCountry}`,
          s.cargoScope,
          s.weightKg ?? '',
          s.vehicleReg ?? '',
          s.driverName ?? '',
          s.freightAmount ?? 0,
          s.currency || settings.defaultCurrency,
          SHIPMENT_STATUS_META[s.status]?.label || s.status,
        ])
      );
    } else if (tab === 'invoices') {
      exportToCsv(
        `bainz-invoices-report-${stamp}.csv`,
        ['Invoice No', 'Date', 'Client', 'Tracking No', 'Route', 'Total', 'Paid', 'Balance Due', 'Currency', 'Status'],
        report.invoices.map((i) => [
          i.invoiceNumber,
          formatDateEAT(i.invoiceDate),
          i.companyName,
          i.trackingNumber,
          `${i.originCity} -> ${i.destCity}`,
          i.totalAmount,
          i.paidAmount,
          i.balanceDue,
          i.currency,
          i.status,
        ])
      );
    } else if (tab === 'expenses') {
      exportToCsv(
        `bainz-expenses-report-${stamp}.csv`,
        ['Date', 'Category', 'Description', 'Tracking No', 'Vehicle', 'Transporter', 'Payment Method', 'Reference', 'Amount', 'Currency'],
        report.expenses.map((e) => [
          formatDateEAT(e.expenseDate),
          EXPENSE_CATEGORY_LABELS[e.category] || e.category,
          e.description,
          e.trackingNumber ?? '',
          e.vehicleReg ?? '',
          e.transporterName ?? '',
          PAYMENT_METHOD_LABELS[e.paymentMethod] || e.paymentMethod,
          e.referenceNumber ?? '',
          e.amount,
          e.currency,
        ])
      );
    } else if (tab === 'audit') {
      exportToCsv(
        `bainz-audit-log-${stamp}.csv`,
        ['Timestamp (EAT)', 'Actor', 'Email', 'Role', 'Action', 'Entity', 'Entity ID', 'IP Address', 'Details'],
        auditLogs.map((a) => [
          formatDateTimeEAT(a.createdAt),
          a.userName ?? 'System',
          a.userEmail ?? '',
          a.userRole ?? '',
          a.action,
          a.entity,
          a.entityId ?? '',
          a.ipAddress ?? '',
          a.metadata ?? '',
        ])
      );
    }
  };

  if (!canViewReports && !isAdmin()) {
    return (
      <div className="space-y-6">
        <PageHeader title="Executive Reports & Audit Trail" />
        <AlertBanner
          type="warning"
          message="Your account role does not have permission to view financial reports or security audit logs."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print">
        <PageHeader
          title="Executive Reports & Security Audit Trail"
          subtitle="Filter operational and financial registers by date, export CSV spreadsheets, or print corporate reports."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={handleExportCsv}>
                <Download size={15} />
                Export CSV
              </Button>
              <Button onClick={() => window.print()}>
                <Printer size={15} />
                Print Report
              </Button>
            </div>
          }
        />
      </div>

      {/* Print letterhead */}
      <div className="hidden print-only border-b-2 border-[#0F2942] pb-4 mb-4">
        <h1 className="font-display text-xl font-bold text-[#0F2942]">{settings.companyName}</h1>
        <p className="text-xs text-slate-600">
          Operations &amp; Financial Report · Generated {formatDateTimeEAT(new Date())}
          {(fromDate || toDate) && ` · Range: ${fromDate ? formatDateEAT(fromDate) : 'Start'} to ${toDate ? formatDateEAT(toDate) : 'Present'}`}
        </p>
      </div>

      {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}

      {/* Date Filter Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="bcl-input !w-44"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="bcl-input !w-44"
          />
        </div>
        <Button variant="secondary" onClick={loadData}>
          Apply Range
        </Button>
        {(fromDate || toDate) && (
          <Button
            variant="ghost"
            onClick={() => {
              setFromDate('');
              setToDate('');
            }}
          >
            Reset
          </Button>
        )}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label="Shipments in Period"
          value={report.shipments.length}
          subtext={`Freight value ${formatMoney(summaryStats.shipmentFreight, settings.defaultCurrency)}`}
        />
        <KpiMetric
          label="Invoiced Revenue"
          value={formatMoney(summaryStats.invoicedTotal, settings.defaultCurrency)}
          subtext={`${report.invoices.length} invoices`}
        />
        <KpiMetric
          label="Outstanding Balance"
          value={formatMoney(summaryStats.balanceTotal, settings.defaultCurrency)}
          tone={summaryStats.balanceTotal > 0 ? 'warning' : 'default'}
        />
        <KpiMetric
          label="Operating Expenses"
          value={formatMoney(summaryStats.expenseTotal, settings.defaultCurrency)}
          subtext={`${report.expenses.length} vouchers`}
        />
      </div>

      {/* Tabs */}
      <div className="no-print border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
        {[
          { key: 'shipments' as ReportTab, label: `Shipments Register (${report.shipments.length})`, icon: Package },
          { key: 'invoices' as ReportTab, label: `Invoices Register (${report.invoices.length})`, icon: FileSpreadsheet },
          { key: 'expenses' as ReportTab, label: `Expenses Register (${report.expenses.length})`, icon: Wallet },
          ...(isAdmin()
            ? [{ key: 'audit' as ReportTab, label: `Security Audit Log (${auditLogs.length})`, icon: ShieldCheck }]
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

      {/* ── SHIPMENTS REPORT ── */}
      {tab === 'shipments' && (
        <SectionCard title="Shipments Register" noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Tracking / Date</th>
                  <th className="px-4 py-3">Shipper &amp; Corridor</th>
                  <th className="px-4 py-3">Scope &amp; Weight</th>
                  <th className="px-4 py-3">Dispatch</th>
                  <th className="px-4 py-3 text-right">Freight</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              {loading ? (
                <SkeletonTable rows={5} cols={6} />
              ) : report.shipments.length === 0 ? (
                <tbody>
                  <tr>
                    <td colSpan={6}>
                      <EmptyState title="No shipments in selected range" description="Adjust your date filter to broaden the report." />
                    </td>
                  </tr>
                </tbody>
              ) : (
                <tbody className="divide-y divide-slate-100 text-sm">
                  {report.shipments.map((s) => {
                    const meta = SHIPMENT_STATUS_META[s.status] || { label: s.status, tone: 'neutral' as const };
                    return (
                      <tr key={s.id}>
                        <td className="px-4 py-3 align-top">
                          <Link to={`/shipments/${s.id}`} className="font-mono text-xs font-semibold text-[#0F2942] hover:underline">
                            {s.trackingNumber}
                          </Link>
                          <p className="text-xs text-slate-500 mt-0.5">{formatDateEAT(s.loadingDate)}</p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <p className="font-medium text-slate-900">{s.shipperName}</p>
                          <p className="text-xs text-slate-500">
                            {s.originCity} → {s.destCity}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top text-xs text-slate-600">
                          <p>{s.cargoScope.replace(/_/g, ' ')}</p>
                          <p className="font-mono text-slate-500">{formatWeight(s.weightKg)}</p>
                        </td>
                        <td className="px-4 py-3 align-top text-xs text-slate-600">
                          <p className="font-mono">{s.vehicleReg || 'Unassigned'}</p>
                          <p className="text-slate-500">{s.driverName || '—'}</p>
                        </td>
                        <td className="px-4 py-3 align-top text-right font-mono text-xs font-medium text-slate-900">
                          {formatMoney(s.freightAmount, s.currency || settings.defaultCurrency)}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <StatusText label={meta.label} tone={meta.tone} />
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

      {/* ── INVOICES REPORT ── */}
      {tab === 'invoices' && (
        <SectionCard title="Invoices Register" noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Invoice / Date</th>
                  <th className="px-4 py-3">Client &amp; Shipment</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              {loading ? (
                <SkeletonTable rows={5} cols={6} />
              ) : report.invoices.length === 0 ? (
                <tbody>
                  <tr>
                    <td colSpan={6}>
                      <EmptyState title="No invoices in selected range" description="Try clearing the date filter." />
                    </td>
                  </tr>
                </tbody>
              ) : (
                <tbody className="divide-y divide-slate-100 text-sm">
                  {report.invoices.map((i) => (
                    <tr key={i.id}>
                      <td className="px-4 py-3 align-top">
                        <p className="font-mono text-xs font-semibold text-slate-900">{i.invoiceNumber}</p>
                        <p className="text-xs text-slate-500">{formatDateEAT(i.invoiceDate)}</p>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <p className="font-medium text-slate-900">{i.companyName}</p>
                        <p className="text-xs text-slate-500">
                          {i.trackingNumber} · {i.originCity} → {i.destCity}
                        </p>
                      </td>
                      <td className="px-4 py-3 align-top text-right font-mono text-xs font-medium">
                        {formatMoney(i.totalAmount, i.currency)}
                      </td>
                      <td className="px-4 py-3 align-top text-right font-mono text-xs text-emerald-700">
                        {formatMoney(i.paidAmount, i.currency)}
                      </td>
                      <td className="px-4 py-3 align-top text-right font-mono text-xs font-semibold">
                        {formatMoney(i.balanceDue, i.currency)}
                      </td>
                      <td className="px-4 py-3 align-top text-xs font-medium text-slate-700">
                        {i.status.replace(/_/g, ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
          </div>
        </SectionCard>
      )}

      {/* ── EXPENSES REPORT ── */}
      {tab === 'expenses' && (
        <SectionCard title="Operating Expenses Register" noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Date &amp; Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              {loading ? (
                <SkeletonTable rows={5} cols={4} />
              ) : report.expenses.length === 0 ? (
                <tbody>
                  <tr>
                    <td colSpan={4}>
                      <EmptyState title="No expenses in selected range" description="Try broadening the date range." />
                    </td>
                  </tr>
                </tbody>
              ) : (
                <tbody className="divide-y divide-slate-100 text-sm">
                  {report.expenses.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-3 align-top">
                        <p className="text-xs font-medium text-slate-900">{formatDateEAT(e.expenseDate)}</p>
                        <p className="text-xs text-slate-500">{EXPENSE_CATEGORY_LABELS[e.category] || e.category}</p>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <p className="text-slate-900">{e.description}</p>
                        <p className="text-xs text-slate-500">
                          {[e.trackingNumber, e.vehicleReg, e.transporterName].filter(Boolean).join(' · ') || 'General'}
                        </p>
                      </td>
                      <td className="px-4 py-3 align-top text-xs text-slate-600">
                        <p>{PAYMENT_METHOD_LABELS[e.paymentMethod] || e.paymentMethod}</p>
                        {e.referenceNumber && <p className="font-mono text-slate-500">{e.referenceNumber}</p>}
                      </td>
                      <td className="px-4 py-3 align-top text-right font-mono text-xs font-semibold">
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

      {/* ── AUDIT LOG ── */}
      {tab === 'audit' && isAdmin() && (
        <SectionCard
          title="Security & Operations Audit Log"
          subtitle="Immutable trail of authentication events, shipments, documents, financial mutations, and role changes (EAT)."
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Timestamp (EAT)</th>
                  <th className="px-4 py-3">User &amp; Role</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">IP &amp; Context</th>
                </tr>
              </thead>
              {loading ? (
                <SkeletonTable rows={6} cols={5} />
              ) : auditLogs.length === 0 ? (
                <tbody>
                  <tr>
                    <td colSpan={5}>
                      <EmptyState title="No audit events logged yet" description="System activity will appear here automatically." />
                    </td>
                  </tr>
                </tbody>
              ) : (
                <tbody className="divide-y divide-slate-100 text-xs">
                  {auditLogs.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {formatDateTimeEAT(a.createdAt)}
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-900">{a.userName || 'System / Unauthenticated'}</p>
                        {a.userRole && <p className="text-slate-500">{a.userRole.replace(/_/g, ' ')}</p>}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0F2942]">{a.action}</td>
                      <td className="px-4 py-2.5 text-slate-700">
                        {a.entity}
                        {a.entityId && <span className="font-mono text-slate-400 ml-1">#{a.entityId.slice(0, 8)}</span>}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 max-w-xs truncate" title={a.metadata || ''}>
                        {a.ipAddress && <span className="font-mono mr-2">{a.ipAddress}</span>}
                        {a.metadata && <span className="font-mono text-[11px]">{a.metadata}</span>}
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
  );
}
