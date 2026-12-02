import { useCallback, useEffect, useState } from 'react';
import { PiloTabHero } from '../components/PiloTabHero';
import { AlertBanner, Button, SectionCard } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { downloadCsv, formatDate, formatDateTime, formatUgx } from '../lib/format';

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
}

interface AuditLog {
  id: string;
  action: string;
  entity: string;
  entityId?: string | null;
  userName?: string | null;
  userRole?: string | null;
  ipAddress?: string | null;
  createdAt: string;
}

export function ReportsAuditPage() {
  const { hasRole } = useAuth();
  const canAudit = hasRole('SUPER_ADMIN', 'MANAGEMENT');

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const [rep, logs] = await Promise.all([
        api.get<ReportSummary>(`/finance/reports/summary?${qs.toString()}`),
        canAudit ? api.get<{ data: AuditLog[] }>('/finance/audit-logs') : Promise.resolve({ data: [] }),
      ]);
      setReport(rep);
      setAuditLogs(logs.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load executive reports.');
    }
  }, [from, to, canAudit]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const totalArBilled = report?.customerInvoices.reduce((s, r) => s + Number(r.convertedTotalUgx || 0), 0) || 0;
  const totalApBilled = report?.transporterInvoices.reduce((s, r) => s + Number(r.convertedAmountUgx || 0), 0) || 0;
  const totalDirectExp = report?.expenses.reduce((s, r) => s + Number(r.convertedAmountUgx || 0), 0) || 0;
  const grossContribution = totalArBilled - totalApBilled - totalDirectExp;

  const exportCsv = () => {
    if (!report) return;
    downloadCsv(
      `bainz-financial-summary-${from || 'all'}-${to || 'latest'}.csv`,
      ['Type', 'Ref', 'Date', 'Party', 'Tracking No', 'Amount UGX', 'Status'],
      [
        ...report.customerInvoices.map((i) => ['Customer Invoice (AR)', i.invoiceNumber, i.invoiceDate, i.customerName, i.trackingNumber, i.convertedTotalUgx, i.status]),
        ...report.transporterInvoices.map((t) => ['Transporter Bill (AP)', t.supplierInvoiceNo, t.invoiceDate, t.transporterName, t.trackingNumber, -t.convertedAmountUgx, t.status]),
        ...report.expenses.map((e) => ['Direct Expense', e.category, e.expenseDate, e.description, e.trackingNumber, -e.convertedAmountUgx, e.paymentStatus]),
      ]
    );
  };

  const marginPct = totalArBilled > 0 ? Math.max(0, Math.min(100, Math.round((grossContribution / totalArBilled) * 100))) : 0;

  return (
    <div className="space-y-4">
      <PiloTabHero
        title="Executive Reports & Audit"
        subtitle="Period AR/AP summaries, direct clearing costs & audit logs"
        extraAction={
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            Print
          </Button>
        }
        primaryAction={{
          title: 'Export Period CSV',
          subtitle: 'Download AR invoices, AP bills & expenses spreadsheet',
          onClick: exportCsv,
        }}
        leftMetric={{
          value: formatUgx(totalArBilled),
          label: 'Customer Revenue (AR)',
          subtext: `${report?.customerInvoices.length || 0} AR · ${formatUgx(totalApBilled + totalDirectExp)} costs`,
        }}
        rightMetric={{
          value: formatUgx(grossContribution),
          label: 'Gross Contribution',
          subtext: `Margin: ${marginPct}%`,
          progressPct: marginPct,
        }}
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />

      <div className="bg-white border border-black/[0.06] rounded-2xl p-3.5 flex flex-wrap items-end gap-3 no-print">
        <div className="flex-1 min-w-[140px] sm:flex-initial">
          <label className="block text-xs font-medium text-slate-600 mb-1">From Date</label>
          <input type="date" className="bcl-input font-mono" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="flex-1 min-w-[140px] sm:flex-initial">
          <label className="block text-xs font-medium text-slate-600 mb-1">To Date</label>
          <input type="date" className="bcl-input font-mono" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {(from || to) && (
          <Button variant="secondary" onClick={() => { setFrom(''); setTo(''); }}>
            Reset Range
          </Button>
        )}
      </div>

      {report && (
        <div className="grid lg:grid-cols-2 gap-6">
          <SectionCard title="Customer Invoices (AR)" noPadding>
            <div className="md:hidden divide-y divide-slate-100">
              {report.customerInvoices.map((i) => (
                <div key={i.invoiceNumber} className="p-4 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-slate-900">{i.invoiceNumber} · {formatDate(i.invoiceDate)}</p>
                    <p className="text-slate-600 truncate">{i.customerName}</p>
                  </div>
                  <span className="font-mono font-semibold text-[#0B1A2E] shrink-0">{formatUgx(i.convertedTotalUgx)}</span>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Invoice</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5 text-right">Amount (UGX)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.customerInvoices.map((i) => (
                    <tr key={i.invoiceNumber}>
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">{i.invoiceNumber} · {formatDate(i.invoiceDate)}</td>
                      <td className="px-4 py-2.5">{i.customerName}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold whitespace-nowrap">{formatUgx(i.convertedTotalUgx)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard title="Transporter Payables (AP)" noPadding>
            <div className="md:hidden divide-y divide-slate-100">
              {report.transporterInvoices.map((t) => (
                <div key={t.supplierInvoiceNo} className="p-4 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-slate-900">{t.supplierInvoiceNo} · {formatDate(t.invoiceDate)}</p>
                    <p className="text-slate-600 truncate">{t.transporterName}</p>
                  </div>
                  <span className="font-mono font-semibold text-[#0B1A2E] shrink-0">{formatUgx(t.convertedAmountUgx)}</span>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Bill Ref</th>
                    <th className="px-4 py-2.5">Transporter</th>
                    <th className="px-4 py-2.5 text-right">Amount (UGX)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.transporterInvoices.map((t) => (
                    <tr key={t.supplierInvoiceNo}>
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">{t.supplierInvoiceNo} · {formatDate(t.invoiceDate)}</td>
                      <td className="px-4 py-2.5">{t.transporterName}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold whitespace-nowrap">{formatUgx(t.convertedAmountUgx)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      )}

      {canAudit && (
        <SectionCard title="Immutable Security & Operations Audit Trail" subtitle="Latest 200 authenticated actions across RBAC, approvals, and ledgers" noPadding>
          <div className="md:hidden divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {auditLogs.map((a) => (
              <div key={a.id} className="p-4 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[#0B1A2E]">{a.action}</span>
                  <span className="font-mono text-[11px] text-slate-500">{formatDateTime(a.createdAt)}</span>
                </div>
                <p className="text-slate-600">
                  {a.userName || 'System'} ({a.userRole || '—'}) · {a.entity}
                </p>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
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
                    <td className="px-4 py-2 font-medium text-slate-900">{a.userName || 'System'} <span className="text-slate-400">({a.userRole || '—'})</span></td>
                    <td className="px-4 py-2 font-mono text-[#0B1A2E]">{a.action}</td>
                    <td className="px-4 py-2 text-slate-600">{a.entity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
