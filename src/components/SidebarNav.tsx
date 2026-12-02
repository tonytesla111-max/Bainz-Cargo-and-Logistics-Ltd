import {
  BarChart3,
  Building2,
  Compass,
  FileCheck2,
  Handshake,
  LayoutDashboard,
  Package,
  Plus,
  Receipt,
  User,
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
  { to: '/shipments', label: 'Cargo & Shipments', shortLabel: 'Cargo', icon: Package, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT'] },
  { to: '/procurement', label: 'Transporters & RFQs', shortLabel: 'Partners', icon: Handshake, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'] },
  { to: '/customs', label: 'Customs & Docs', shortLabel: 'Customs', icon: FileCheck2, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT'] },
  { to: '/finance', label: 'Finance & Ledgers', shortLabel: 'Finance', icon: Receipt, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'FINANCE', 'OPERATIONS'] },
  { to: '/customers', label: 'Customers & Quotes', shortLabel: 'Clients', icon: Building2, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'] },
  { to: '/reports', label: 'Reports & Audit', shortLabel: 'Reports', icon: BarChart3, roles: ['SUPER_ADMIN', 'MANAGEMENT', 'FINANCE'] },
];

export function getMobileDockItems(visibleNav: DockNavItem[]): DockNavItem[] {
  const preferred = ['/', '/shipments', '/finance', '/customs', '/customers'];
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
        label: 'Book Cargo',
        onTrigger: () => navigate('/shipments?new=1'),
      };
    }
    if (hasRole('FINANCE')) {
      return {
        label: 'Issue Invoice',
        onTrigger: () => navigate('/finance?new=ar_invoice'),
      };
    }
    if (hasRole('CLEARING_AGENT')) {
      return {
        label: 'Customs Case',
        onTrigger: () => navigate('/customs?new=case'),
      };
    }
    return {
      label: 'Track Cargo',
      onTrigger: () => navigate('/track'),
    };
  }, [registeredTabAction, hasRole, navigate]);
}

function SidebarNavLink({ item }: { item: DockNavItem }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) =>
        `min-h-[42px] flex items-center gap-3 px-3.5 rounded-2xl transition-colors ${
          isActive
            ? 'bg-[#FF6B00] text-[#0B1A2E] font-bold shadow-sm'
            : 'text-slate-200 hover:bg-white/[0.08] hover:text-white font-medium'
        }`
      }
    >
      <Icon size={17} className="shrink-0" />
      <span className="text-[13px] truncate">{item.label}</span>
    </NavLink>
  );
}

/**
 * Persistent Tablet & Desktop Sidebar (768px+).
 * Replaces the bottom bar on tablet and desktop with full workspace navigation,
 * context-aware quick create CTA, Public Tracker, and Profile & Settings.
 */
export function DesktopSidebar() {
  const { user, branding, hasRole } = useAuth();
  const location = useLocation();
  const primaryPlusAction = usePrimaryCreateAction();

  const visibleNav = useMemo(
    () => WORKSPACE_NAV_ITEMS.filter((item) => hasRole(...item.roles)),
    [hasRole]
  );

  const isProfileActive =
    location.pathname.startsWith('/profile') || location.pathname.startsWith('/settings');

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
      className="hidden md:flex md:flex-col md:w-60 lg:w-[264px] shrink-0 sticky top-0 h-screen bg-[#0B1A2E] text-white border-r border-white/10 no-print"
    >
      {/* Brand Header */}
      <div className="h-14 px-4 flex items-center gap-2.5 border-b border-white/10 shrink-0">
        <NavLink to="/" className="flex items-center gap-2.5 min-w-0">
          <BrandMark logoUrl={branding.logoUrl} companyName={branding.companyName} size="sm" />
          <span className="font-display font-bold text-sm text-white truncate">
            {branding.companyName}
          </span>
        </NavLink>
      </div>

      {/* Primary Quick Create Action */}
      <div className="p-3.5 pb-2 shrink-0">
        <button
          type="button"
          onClick={primaryPlusAction.onTrigger}
          className="w-full min-h-[42px] px-4 rounded-2xl bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
        >
          <Plus size={16} className="shrink-0" />
          <span className="truncate">{primaryPlusAction.label}</span>
        </button>
      </div>

      {/* All Workspaces & Features */}
      <nav
        aria-label="Workspaces"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-2 space-y-4"
      >
        <div className="space-y-1">
          <p className="px-2 pb-1 text-[11px] font-medium text-slate-400">Workspaces</p>
          {visibleNav.map((item) => (
            <SidebarNavLink key={item.to} item={item} />
          ))}

          <NavLink
            to="/track"
            className={({ isActive }) =>
              `min-h-[42px] flex items-center gap-3 px-3.5 rounded-2xl transition-colors ${
                isActive
                  ? 'bg-[#FF6B00] text-[#0B1A2E] font-bold shadow-sm'
                  : 'text-slate-200 hover:bg-white/[0.08] hover:text-white font-medium'
              }`
            }
          >
            <Compass size={17} className="shrink-0" />
            <span className="text-[13px] truncate">Public Tracker</span>
          </NavLink>
        </div>

        <div className="pt-3 border-t border-white/10 space-y-1">
          <p className="px-2 pb-1 text-[11px] font-medium text-slate-400">Account</p>
          <NavLink
            to="/profile"
            className={() =>
              `min-h-[42px] flex items-center gap-3 px-3.5 rounded-2xl transition-colors ${
                isProfileActive
                  ? 'bg-[#FF6B00] text-[#0B1A2E] font-bold shadow-sm'
                  : 'text-slate-200 hover:bg-white/[0.08] hover:text-white font-medium'
              }`
            }
          >
            <User size={17} className="shrink-0" />
            <span className="text-[13px] truncate">Profile &amp; Settings</span>
          </NavLink>
        </div>
      </nav>

      {/* Footer User */}
      <div className="p-3 border-t border-white/10 shrink-0">
        <NavLink
          to="/profile"
          className="flex items-center gap-2.5 p-2 rounded-2xl hover:bg-white/[0.08] transition-colors"
        >
          <span className="w-9 h-9 rounded-full bg-white/12 text-[#FF6B00] font-display font-bold text-xs flex items-center justify-center shrink-0">
            {userInitials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{user?.name || 'Operations User'}</p>
            <p className="text-[11px] text-slate-400 truncate">
              {user ? ROLE_LABELS[user.role] : 'Staff'}
            </p>
          </div>
        </NavLink>
      </div>
    </aside>
  );
}

