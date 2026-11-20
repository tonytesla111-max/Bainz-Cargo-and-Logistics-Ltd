import { ArrowRight, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CorridorMap, type MapShipmentPoint } from '../components/CorridorMap';
import { AlertBanner, Button, KpiMetric, PageHeader, SectionCard, StatusText } from '../components/ui';
import { api } from '../lib/api';
import {
  EXPENSE_CATEGORY_LABELS,
  formatDateEAT,
  formatMoney,
  SHIPMENT_STATUS_META,
} from '../lib/format';

interface DashboardPayload {
  summary: {
    totalShipments: number;
    activeShipments: number;
    deliveredShipments: number;
    delayedOrException: number;
    onTimeRatePct: number | null;
    evaluatedDeliveries: number;
    openRFQs: number;
    totalVehicles: number;
    totalDrivers: number;
    totalBilled: number;
    totalCollected: number;
    outstandingReceivables: number;
    totalExpenses: number;
    netOperatingMargin: number;
  };
  shipmentsByStatus: Array<{ status: string; count: number }>;
  corridorStats: Array<{ corridor: string; shipments: number; revenue: number }>;
  expenseBreakdown: Array<{ category: string; amount: number }>;
  recentShipments: Array<{
    id: string;
    shipmentNumber: string;
    trackingNumber: string;
    originCity: string;
    destCity: string;
    cargoScope: string;
    status: string;
    freightAmount: number | null;
    currency: string;
    loadingDate: string;
    shipperName: string;
    vehicleReg?: string | null;
    driverName?: string | null;
  }>;
  activeMapPoints: MapShipmentPoint[];
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<DashboardPayload>('/finance/analytics/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-12 bg-slate-200/70 rounded animate-pulse w-72" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return <AlertBanner type="error" message={error || 'Dashboard data unavailable.'} />;
  }

