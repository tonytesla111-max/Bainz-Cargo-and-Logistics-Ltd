import { ArrowLeft } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { BrandMark } from './components/BrandMark';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { ProductionAuthGate } from './components/ProductionAuthGate';
import { OfflineIndicator } from './components/PwaControls';
import { WorkspaceSwitcher } from './components/WorkspaceSwitcher';
import { AuthProvider, useAuth, type UserRole } from './context/AuthContext';

const AuthCallbackPage = lazy(() =>
  import('./pages/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage }))
);
const ClearingAgencyPortalPage = lazy(() =>
  import('./pages/ClearingAgencyPortalPage').then((m) => ({ default: m.ClearingAgencyPortalPage }))
);
const CustomerPortalPage = lazy(() =>
  import('./pages/CustomerPortalPage').then((m) => ({ default: m.CustomerPortalPage }))
);
const CustomersQuotationsPage = lazy(() => import('./pages/CustomersQuotationsPage').then((m) => ({ default: m.CustomersQuotationsPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const PublicOperationsPage = lazy(() => import('./pages/PublicOperationsPage').then((m) => ({ default: m.PublicOperationsPage })));
const DriverPortalPage = lazy(() => import('./pages/DriverPortalPage').then((m) => ({ default: m.DriverPortalPage })));
const FinancePage = lazy(() => import('./pages/FinancePage').then((m) => ({ default: m.FinancePage })));
const LiveMapPage = lazy(() => import('./pages/LiveMapPage').then((m) => ({ default: m.LiveMapPage })));
const PublicTrackingPage = lazy(() =>
  import('./pages/PublicTrackingPage').then((m) => ({ default: m.PublicTrackingPage }))
);
const ReportsAuditPage = lazy(() => import('./pages/ReportsAuditPage').then((m) => ({ default: m.ReportsAuditPage })));
const SettingsUsersPage = lazy(() => import('./pages/SettingsUsersPage').then((m) => ({ default: m.SettingsUsersPage })));
const ShipmentDetailPage = lazy(() => import('./pages/ShipmentDetailPage').then((m) => ({ default: m.ShipmentDetailPage })));
const ShipmentsPage = lazy(() => import('./pages/ShipmentsPage').then((m) => ({ default: m.ShipmentsPage })));
const TransporterPortalPage = lazy(() =>
  import('./pages/TransporterPortalPage').then((m) => ({ default: m.TransporterPortalPage }))
);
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


function LoginRoute() {
  const { loading } = useAuth();

  if (loading) return <StartupScreen />;
  return <ProductionAuthGate />;
}

function RoleGuard({ roles, children, useInternalShell = true }: { roles: UserRole[]; children: ReactNode; useInternalShell?: boolean }) {
  const { user, loading, getHomePath } = useAuth();

  if (loading) return <StartupScreen />;
  if (!user) return <Navigate to="/admin" replace />;
  if (!roles.includes(user.role)) return <Navigate to={getHomePath(user.role)} replace />;
  return useInternalShell ? <Layout>{children}</Layout> : <>{children}</>;
}

function AccountGuard({ children }: { children: ReactNode }) {
  const { user, loading, isInternalStaff, branding, getHomePath } = useAuth();

  if (loading) return <StartupScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (isInternalStaff) return <Layout>{children}</Layout>;

  const portalName =
    user.role === 'CUSTOMER'
      ? 'Customer Portal'
      : user.role === 'DRIVER'
        ? 'Driver Portal'
        : user.role === 'TRANSPORTER_ADMIN'
          ? 'Transporter Portal'
          : 'Clearing Agency Portal';

  return (
    <div className="min-h-screen bg-[#F3F6FA] text-[#0B1A2E] overflow-x-clip flex flex-col">
      <header className="sticky top-0 z-30 h-13 bg-[#F3F6FA]/95 backdrop-blur-md border-b border-black/[0.06] px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={getHomePath(user.role)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-black/10 hover:bg-[#E6ECF4] text-xs font-semibold text-[#0B1A2E] transition-colors shrink-0"
          >
            <ArrowLeft size={13} />
            <span className="hidden min-[400px]:inline">Back to {portalName}</span>
            <span className="min-[400px]:hidden">Back</span>
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <BrandMark logoUrl={branding.logoUrl} companyName={branding.companyName} size="sm" />
            <span className="font-display font-bold text-sm text-[#0B1A2E] truncate hidden sm:inline">
              {branding.companyName}
            </span>
          </div>
        </div>
        <WorkspaceSwitcher variant="light" />
      </header>
      <main className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-10 flex-1">
        {children}
      </main>
    </div>
  );
}

function CatchAllRedirect() {
  const { user, loading, getHomePath } = useAuth();

  if (loading) return <StartupScreen />;
  if (!user) return <Navigate to="/" replace />;
  return <Navigate to={getHomePath(user.role)} replace />;
}

function PublicLandingRoute() {
  const { user, loading } = useAuth();

  if (loading) return <StartupScreen />;
  // The public dashboard stays public for visitors, but an authenticated
  // Super Administrator must never be left on the public landing page.
  if (user?.role === 'SUPER_ADMIN') return <Navigate to="/operations" replace />;
  return <PublicOperationsPage />;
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
              {/* Public Cargo Tracking, Auth Callback & Sign In */}
              <Route path="/track" element={<PublicTrackingPage />} />
              <Route path="/auth/callback" element={<AuthCallbackPage />} />
              <Route path="/login" element={<LoginRoute />} />
              <Route path="/admin" element={<LoginRoute />} />

              {/* Dedicated Simplified Partner & Customer Portals */}
              <Route
                path="/customer/*"
                element={
                  <RoleGuard roles={['CUSTOMER']} useInternalShell={false}>
                    <CustomerPortalPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/transporter/*"
                element={
                  <RoleGuard roles={['TRANSPORTER_ADMIN']} useInternalShell={false}>
                    <TransporterPortalPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/agency/*"
                element={
                  <RoleGuard roles={['CLEARING_AGENT']} useInternalShell={false}>
                    <ClearingAgencyPortalPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/driver/*"
                element={
                  <RoleGuard roles={['DRIVER']} useInternalShell={false}>
                    <DriverPortalPage />
                  </RoleGuard>
                }
              />

              {/* Internal Operations Control & Management Routes */}
              <Route path="/" element={<PublicLandingRoute />} />
              <Route
                path="/operations"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE']}>
                    <DashboardPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/shipments"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT', 'TRANSPORTER_ADMIN']}>
                    <ShipmentsPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/shipments/:id"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT', 'TRANSPORTER_ADMIN']}>
                    <ShipmentDetailPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/procurement"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'TRANSPORTER_ADMIN']}>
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
                path="/quotations"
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
                path="/map"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE']}>
                    <LiveMapPage />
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
                  <AccountGuard>
                    <SettingsUsersPage />
                  </AccountGuard>
                }
              />
              <Route
                path="/profile"
                element={
                  <AccountGuard>
                    <SettingsUsersPage />
                  </AccountGuard>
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