/**
 * Mobile Slide-Out Hamburger Drawer (< 768px) for overflow workspaces not in the bottom dock.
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

  // Overflow tabs that don't fit in the mobile 5-slot bottom bar
  const mobileOverflowNav = useMemo(() => {
    const dockPaths = new Set(getMobileDockItems(visibleNav).map((i) => i.to));
    return visibleNav.filter((item) => !dockPaths.has(item.to));
  }, [visibleNav]);

  const isProfileActive =
    location.pathname.startsWith('/profile') || location.pathname.startsWith('/settings');

  // Auto-close drawer on route navigation
  useEffect(() => {
    onClose();
  }, [location.pathname, onClose]);

  // Close drawer on Escape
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
        {/* Brand Header */}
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

        {/* Overflow Tabs That Don't Fit in the Mobile Bottom Bar */}
        <nav
          aria-label="Additional workspaces"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-4"
        >
          <div className="space-y-1">
            <p className="px-2 pb-1 text-[11px] font-medium text-slate-400">More Workspaces</p>
            <div className="space-y-1">
              {mobileOverflowNav.map((item) => (
                <SidebarNavLink key={item.to} item={item} />
              ))}
            </div>

            <NavLink
              to="/track"
              className={({ isActive }) =>
                `min-h-[44px] flex items-center gap-3 px-3.5 rounded-2xl transition-colors ${
                  isActive
                    ? 'bg-[#FF6B00] text-[#0B1A2E] font-bold'
                    : 'text-slate-200 hover:bg-white/[0.08] hover:text-white font-medium'
                }`
              }
            >
              <Compass size={17} className="shrink-0" />
              <span className="text-[13px] truncate">Public Tracker</span>
            </NavLink>
          </div>

          <div className="pt-3 border-t border-white/10 space-y-1">
            <NavLink
              to="/profile"
              className={() =>
                `min-h-[44px] flex items-center gap-3 px-3.5 rounded-2xl transition-colors ${
                  isProfileActive
                    ? 'bg-[#FF6B00] text-[#0B1A2E] font-bold'
                    : 'text-slate-200 hover:bg-white/[0.08] hover:text-white font-medium'
                }`
              }
            >
              <User size={17} className="shrink-0" />
              <span className="text-[13px] truncate">Profile &amp; Settings</span>
            </NavLink>
          </div>
        </nav>

        {/* Footer User */}
        <div className="p-3 border-t border-white/10 shrink-0">
          <NavLink
            to="/profile"
            className="flex items-center gap-2.5 p-2 rounded-2xl hover:bg-white/[0.08] transition-colors"
          >
            <span className="w-9 h-9 rounded-full bg-white/12 text-[#FF6B00] font-display font-bold text-xs flex items-center justify-center shrink-0">
              {userInitials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{user?.name || 'Operations User'}</p>
              <p className="text-[11px] text-slate-400 truncate">
                {user ? ROLE_LABELS[user.role] : 'Staff'}
              </p>
            </div>
          </NavLink>
        </div>
      </aside>
    </div>
  );
}
