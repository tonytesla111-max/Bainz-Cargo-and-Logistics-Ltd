import { Bell, CheckCheck, Menu, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, getRealtimeSocket } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { BottomCommandDock } from './BottomCommandDock';
import { BrandMark } from './BrandMark';
import {
  DesktopSidebar,
  getMobileDockItems,
  SidebarNav,
  WORKSPACE_NAV_ITEMS,
} from './SidebarNav';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

interface NotificationRow {
  id: string;
  eventType: string;
  title: string;
  message: string;
  isRead: number;
  createdAt: string;
}

export function Layout({ children }: { children: ReactNode }) {
  const { branding, hasRole } = useAuth();
  const location = useLocation();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  const isMobileSidebarRoute = useMemo(() => {
    const visible = WORKSPACE_NAV_ITEMS.filter((item) => hasRole(...item.roles));
    const matchesPath = (to: string) =>
      location.pathname === to || location.pathname.startsWith(`${to}/`);

    const mobileDockPaths = new Set(getMobileDockItems(visible).map((i) => i.to));
    const mobileOverflow = visible.some((item) => !mobileDockPaths.has(item.to) && matchesPath(item.to));
    const onTracker = location.pathname.startsWith('/track');

    return mobileOverflow || onTracker;
  }, [hasRole, location.pathname]);

  const activeSectionTitle = useMemo(() => {
    if (location.pathname.startsWith('/profile') || location.pathname.startsWith('/settings')) {
      return 'Settings';
    }
    if (location.pathname.startsWith('/track')) {
      return 'Track Shipment';
    }
    if (location.pathname.startsWith('/shipments/')) {
      return 'Shipment Details';
    }
    if (location.pathname.startsWith('/reports')) {
      return 'Operational Reports';
    }
    if (location.pathname.startsWith('/quotations')) {
      return 'Quotations & Invoices';
    }
    const matched = WORKSPACE_NAV_ITEMS.find((item) =>
      item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
    );
    return matched?.label || 'Cargo Operations';
  }, [location.pathname]);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.get<{ data: NotificationRow[]; unreadCount: number }>('/notifications');
      setNotifications(res.data || []);
      setUnreadCount(res.unreadCount || 0);
    } catch {
      // ignore silently
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const socket = getRealtimeSocket();
    if (!socket) return;
    const onNotif = () => {
      void loadNotifications();
    };
    socket.on('notification', onNotif);
    return () => {
      socket.off('notification', onNotif);
    };
  }, [loadNotifications]);

  const markRead = async (id: string) => {
    await api.patch(`/notifications/${id}/read`);
    void loadNotifications();
  };

  const markAllRead = async () => {
    await api.post('/notifications/read-all');
    void loadNotifications();
  };

  return (
    <div className="min-h-screen flex bg-[#F3F6FA] text-[#0B1A2E] overflow-x-clip">
      <DesktopSidebar />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-12 bg-[#F3F6FA]/95 backdrop-blur-md border-b border-black/[0.06] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 no-print">
          {/* Mobile (<768px): Hamburger + Brand */}
          <div className="flex items-center gap-2.5 min-w-0 md:hidden">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation sidebar"
              title="More departments"
              className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isMobileSidebarRoute
                  ? 'bg-[#0B1A2E] border-[#0B1A2E] text-[#FF6B00]'
                  : 'bg-white border-black/10 text-[#0B1A2E] hover:bg-[#E6ECF4]'
              }`}
            >
              <Menu size={17} />
            </button>

            <Link to="/" className="flex items-center gap-2 min-w-0">
              <BrandMark logoUrl={branding.logoUrl} companyName={branding.companyName} size="sm" />
              <span className="font-display font-bold text-sm text-[#0B1A2E] truncate">
                <span className="hidden sm:inline">{branding.companyName}</span>
                <span className="sm:hidden">Bainz Cargo</span>
              </span>
            </Link>
          </div>

          {/* Tablet & Desktop (768px+): Current Workspace Title */}
          <div className="hidden md:flex items-center gap-2.5 min-w-0">
            <span className="font-display font-semibold text-sm text-[#0B1A2E] truncate">
              {activeSectionTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <WorkspaceSwitcher variant="light" />

            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative w-9 h-9 rounded-full bg-white border border-black/10 text-[#0B1A2E] hover:bg-[#E6ECF4] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              aria-label="Notifications"
            >
              <Bell size={16} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF6B00] border border-[#0B1A2E]/15 text-[#0B1A2E] text-[10px] font-mono font-bold flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <>
                <button
                  type="button"
                  aria-label="Close notifications"
                  onClick={() => setNotifOpen(false)}
                  className="fixed inset-0 z-40 bg-[#0B1A2E]/40 sm:bg-transparent"
                />
                <div className="fixed inset-x-3 top-14 sm:inset-auto sm:absolute sm:right-0 sm:top-12 sm:w-96 bg-white border border-black/[0.08] rounded-3xl shadow-2xl z-50 overflow-hidden max-h-[calc(100dvh-5.5rem)] flex flex-col">
                  <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-100 shrink-0">
                    <span className="font-display text-sm font-bold text-[#0B1A2E]">Notifications</span>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1A2E] hover:underline"
                        >
                          <CheckCheck size={13} />
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        aria-label="Close notifications"
                        className="text-slate-400 hover:text-[#0B1A2E]"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`px-4 sm:px-5 py-3.5 text-xs ${n.isRead ? 'bg-white text-slate-600' : 'bg-[#FF6B00]/15 text-[#0B1A2E]'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold">{n.title}</p>
                            {!n.isRead && (
                              <button
                                type="button"
                                onClick={() => markRead(n.id)}
                                className="text-[11px] font-semibold text-[#0B1A2E] hover:underline shrink-0"
                              >
                                Read
                              </button>
                            )}
                          </div>
                          <p className="mt-0.5 text-slate-600">{n.message}</p>
                          <p className="mt-1 text-[11px] font-mono text-slate-400">{formatDateTime(n.createdAt)}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        <SidebarNav open={sidebarOpen} onClose={closeSidebar} />

        <main className="flex-1 p-4 sm:p-6 lg:px-8 lg:py-6 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-8 max-w-[1280px] w-full mx-auto space-y-5">
          {children}
        </main>
      </div>

      <BottomCommandDock />
    </div>
  );
}
