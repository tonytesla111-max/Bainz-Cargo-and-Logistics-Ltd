import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { ProductionAuthGate } from './components/ProductionAuthGate';
import { OfflineIndicator } from './components/PwaControls';
import { AuthProvider, useAuth, type UserRole } from './context/AuthContext';

const AuthCallbackPage = lazy(() =>
  import('./pages/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage }))
);
const CustomerPortalPage = lazy(() =>
  import('./pages/CustomerPortalPage').then((m) => ({ default: m.CustomerPortalPage }))
);
const CustomersQuotationsPage = lazy(() => import('./pages/CustomersQuotationsPage').then((m) => ({ default: m.CustomersQuotationsPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const DriverPortalPage = lazy(() => import('./pages/DriverPortalPage').then((m) => ({ default: m.DriverPortalPage })));
const FinancePage = lazy(() => import('./pages/FinancePage').then((m) => ({ default: m.FinancePage })));
const PublicTrackingPage = lazy(() =>
  import('./pages/PublicTrackingPage').then((m) => ({ default: m.PublicTrackingPage }))
);
const ReportsAuditPage = lazy(() => import('./pages/ReportsAuditPage').then((m) => ({ default: m.ReportsAuditPage })));
const SettingsUsersPage = lazy(() => import('./pages/SettingsUsersPage').then((m) => ({ default: m.SettingsUsersPage })));
const ShipmentDetailPage = lazy(() => import('./pages/ShipmentDetailPage').then((m) => ({ default: m.ShipmentDetailPage })));
const ShipmentsPage = lazy(() => import('./pages/ShipmentsPage').then((m) => ({ default: m.ShipmentsPage })));
const TransportersProcurementPage = lazy(() =>
  import('./pages/TransportersProcurementPage').then((m) => ({ default: m.TransportersProcurementPage }))
);

function StartupScreen() {
  return (
    <main className="min-h-screen bg-[#F3F6FA] flex items-center justify-center p-6" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="h-10 w-10 rounded-full border-[3px] border-[#D7DFE9] border-t-[#FF6B00] animate-spin" />
        <div>
          <p className="text-sm font-semibold text-[#0B1A2E]">Bainz Cargo &amp; Logistics</p>
          <p className="mt-1 text-xs text-slate-500">Preparing your workspace…</p>
        </div>
      </div>
    </main>
  );
}


function PublicDashboardLanding() {
  return (
    <main className="min-h-screen bg-[#F3F6FA] text-[#0B1A2E]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link to="/" className="min-w-0">
            <span className="block truncate font-display text-base font-bold">Bainz Cargo &amp; Logistics</span>
            <span className="text-[11px] font-medium text-slate-500">Cargo visibility &amp; logistics workspace</span>
          </Link>
          <nav className="flex shrink-0 items-center gap-2">
            <Link to="/login" className="rounded-xl px-3 py-2 text-xs font-semibold text-[#0B1A2E] hover:bg-slate-100">
              Account
            </Link>
            <Link to="/login" className="rounded-xl bg-[#0B1A2E] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#172D49]">
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
        <div>
          <p className="mb-4 inline-flex rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-orange-800">
            Cargo dashboard
          </p>
          <h1 className="max-w-2xl font-display text-4xl font-bold leading-[1.05] tracking-[-0.04em] sm:text-6xl">
            Your cargo operations, in one place.
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-6 text-slate-600 sm:text-base">
            Sign in to view your shipments, delivery progress, overdue cargo, documents and account activity.
            Your dashboard only displays records belonging to your account.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/login" className="rounded-xl bg-[#FF6B00] px-5 py-3 text-sm font-bold text-[#0B1A2E] shadow-sm hover:bg-[#F47A1B]">
              Sign in to your account
            </Link>
            <Link to="/login" className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-[#0B1A2E] hover:bg-slate-50">
              Create an account
            </Link>
          </div>
        </div>

        <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-slate-500">Dashboard preview</p>
              <h2 className="mt-1 font-display text-xl font-bold">Your account overview</h2>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-bold text-slate-500">Private</span>
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            Operational values are hidden until you sign in. No customer or shipment data is exposed publicly.
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            {[
              { label: 'My shipments', hint: 'Sign in to view' },
              { label: 'Overdue cargo', hint: 'Sign in to view' },
              { label: 'Deliveries', hint: 'Sign in to view' },
              { label: 'Account balance', hint: 'Sign in to view' },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4">
                <p className="text-xs font-semibold text-slate-600">{item.label}</p>
                <p className="mt-3 font-display text-2xl font-bold text-slate-300">—</p>
                <p className="mt-1 text-[10px] font-medium text-slate-400">{item.hint}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-2xl bg-[#0B1A2E] p-4 text-white">
            <p className="text-xs font-bold">Your account. Your records.</p>
            <p className="mt-1 text-[11px] leading-5 text-slate-300">
              After sign-in, saved shipment and cargo updates appear in your own workspace.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-3 px-5 pb-12 sm:grid-cols-3 sm:px-8">
        {[
          { title: 'Shipment tracking', description: 'Follow the progress of cargo already saved to your account.' },
          { title: 'Overdue alerts', description: 'See delayed or overdue shipments linked to your account.' },
          { title: 'Account access', description: 'Sign in or create an account to reach your personal workspace.' },
        ].map((item) => (
          <div key={item.title} className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold">{item.title}</h3>
            <p className="mt-2 text-xs leading-5 text-slate-500">{item.description}</p>
          </div>
        ))}
      </section>
      <footer className="border-t border-slate-200 bg-white px-5 py-5 text-center text-[11px] text-slate-500">
        Bainz Cargo &amp; Logistics Ltd · <Link to="/track" className="font-semibold text-[#0B1A2E] hover:underline">Public cargo tracking</Link>
      </footer>
    </main>
  );
}

function HomeRoute() {
  const { user, loading } = useAuth();

  if (loading) return <StartupScreen />;
  if (!user) return <PublicDashboardLanding />;
  if (user.role === 'CUSTOMER') return <Navigate to="/customer" replace />;
  if (user.role === 'DRIVER') return <Navigate to="/driver" replace />;
  if (user.role === 'CLEARING_AGENT') return <Navigate to="/shipments" replace />;
  if (['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'].includes(user.role)) {
    return <Layout><DashboardPage /></Layout>;
  }
  return <PublicDashboardLanding />;
}

function RoleGuard({ roles, children, useInternalShell = true }: { roles: UserRole[]; children: ReactNode; useInternalShell?: boolean }) {
  const { user, loading, getHomePath } = useAuth();

  if (loading) return <StartupScreen />;
  if (!user) return <ProductionAuthGate />;
  if (!roles.includes(user.role)) return <Navigate to={getHomePath(user.role)} replace />;
  return useInternalShell ? <Layout>{children}</Layout> : <>{children}</>;
}

function CatchAllRedirect() {
  const { user, loading, getHomePath } = useAuth();

  if (loading) return <StartupScreen />;
  if (!user) return <ProductionAuthGate />;
  return <Navigate to={getHomePath(user.role)} replace />;
}

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          {quotaExceeded && (
            <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
              <span>
                Google Maps Platform quota reached. If you are the app owner, visit{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-950 hover:text-amber-800"
                >
                  maps developer site
                </a>{' '}
                for instructions to update your account.
              </span>
            </div>
          )}
          <OfflineIndicator />
          <Suspense fallback={<StartupScreen />}>
            <Routes>
              {/* Public Cargo Tracking & Supabase OAuth Callback */}
              <Route path="/track" element={<PublicTrackingPage />} />
              <Route path="/auth/callback" element={<AuthCallbackPage />} />
              <Route path="/login" element={<CatchAllRedirect />} />

              {/* Dedicated Simplified Partner & Customer Portals */}
              <Route
                path="/customer/*"
                element={
                  <RoleGuard roles={['CUSTOMER']} useInternalShell={false}>
                    <CustomerPortalPage />
                  </RoleGuard>
                }
              />
              <Route path="/transporter/*" element={<CatchAllRedirect />} />
              <Route path="/agency/*" element={<CatchAllRedirect />} />
              <Route
                path="/driver/*"
                element={
                  <RoleGuard roles={['DRIVER']} useInternalShell={false}>
                    <DriverPortalPage />
                  </RoleGuard>
                }
              />

              {/* Internal Operations Control & Management Routes */}
              <Route path="/" element={<HomeRoute />} />
              <Route
                path="/shipments"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT']}>
                    <ShipmentsPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/shipments/:id"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT']}>
                    <ShipmentDetailPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/procurement"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE']}>
                    <TransportersProcurementPage />
                  </RoleGuard>
                }
              />
              <Route path="/customs" element={<Navigate to="/shipments" replace />} />
              <Route
                path="/finance"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'FINANCE', 'OPERATIONS']}>
                    <FinancePage />
                  </RoleGuard>
                }
              />
              <Route
                path="/customers"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE']}>
                    <CustomersQuotationsPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/reports"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE']}>
                    <ReportsAuditPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/settings"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT']}>
                    <SettingsUsersPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/profile"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT']}>
                    <SettingsUsersPage />
                  </RoleGuard>
                }
              />

              <Route path="*" element={<CatchAllRedirect />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
