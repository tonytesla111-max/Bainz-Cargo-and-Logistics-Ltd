import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { OfflineIndicator } from './components/PwaControls';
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
const CustomsDocsPage = lazy(() => import('./pages/CustomsDocsPage').then((m) => ({ default: m.CustomsDocsPage })));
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

function PublicWorkspaceUnavailable() {
  return (
    <main className="min-h-screen bg-[#F3F6FA] flex items-center justify-center p-6 text-center">
      <div className="max-w-md space-y-3">
        <h1 className="text-lg font-bold text-[#0B1A2E]">Workspace unavailable</h1>
        <p className="text-sm text-slate-600">The shared workspace could not be opened. Check the server connection and try again.</p>
        <button type="button" onClick={() => window.location.reload()} className="rounded-xl bg-[#0B1A2E] px-4 py-2 text-sm font-semibold text-white">Retry</button>
      </div>
    </main>
  );
}

function RoleGuard({ roles, children, useInternalShell = true }: { roles: UserRole[]; children: ReactNode; useInternalShell?: boolean }) {
  const { user, loading, getHomePath } = useAuth();

  if (loading) return <StartupScreen />;
  if (!user) return <PublicWorkspaceUnavailable />;
  if (!roles.includes(user.role)) return <Navigate to={getHomePath(user.role)} replace />;
  return useInternalShell ? <Layout>{children}</Layout> : <>{children}</>;
}

function CatchAllRedirect() {
  const { user, loading, getHomePath } = useAuth();

  if (loading) return <StartupScreen />;
  if (!user) return <PublicWorkspaceUnavailable />;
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
              <Route
                path="/"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE']}>
                    <DashboardPage />
                  </RoleGuard>
                }
              />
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
              <Route
                path="/customs"
                element={
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT']}>
                    <CustomsDocsPage />
                  </RoleGuard>
                }
              />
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
                  <RoleGuard roles={['SUPER_ADMIN', 'MANAGEMENT', 'FINANCE']}>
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