  const s = data.summary;
  const expenseChart = data.expenseBreakdown.map((e) => ({
    name: EXPENSE_CATEGORY_LABELS[e.category] || e.category,
    amount: e.amount,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Overview"
        subtitle="Live freight operations, East African corridor status, and UGX financial performance"
        action={
          <Link to="/shipments">
            <Button>
              <Plus size={15} /> Book Cargo
            </Button>
          </Link>
        }
      />

      {/* Primary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiMetric
          label="Active Shipments"
          value={s.activeShipments}
          subtext={`${s.totalShipments} total · ${s.deliveredShipments} delivered`}
        />
        <KpiMetric
          label="On-Time Delivery Rate"
          value={s.onTimeRatePct != null ? `${s.onTimeRatePct}%` : '—'}
          subtext={
            s.evaluatedDeliveries > 0
              ? `Measured across ${s.evaluatedDeliveries} completed deliveries`
              : 'Requires completed deliveries with ETA'
          }
          tone={s.onTimeRatePct != null && s.onTimeRatePct >= 85 ? 'success' : 'default'}
        />
        <KpiMetric
          label="Outstanding Receivables"
          value={formatMoney(s.outstandingReceivables)}
          subtext={`Collected ${formatMoney(s.totalCollected)} of ${formatMoney(s.totalBilled)}`}
          tone={s.outstandingReceivables > 0 ? 'warning' : 'success'}
        />
        <KpiMetric
          label="Net Operating Margin"
          value={formatMoney(s.netOperatingMargin)}
          subtext={`Direct & operating costs: ${formatMoney(s.totalExpenses)}`}
          tone={s.netOperatingMargin >= 0 ? 'success' : 'danger'}
        />
      </div>

      {/* Secondary Operations Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric label="Active Fleet Vehicles" value={s.totalVehicles} subtext="Registered trucks & trailers" />
        <KpiMetric label="Active Drivers" value={s.totalDrivers} subtext="Verified permits & profiles" />
        <KpiMetric label="Open Procurement RFQs" value={s.openRFQs} subtext="Awaiting transporter bids/award" />
        <KpiMetric
          label="Delayed / Exceptions"
          value={s.delayedOrException}
          subtext="Shipments requiring escalation"
          tone={s.delayedOrException > 0 ? 'danger' : 'default'}
        />
      </div>

      {/* Live East Africa Corridor Map + Status Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <SectionCard
          title="Active East Africa Corridors & GPS Positions"
          subtitle="Live vehicle telemetry and latest tracking checkpoints across Uganda and regional routes"
          className="xl:col-span-2"
        >
          <CorridorMap points={data.activeMapPoints} height={360} />
        </SectionCard>

        <SectionCard title="Shipment Pipeline" subtitle="Current breakdown across 12 tracking stages">
          <div className="space-y-3">
            {data.shipmentsByStatus.length === 0 ? (
              <p className="text-xs text-slate-500">No shipments recorded yet.</p>
            ) : (
              data.shipmentsByStatus.map((row) => {
                const meta = SHIPMENT_STATUS_META[row.status] || { label: row.status, tone: 'neutral' as const };
                const pct = s.totalShipments > 0 ? Math.round((row.count / s.totalShipments) * 100) : 0;
                return (
                  <div key={row.status} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <StatusText label={meta.label} tone={meta.tone} />
                      <span className="font-mono font-medium text-slate-700">
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-[#0F2942] rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </SectionCard>
      </div>

      {/* Financial & Corridor Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="Freight Revenue by Corridor (UGX)" subtitle="Top origin-to-destination lanes">
          {data.corridorStats.length === 0 ? (
            <p className="text-xs text-slate-500 py-10 text-center">No corridor revenue recorded yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data.corridorStats} margin={{ top: 8, right: 8, left: 10, bottom: 48 }}>
                <CartesianGrid vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="corridor"
                  tick={{ fill: '#475569', fontSize: 11 }}
                  angle={-25}
                  textAnchor="end"
                  interval={0}
                />
                <YAxis
                  tick={{ fill: '#475569', fontSize: 11 }}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000000)}M`}
                />
                <Tooltip formatter={(val) => formatMoney(Number(val ?? 0))} />
                <Bar dataKey="revenue" fill="#0F2942" radius={[3, 3, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </SectionCard>

        <SectionCard title="Operating Cost Breakdown (UGX)" subtitle="Fuel, transporter payouts, border & direct costs">
          {expenseChart.length === 0 ? (
            <p className="text-xs text-slate-500 py-10 text-center">No expenses logged yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={expenseChart} margin={{ top: 8, right: 8, left: 10, bottom: 48 }}>
                <CartesianGrid vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#475569', fontSize: 11 }}
                  angle={-25}
                  textAnchor="end"
                  interval={0}
                />
                <YAxis
                  tick={{ fill: '#475569', fontSize: 11 }}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000000)}M`}
                />
                <Tooltip formatter={(val) => formatMoney(Number(val ?? 0))} />
                <Bar dataKey="amount" fill="#B45309" radius={[3, 3, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </SectionCard>
      </div>

      {/* Recent Shipments Table */}
      <SectionCard
        title="Recent Consignments"
        subtitle="Latest cargo bookings and dispatches"
        noPadding
        action={
          <Link to="/shipments" className="text-xs font-medium text-[#0F2942] hover:underline inline-flex items-center gap-1">
            View all shipments <ArrowRight size={13} />
          </Link>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Tracking #</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Corridor</th>
                <th className="px-4 py-3">Vehicle / Driver</th>
                <th className="px-4 py-3">Loading Date</th>
                <th className="px-4 py-3 text-right">Freight</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recentShipments.map((sh) => {
                const meta = SHIPMENT_STATUS_META[sh.status] || { label: sh.status, tone: 'neutral' as const };
                return (
                  <tr key={sh.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0F2942]">
                      <Link to={`/shipments/${sh.id}`} className="hover:underline">
                        {sh.trackingNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-800">{sh.shipperName}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {sh.originCity} → {sh.destCity}
                      <span className="text-xs text-slate-400 ml-1.5">· {sh.cargoScope.replace(/_/g, ' ')}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <span className="font-mono text-slate-800">{sh.vehicleReg || 'Unassigned'}</span>
                      {sh.driverName && <span> · {sh.driverName}</span>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{formatDateEAT(sh.loadingDate)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-right font-medium text-slate-900">
                      {sh.freightAmount ? formatMoney(sh.freightAmount, sh.currency) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText label={meta.label} tone={meta.tone} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
