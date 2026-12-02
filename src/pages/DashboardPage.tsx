import { ArrowRight, CheckCircle2, Circle, Plus, Rocket, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { type MapShipmentPoint } from '../components/CorridorMap';
import { PiloTabHero } from '../components/PiloTabHero';
import { AlertBanner, Button, EmptyState, getTimeGreeting, SectionCard, StatusText } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { formatDate, formatUgx, SHIPMENT_STATUS_META } from '../lib/format';

interface DashboardData {
  summary: {
    totalShipments: number;
    activeShipments: number;
    awaitingCollection: number;
    inTransit: number;
    customsPending: number;
    delayedShipments: number;
    completedShipments: number;
    openRfqs: number;
    verifiedTransporters: number;
    pendingVerificationTransporters: number;
    customerReceivablesUgx: number;
    totalLiabilitiesDueUgx: number;
  };
  startupProgress?: {
    customersCount: number;
    transportersCount: number;
    verifiedTransportersCount: number;
    clearingAgentsCount: number;
    invoicesCount: number;
    routesCount: number;
    companyProfile: {
      hasLogo: boolean;
      hasContact: boolean;
      hasLegalIds: boolean;
      hasPaymentInstructions: boolean;
      companyReady: boolean;
    };
  };
  recentShipments: Array<{
    id: string;
    trackingNumber: string;
    shipmentMode: string;
    originCity: string;
    destCity: string;
    status: string;
    convertedRevenueUgx: number;
    bookingDate: string;
    customerName: string;
    legCount: number;
  }>;
  activeMapPoints: MapShipmentPoint[];
}

const LAUNCHPAD_DISMISS_KEY = 'bcl_launchpad_dismissed_v1';

export function DashboardPage() {
  const { user, hasRole } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [launchpadDismissed, setLaunchpadDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LAUNCHPAD_DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    api
      .get<DashboardData>('/finance/analytics/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load dashboard analytics.'))
      .finally(() => setLoading(false));
  }, []);

  const dismissLaunchpad = () => {
    setLaunchpadDismissed(true);
    try {
      localStorage.setItem(LAUNCHPAD_DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const greeting = getTimeGreeting();
  const firstName = user?.name?.split(' ')[0] || 'Operations';

  if (loading) {
    return (
      <div className="space-y-5 sm:space-y-6">
        <div className="pt-3 sm:pt-6 pb-1 sm:pb-2">
          <h1 className="font-display text-[2.25rem] sm:text-[2.95rem] lg:text-[3.35rem] font-medium text-[#0B1A2E] tracking-[-0.035em] leading-[1.06]">
            {greeting}, {firstName}
          </h1>
          <p className="text-sm sm:text-[15px] font-semibold text-[#0B1A2E]/85 mt-3 sm:mt-3.5 tracking-[-0.01em]">
            Today&apos;s corridors
          </p>
        </div>
        <div className="grid lg:grid-cols-12 gap-3.5 sm:gap-4">
          <div className="lg:col-span-7 h-[280px] sm:h-[340px] bg-[#0B1A2E] rounded-[26px] animate-pulse" />
          <div className="lg:col-span-5 space-y-3">
            <div className="h-20 bg-[#FF6B00]/60 rounded-[22px] animate-pulse" />
            <div className="grid grid-cols-2 gap-3">
              <div className="h-24 bg-[#E9EFF7] rounded-[22px] animate-pulse" />
              <div className="h-24 bg-[#0B1A2E]/90 rounded-[22px] animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl sm:text-3xl font-medium text-[#0B1A2E] tracking-[-0.03em]">
          {greeting}, {firstName}
        </h1>
        <AlertBanner type="error" message={error || 'Unable to load dashboard data.'} />
      </div>
    );
  }

  const s = data.summary;
  const sp = data.startupProgress;
  const deliveredRate =
    s.totalShipments > 0 ? Math.round((s.completedShipments / s.totalShipments) * 100) : 0;

  const canBook = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');
  const isNewCompany = s.totalShipments === 0;

  const startupSteps = sp
    ? [
        {
          id: 'company',
          title: 'Set up company profile',
          detail: sp.companyProfile.companyReady
            ? 'Contacts, TIN & billing saved'
            : 'Add phone, TIN & payment details',
          done: sp.companyProfile.companyReady,
          to: '/settings?focus=company',
          cta: 'Configure',
        },
        {
          id: 'customer',
          title: 'Add first customer',
          detail:
            sp.customersCount > 0
              ? `${sp.customersCount} shipper(s) active`
              : 'Register a shipper or importer',
          done: sp.customersCount > 0,
          to: '/customers?new=customer',
          cta: 'Add Client',
        },
        {
          id: 'transporter',
          title: 'Verify a transport partner',
          detail:
            sp.verifiedTransportersCount > 0
              ? `${sp.verifiedTransportersCount} verified carrier(s)`
              : sp.transportersCount > 0
                ? `${sp.transportersCount} pending verification`
                : 'Onboard & verify your first carrier',
          done: sp.verifiedTransportersCount > 0,
          to: '/procurement?new=transporter',
          cta: sp.transportersCount > 0 ? 'Verify' : 'Add Carrier',
        },
        {
          id: 'shipment',
          title: 'Book first cargo',
          detail:
            s.totalShipments > 0
              ? `${s.totalShipments} booking(s) live`
              : `${sp.routesCount} corridor presets ready`,
          done: s.totalShipments > 0,
          to: sp.customersCount > 0 ? '/shipments?new=1' : '/customers?new=customer',
          cta: 'Book Cargo',
        },
        {
          id: 'invoice',
          title: 'Issue first invoice',
          detail:
            sp.invoicesCount > 0
              ? `${sp.invoicesCount} invoice(s) issued`
              : 'Generate VAT-ready AR billing',
          done: sp.invoicesCount > 0,
          to: '/finance?new=ar_invoice',
          cta: 'Create Bill',
        },
      ]
    : [];

  const completedSteps = startupSteps.filter((st) => st.done).length;
  const setupPct = startupSteps.length > 0 ? Math.round((completedSteps / startupSteps.length) * 100) : 100;
  const showLaunchpad = startupSteps.length > 0 && completedSteps < startupSteps.length && !launchpadDismissed;

  const smartPrimaryAction =
    isNewCompany && sp && sp.customersCount === 0 && canBook
      ? {
          title: 'Add first customer',
          subtitle: 'Register a shipper to begin quoting & booking',
          to: '/customers?new=customer',
        }
      : canBook
        ? {
            title: 'Book new cargo',
            subtitle: `${s.awaitingCollection} awaiting pickup · ${s.customsPending} customs`,
            to: '/shipments?new=1',
          }
        : {
            title: 'View shipments',
            subtitle: `${s.activeShipments} active · ${s.customsPending} customs`,
            to: '/shipments',
          };

  return (
    <div className="space-y-5">
      <PiloTabHero
        title={`${greeting}, ${firstName}`}
        subtitle={isNewCompany ? "Today's dispatch" : "Today's corridors"}
        mapPoints={data.activeMapPoints}
        focusCta={{ label: 'View Shipments', to: '/shipments' }}
        primaryAction={smartPrimaryAction}
        leftMetric={{
          value: s.activeShipments,
          label: 'Active Shipments',
          subtext: isNewCompany ? `${sp?.customersCount || 0} clients · ${sp?.verifiedTransportersCount || 0} carriers` : `${s.inTransit} in transit`,
        }}
        rightMetric={{
          value: formatUgx(s.customerReceivablesUgx),
          label: 'Receivables Due',
          subtext: isNewCompany ? `${setupPct}% launch setup` : `${deliveredRate}% delivered`,
          progressPct: isNewCompany ? setupPct : deliveredRate,
        }}
      />

      {/* Day-1 Company Startup Launchpad */}
      {showLaunchpad && (
        <section className="bg-[#0B1A2E] text-white rounded-3xl border border-white/10 p-4 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-full bg-[#FF6B00] text-[#0B1A2E] flex items-center justify-center shrink-0">
                <Rocket size={18} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base sm:text-lg font-bold text-white">
                    Launch Your Cargo Operations
                  </h2>
                  <span className="font-mono text-xs font-bold text-[#FF6B00]">
                    {completedSteps}/{startupSteps.length} ready
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Complete these steps to go from day-one startup to live dispatches and billing.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissLaunchpad}
              aria-label="Hide launch checklist"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 flex items-center justify-center shrink-0 transition-colors"
            >
              <X size={15} />
            </button>
          </div>

          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#FF6B00] transition-all duration-300"
              style={{ width: `${Math.max(setupPct, 6)}%` }}
            />
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {startupSteps.map((step, idx) => (
              <Link
                key={step.id}
                to={step.to}
                className={`p-3.5 rounded-2xl border transition-colors flex flex-col justify-between gap-2.5 ${
                  step.done
                    ? 'bg-white/[0.04] border-white/10 text-slate-300'
                    : 'bg-white/[0.08] border-white/15 hover:border-[#FF6B00] text-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-slate-400">0{idx + 1}</span>
                  {step.done ? (
                    <CheckCircle2 size={16} className="text-[#FF6B00] shrink-0" />
                  ) : (
                    <Circle size={16} className="text-slate-500 shrink-0" />
                  )}
                </div>
                <div>
                  <p className={`text-xs font-bold ${step.done ? 'line-through text-slate-400' : 'text-white'}`}>
                    {step.title}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{step.detail}</p>
                </div>
                {!step.done && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF6B00]">
                    {step.cta} <ArrowRight size={11} />
                  </span>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      <SectionCard
        title="Recent Shipments"
        noPadding
        action={
          <Link to="/shipments" className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1A2E] hover:underline">
            View All <ArrowRight size={13} />
          </Link>
        }
      >
        {data.recentShipments.length === 0 ? (
          <EmptyState
            title="Ready for your first cargo booking"
            description="East Africa & international corridors are pre-loaded. Register a customer and create your first booking to track shipments and generate invoices."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                {sp && sp.customersCount === 0 && (
                  <Link to="/customers?new=customer">
                    <Button variant="secondary" size="sm">
                      <Plus size={14} /> Add Customer
                    </Button>
                  </Link>
                )}
                <Link to="/shipments?new=1">
                  <Button variant="accent" size="sm">
                    <Plus size={14} /> Book First Shipment
                  </Button>
                </Link>
              </div>
            }
          />
        ) : (
          <>
            <div className="sm:hidden divide-y divide-slate-100">
              {data.recentShipments.map((sh) => {
                const st = SHIPMENT_STATUS_META[sh.status] || { label: sh.status, tone: 'neutral' as const };
                return (
                  <Link
                    key={sh.id}
                    to={`/shipments/${sh.id}`}
                    className="block p-4 space-y-2 hover:bg-[#F3F6FA]/70 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-sm text-[#0B1A2E] truncate">{sh.trackingNumber}</p>
                        <p className="text-xs font-medium text-slate-700 truncate">{sh.customerName}</p>
                      </div>
                      <StatusText label={st.label} tone={st.tone} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="truncate">
                        {sh.originCity} → {sh.destCity}
                      </span>
                      <span className="font-mono font-semibold text-[#0B1A2E] shrink-0">
                        {formatUgx(sh.convertedRevenueUgx)}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>

            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F3F6FA] text-xs text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-6 py-3 font-medium">Tracking No.</th>
                    <th className="px-6 py-3 font-medium">Customer</th>
                    <th className="px-6 py-3 font-medium">Route</th>
                    <th className="px-6 py-3 font-medium">Status</th>
                    <th className="px-6 py-3 font-medium text-right">Value (UGX)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentShipments.map((sh) => {
                    const st = SHIPMENT_STATUS_META[sh.status] || { label: sh.status, tone: 'neutral' as const };
                    return (
                      <tr key={sh.id} className="hover:bg-[#F3F6FA]/70 transition-colors">
                        <td className="px-6 py-3.5">
                          <Link to={`/shipments/${sh.id}`} className="font-mono font-semibold text-[#0B1A2E] hover:underline">
                            {sh.trackingNumber}
                          </Link>
                          <p className="text-[11px] text-slate-400 font-mono">{formatDate(sh.bookingDate)}</p>
                        </td>
                        <td className="px-6 py-3.5 font-medium text-slate-800">{sh.customerName}</td>
                        <td className="px-6 py-3.5 text-slate-700">
                          {sh.originCity} → {sh.destCity}
                        </td>
                        <td className="px-6 py-3.5">
                          <StatusText label={st.label} tone={st.tone} />
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono font-medium text-[#0B1A2E]">
                          {formatUgx(sh.convertedRevenueUgx)}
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
    </div>
  );
}
