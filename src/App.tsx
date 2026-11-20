import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import CompaniesRoutesPage from './pages/CompaniesRoutesPage';
import DashboardPage from './pages/DashboardPage';
import FinancePage from './pages/FinancePage';
import FleetDriversPage from './pages/FleetDriversPage';
import LoginPage from './pages/LoginPage';
import PublicTrackingPage from './pages/PublicTrackingPage';
import QuotationsPage from './pages/QuotationsPage';
import ReportsAuditPage from './pages/ReportsAuditPage';
import RfqPage from './pages/RfqPage';
import SettingsUsersPage from './pages/SettingsUsersPage';
import ShipmentDetailPage from './pages/ShipmentDetailPage';
import ShipmentsPage from './pages/ShipmentsPage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, initializing } = useAuth();
  if (initializing) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#0F2942] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-500">Loading Bainz Cargo &amp; Logistics...</p>
        </div>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public unauthenticated customer tracking portal */}
      <Route path="/track" element={<PublicTrackingPage />} />
      <Route path="/track/:trackingNumber" element={<PublicTrackingPage />} />

      {/* Hardened Login & First-Run Super Admin Setup */}
      <Route path="/login" element={<LoginPage />} />

      {/* Authenticated Operations Platform */}
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/shipments" element={<ShipmentsPage />} />
        <Route path="/shipments/:id" element={<ShipmentDetailPage />} />
        <Route path="/quotations" element={<QuotationsPage />} />
        <Route path="/rfq" element={<RfqPage />} />
        <Route path="/fleet" element={<FleetDriversPage />} />
        <Route path="/network" element={<CompaniesRoutesPage />} />
        <Route path="/finance" element={<FinancePage />} />
        <Route path="/reports" element={<ReportsAuditPage />} />
        <Route path="/settings" element={<SettingsUsersPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
