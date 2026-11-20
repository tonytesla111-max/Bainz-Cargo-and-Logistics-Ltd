import {
  BarChart3,
  Building2,
  ClipboardList,
  Compass,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  Truck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV_GROUPS = [
  {
    section: 'Operations',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/shipments', label: 'Shipments & Dispatch', icon: Package },
      { to: '/quotations', label: 'Quotations & Rates', icon: FileSpreadsheet },
      { to: '/rfq', label: 'Transporter RFQ', icon: ClipboardList },
    ],
  },
  {
    section: 'Assets & Network',
    items: [
      { to: '/fleet', label: 'Fleet, Drivers & GPS', icon: Truck },
      { to: '/network', label: 'Companies & Corridors', icon: Building2 },
    ],
  },
  {
    section: 'Finance & Oversight',
    items: [
      { to: '/finance', label: 'Invoices, Payments & Costs', icon: Receipt },
      { to: '/reports', label: 'Reports & Audit Log', icon: BarChart3 },
      { to: '/settings', label: 'Company & Users', icon: Settings },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Operations Overview',
  '/shipments': 'Shipments & Dispatch',
  '/quotations': 'Freight Quotations & Rate Cards',
  '/rfq': 'Transporter Procurement (RFQ)',
  '/fleet': 'Fleet, Drivers & GPS Telemetry',
  '/network': 'Companies, Corridors & Cargo Types',
  '/finance': 'Financial Ledger & Profitability',
  '/reports': 'Executive Reports & Audit Trail',
  '/settings': 'Company Settings & User Access',
};

export default function Layout() {
  const { user, settings, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const currentSection =
    ROUTE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/shipments/') ? 'Shipment Detail & Tracking' : 'Operations');

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[#0F2942] text-slate-100">
      {/* Brand header */}
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-3">
        <Link to="/" onClick={() => setMobileOpen(false)} className="flex items-center gap-3 min-w-0">
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={settings.companyName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-md object-contain bg-white p-1 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-md bg-amber-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
              BC
            </div>
          )}
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-white leading-tight truncate">
              {settings.companyName}
            </p>
            <p className="text-[11px] text-slate-300 truncate">Uganda &amp; East Africa Freight</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded text-slate-300 hover:text-white"
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.section}>
            <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">{group.section}</p>
            <div className="space-y-0.5">
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-white/15 text-white font-medium'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`
                  }
                >
                  <Icon size={16} className="shrink-0" />
                  <span className="truncate">{label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Public portal shortcut + user account */}
      <div className="px-3 py-4 border-t border-white/10 space-y-2.5">
        <Link
          to="/track"
          className="flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium text-amber-200 hover:text-white hover:bg-white/10 transition-colors"
        >
          <Compass size={15} className="shrink-0" />
          <span>Public Tracking Portal</span>
        </Link>

        <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-md bg-black/20">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{user?.name}</p>
            <p className="text-[11px] text-slate-300 truncate">{user?.role?.replace(/_/g, ' ')}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10 shrink-0"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {navContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{navContent}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 rounded-md text-slate-600 hover:bg-slate-100"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0">
              <span className="hidden sm:inline truncate">{settings.companyName}</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-medium text-slate-900 truncate">{currentSection}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0 text-xs text-slate-600">
            <span className="hidden md:inline font-mono">
              {settings.defaultCurrency} · {settings.timezone}
            </span>
            <Link
              to="/shipments"
              className="px-3.5 py-2 rounded-md bg-[#0F2942] text-white text-xs font-medium hover:bg-[#173B5E] transition-colors whitespace-nowrap shrink-0"
            >
              New Shipment
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
