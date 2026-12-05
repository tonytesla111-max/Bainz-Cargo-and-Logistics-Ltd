import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileText,
  Package,
  Truck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CorridorMap, type MapShipmentPoint } from '../components/CorridorMap';
import {
  ActionBannerCard,
  AlertBanner,
  Button,
  EmptyState,
  getGreetingName,
  getTimeGreeting,
  KpiMetric,
  SectionCard,
  StatusText,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { formatMoney, formatUgx, SHIPMENT_STATUS_META } from '../lib/format';

interface DashboardData {
  summary: {
    totalShipments: number;
    activeShipments: number;
    deliveredShipments: number;
    delayedShipments: number;
  };
  activeMapPoints: MapShipmentPoint[];
  recentShipments: Array<{
    id: string;
    shipmentNumber: string;
    trackingNumber: string;
    shipmentMode: string;
    originCity: string;
    destCity: string;
    status: string;
    agreedCustomerRevenue: number | null;
    convertedRevenueUgx: number | null;
    currency: string | null;
    bookingDate: string;
    customerName: string;
  }>;
}

export function DashboardPage() {
  const { user, hasRole } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadDashboard = () => {
      api
        .get<DashboardData>('/finance/analytics/dashboard')
        .then(setData)
        .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load operational dashboard.'))
        .finally(() => setLoading(false));
    };
    loadDashboard();
    const refresh = window.setInterval(loadDashboard, 15000);
    return () => window.clearInterval(refresh);
  }, []);

  const greeting = getTimeGreeting();
  const displayName = getGreetingName(user?.name, 'Operations Team');
  const avatarInitials =
    displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || '')
      .join('')
      .toUpperCase() || 'BC';

  const s = data?.summary;
  const canOperate = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');
  const totalCount = s?.totalShipments ?? 0;
  const activeCount = s?.activeShipments ?? 0;
  const delayedCount = s?.delayedShipments ?? 0;
  const activeRatioPct = totalCount > 0 ? Math.min(100, Math.round((activeCount / totalCount) * 100)) : 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 2-line Editorial Greeting + Reports shortcut + Circular Avatar */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="dashboard-greeting overflow-visible py-2 font-display text-3xl sm:text-4xl font-bold text-[#0B1A2E] tracking-[-0.03em] leading-[1.5]">
            <span className="block pb-1">{greeting},</span>
            <span className="block break-words pb-1">{displayName}</span>
          </h1>
          <p className="mt-1.5 text-xs font-medium text-slate-500">Active corridors</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 pt-1">
          <Link to="/reports">
            <Button variant="secondary" size="sm">
              <BarChart3 size={13} />
              <span>Reports</span>
            </Button>
          </Link>
          <Link
            to="/settings"
            aria-label="Account profile and settings"
            className="w-10 h-10 rounded-full bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] font-display font-bold text-xs flex items-center justify-center shadow-sm transition-transform active:scale-95 shrink-0"
          >
            {avatarInitials}
          </Link>
        </div>
      </div>

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />

      {/* Dark Rounded Corridor Map Card with White Floating Pill CTA */}
      <CorridorMap
        points={data?.activeMapPoints || []}
        height={280}
        mobileHeight={200}
        onSelectPoint={(p) => navigate(`/shipments/${p.id}`)}
        overlayAction={
          <Link
            to="/shipments"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-[#FF6B00] text-[#0B1A2E] text-xs font-bold shadow-lg transition-colors"
          >
            <span>All Shipments</span>
            <ArrowRight size={13} />
          </Link>
        }
      />

      {/* Signature Accent Action Banner */}
      {canOperate ? (
        <ActionBannerCard
          title="New Shipment"
          subtitle="Register cargo booking & assign East African corridor"
          to="/shipments?new=1"
          icon={Package}
        />
      ) : (
        <ActionBannerCard
          title="Create Quotation"
          subtitle="Prepare freight quote and issue customer invoice"
          to="/finance?new=quote"
          icon={FileText}
        />
      )}

      {/* Primary 4-Card Bento KPI Row */}
      <section aria-label="Operational summary" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiMetric
          label="Total Shipments"
          value={loading ? '—' : totalCount}
          subtext="All recorded bookings"
          icon={Package}
          surface="light"
        />

        {/* Signature Dark Bento Card with #FF6B00 metric & progress bar */}
        <div className="rounded-[24px] bg-[#0B1A2E] border border-white/10 text-white px-4 py-3.5 sm:px-5 sm:py-4 min-w-0 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-400">Active Shipments</p>
              <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#FF6B00] tabular-nums tracking-tight leading-none">
                {loading ? '—' : activeCount}
              </p>
            </div>
            <span className="w-8 h-8 rounded-full bg-white/10 text-[#FF6B00] flex items-center justify-center shrink-0">
              <Truck size={15} aria-hidden="true" />
            </span>
          </div>
          <div className="mt-3 space-y-1">
            <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#FF6B00] transition-all duration-500"
                style={{ width: `${loading ? 0 : activeRatioPct}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-400 tabular-nums">
              {loading ? 'Loading...' : `${activeRatioPct}% of cargo active`}
            </p>
          </div>
        </div>

        <KpiMetric
          label="Delivered"
          value={loading ? '—' : s?.deliveredShipments ?? 0}
          subtext="Completed consignments"
          icon={CheckCircle2}
          tone="success"
          surface="soft"
        />

        <Link
          to="/shipments?status=DELAYED"
          className="block rounded-[24px] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1A2E]"
        >
          <KpiMetric
            label="Delayed"
            value={loading ? '—' : delayedCount}
            subtext={delayedCount > 0 ? 'Review delayed →' : 'Corridors on schedule'}
            icon={AlertTriangle}
            tone={delayedCount > 0 ? 'danger' : 'default'}
            surface="light"
          />
        </Link>
      </section>

      {/* Focused Recent Shipments Card */}
      <SectionCard
        title="Recent Shipments"
        subtitle="Latest cargo bookings across East Africa"
        icon={Package}
        action={
          <Link to="/shipments" className="text-xs font-semibold text-[#0B1A2E] hover:underline">
            View all →
          </Link>
        }
        noPadding
      >
        {!loading && (!data || data.recentShipments.length === 0) ? (
          <EmptyState
            icon={Package}
            title="No shipments recorded yet"
            description="Register your first cargo booking to track shipments across East Africa."
            action={
              canOperate ? (
                <Link to="/shipments?new=1">
                  <Button size="sm" variant="accent">New Shipment</Button>
                </Link>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2.5">Tracking</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Route</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Freight</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {(data?.recentShipments || []).slice(0, 5).map((row) => {
                  const st = SHIPMENT_STATUS_META[row.status] || { label: row.status, tone: 'neutral' as const };
                  const amountText =
                    row.agreedCustomerRevenue != null
                      ? formatMoney(row.agreedCustomerRevenue, row.currency || 'UGX')
                      : formatUgx(row.convertedRevenueUgx || 0);
                  return (
                    <tr key={row.id} className="hover:bg-[#F3F6FA]/60 transition-colors">
                      <td className="px-4 py-2.5">
                        <Link to={`/shipments/${row.id}`} className="font-mono font-semibold text-[#0B1A2E] hover:underline">
                          {row.trackingNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{row.customerName}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {row.originCity} → {row.destCity}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusText label={st.label} tone={st.tone} />
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {amountText}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
