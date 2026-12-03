import {
  BarChart3,
  Building2,
  Compass,
  LayoutDashboard,
  MapPinned,
  Package,
  Plus,
  Receipt,
  Settings,
  Truck,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, type UserRole } from '../context/AuthContext';
import { ROLE_LABELS } from '../lib/format';
import { useActiveTabCreateAction } from '../lib/tabAction';
import { BrandMark } from './BrandMark';

export interface DockNavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  roles: UserRole[];
}

export const WORKSPACE_NAV_ITEMS: DockNavItem[] = [
  { to: '/', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'] },
  { to: '/shipments', label: 'Shipments', shortLabel: 'Shipments', icon: Package, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'] },
  { to: '/customers', label: 'Customers', shortLabel: 'Customers', icon: Building2, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'] },
  { to: '/procurement', label: 'Transporters & Drivers', shortLabel: 'Transport', icon: Truck, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'] },
  { to: '/finance', label: 'Quotations & Invoices', shortLabel: 'Billing', icon: Receipt, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'] },
  { to: '/map', label: 'Live Cargo Map', shortLabel: 'Map', icon: MapPinned, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'] },
  { to: '/reports', label: 'Reports & Audit', shortLabel: 'Reports', icon: BarChart3, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'] },
  { to: '/profile', label: 'Profile', shortLabel: 'Profile', icon: UserRound, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT'] },
];

export function getMobileDockItems(visibleNav: DockNavItem[]): DockNavItem[] {
  const preferred = ['/', '/shipments', '/finance'];
  const picked: DockNavItem[] = [];
  for (const path of preferred) {
    const found = visibleNav.find((n) => n.to === path);
    if (found && !picked.some((p) => p.to === found.to)) {
      picked.push(found);
    }
    if (picked.length === 3) break;
  }
  for (const item of visibleNav) {
    if (picked.length === 3) break;
    if (item.to === '/settings') continue;
    if (!picked.some((p) => p.to === item.to)) picked.push(item);
  }
  return picked;
}

export function usePrimaryCreateAction() {
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const registeredTabAction = useActiveTabCreateAction();

  return useMemo(() => {
    if (registeredTabAction) {
      return registeredTabAction;
    }
    if (hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS')) {
      return {
        label: 'New Shipment',
        onTrigger: () => navigate('/shipments?new=1'),
      };
    }
    if (hasRole('FINANCE')) {
      return {
        label: 'Create Quotation',
        onTrigger: () => navigate('/finance?new=quote'),
      };
    }
    return {
      label: 'Track Shipment',
      onTrigger: () => navigate('/track'),
    };
  }, [registeredTabAction, hasRole, navigate]);
}

function SidebarNavLink({ item }: { item: DockNavItem }) {
  const Icon = item.icon;
  const location = useLocation();
  const isSettingsAlias = item.to === '/profile' && location.pathname.startsWith('/settings');
  const isFinanceAlias = item.to === '/finance' && location.pathname.startsWith('/quotations');

  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) => {
        const active = isActive || isSettingsAlias || isFinanceAlias;
        return `min-h-[40px] flex items-center gap-2.5 pl-1.5 pr-3.5 rounded-full transition-colors whitespace-nowrap shrink-0 ${
          active
            ? 'bg-[#FF6B00] text-[#0B1A2E] font-bold shadow-sm'
            : 'text-slate-200 hover:bg-white/[0.08] hover:text-white font-medium'
        }`;
      }}
    >
      {({ isActive }) => {
        const active = isActive || isSettingsAlias || isFinanceAlias;
        return (
          <>
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                active ? 'bg-[#0B1A2E] text-[#FF6B00]' : 'bg-white/[0.09] text-slate-200'
              }`}
            >
              <Icon size={14} />
            </span>
            <span className="text-[13px] truncate">{item.label}</span>
          </>
        );
      }}
    </NavLink>
  );
}

/**
 * Persistent Tablet & Desktop Sidebar (768px+).
 * Renders all operational workspaces plus Track Shipment.
 */
export function DesktopSidebar() {
  const { user, branding, hasRole } = useAuth();
  const primaryPlusAction = usePrimaryCreateAction();

  const visibleNav = useMemo(
    () => WORKSPACE_NAV_ITEMS.filter((item) => hasRole(...item.roles)),
    [hasRole]
  );

  const userInitials =
    (user?.name || 'Bainz')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'BC';

  return (
    <aside
      aria-label="Primary sidebar navigation"
      className="hidden md:flex md:flex-col md:w-56 lg:w-60 shrink-0 sticky top-0 h-screen bg-[#0B1A2E] text-white border-r border-white/10 no-print"
    >
      {/* Brand Header */}
      <div className="h-12 px-4 flex items-center gap-2.5 border-b border-white/10 shrink-0">
        <NavLink to="/" className="flex items-center gap-2.5 min-w-0">
          <BrandMark logoUrl={branding.logoUrl} companyName={branding.companyName} size="sm" />
          <span className="font-display font-bold text-sm text-white truncate">
            {branding.companyName}
          </span>
        </NavLink>
      </div>

      {/* Primary Quick Create Action */}
      <div className="p-3 pb-1.5 shrink-0">
        <button
          type="button"
          onClick={primaryPlusAction.onTrigger}
          className="w-full min-h-[42px] pl-4 pr-1.5 py-1.5 rounded-full bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] text-xs font-bold inline-flex items-center justify-between gap-2 shadow-sm transition-colors cursor-pointer"
        >
          <span className="truncate">{primaryPlusAction.label}</span>
          <span className="w-7 h-7 rounded-full bg-[#0B1A2E] text-white flex items-center justify-center shrink-0">
            <Plus size={14} />
          </span>
        </button>
      </div>

      {/* Simplified Navigation */}
      <nav
        aria-label="Primary navigation"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-2 space-y-1.5"
      >
        {visibleNav.map((item) => (
          <SidebarNavLink key={item.to} item={item} />
        ))}

        <div className="pt-2.5 mt-2.5 border-t border-white/10">
          <NavLink
            to="/track"
            className={({ isActive }) =>
              `min-h-[40px] flex items-center gap-2.5 pl-1.5 pr-3.5 rounded-full transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#FF6B00] text-[#0B1A2E] font-bold shadow-sm'
                  : 'text-slate-200 hover:bg-white/[0.08] hover:text-white font-medium'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    isActive ? 'bg-[#0B1A2E] text-[#FF6B00]' : 'bg-white/[0.09] text-slate-200'
                  }`}
                >
                  <Compass size={14} />
                </span>
                <span className="text-[13px] truncate">Track Shipment</span>
              </>
            )}
          </NavLink>
        </div>
      </nav>

      {/* Footer User */}
      <div className="p-2.5 border-t border-white/10 shrink-0">
        <NavLink
          to="/settings"
          className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.08] transition-colors"
        >
          <span className="w-8 h-8 rounded-full bg-white/12 text-[#FF6B00] font-display font-bold text-xs flex items-center justify-center shrink-0">
            {userInitials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{user?.name || 'Operations Team'}</p>
            <p className="text-[11px] text-slate-400 truncate">
              {user ? ROLE_LABELS[user.role] || user.role : 'Staff'}
            </p>
          </div>
        </NavLink>
      </div>
    </aside>
  );
}

/**
 * Mobile Slide-Out Hamburger Drawer (< 768px) for items not in the mobile bottom bar.
 */
export function SidebarNav({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user, branding, hasRole } = useAuth();
  const location = useLocation();

  const visibleNav = useMemo(
    () => WORKSPACE_NAV_ITEMS.filter((item) => hasRole(...item.roles)),
    [hasRole]
  );

  const mobileOverflowNav = useMemo(() => {
    const dockPaths = new Set(getMobileDockItems(visibleNav).map((i) => i.to));
    dockPaths.add('/settings');
    return visibleNav.filter((item) => !dockPaths.has(item.to));
  }, [visibleNav]);

  useEffect(() => {
    onClose();
  }, [location.pathname, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const userInitials =
    (user?.name || 'Bainz')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'BC';

  return (
    <div
      className="md:hidden fixed inset-0 z-50 flex no-print"
      role="dialog"
      aria-modal="true"
      aria-label="More departments sidebar"
    >
      <button
        type="button"
        aria-label="Close sidebar"
        onClick={onClose}
        className="fixed inset-0 bg-[#0B1A2E]/55 backdrop-blur-[2px]"
      />

      <aside className="relative z-10 w-[280px] max-w-[85vw] h-full bg-[#0B1A2E] text-white border-r border-white/10 shadow-2xl flex flex-col">
        <div className="h-14 px-4 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
          <NavLink to="/" className="flex items-center gap-2.5 min-w-0">
            <BrandMark logoUrl={branding.logoUrl} companyName={branding.companyName} size="sm" />
            <span className="font-display font-bold text-sm text-white truncate">
              {branding.companyName}
            </span>
          </NavLink>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <nav
          aria-label="Additional workspaces"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-1.5"
        >
          {mobileOverflowNav.map((item) => (
            <SidebarNavLink key={item.to} item={item} />
          ))}

          <NavLink
            to="/track"
            className={({ isActive }) =>
              `min-h-[42px] flex items-center gap-2.5 pl-1.5 pr-3.5 rounded-full transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#FF6B00] text-[#0B1A2E] font-bold'
                  : 'text-slate-200 hover:bg-white/[0.08] hover:text-white font-medium'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    isActive ? 'bg-[#0B1A2E] text-[#FF6B00]' : 'bg-white/[0.09] text-slate-200'
                  }`}
                >
                  <Compass size={14} />
                </span>
                <span className="text-[13px] truncate">Track Shipment</span>
              </>
            )}
          </NavLink>
        </nav>

        <div className="p-3 border-t border-white/10 shrink-0">
          <NavLink
            to="/settings"
            className="flex items-center gap-2.5 p-2 rounded-2xl hover:bg-white/[0.08] transition-colors"
          >
            <span className="w-9 h-9 rounded-full bg-white/12 text-[#FF6B00] font-display font-bold text-xs flex items-center justify-center shrink-0">
              {userInitials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{user?.name || 'Operations Team'}</p>
              <p className="text-[11px] text-slate-400 truncate">
                {user ? ROLE_LABELS[user.role] || user.role : 'Staff'}
              </p>
            </div>
          </NavLink>
        </div>
      </aside>
    </div>
  );
}
