import { Plus, User } from 'lucide-react';
import { useMemo } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  getMobileDockItems,
  usePrimaryCreateAction,
  WORKSPACE_NAV_ITEMS,
} from './SidebarNav';

export function BottomCommandDock() {
  const { hasRole } = useAuth();
  const location = useLocation();
  const primaryPlusAction = usePrimaryCreateAction();

  const visibleNav = useMemo(
    () => WORKSPACE_NAV_ITEMS.filter((item) => hasRole(...item.roles)),
    [hasRole]
  );

  // Mobile (< 768px): 3 primary slots + center + + Profile = 5 permanent slots
  const mobilePrimarySlots = useMemo(() => getMobileDockItems(visibleNav), [visibleNav]);

  const isProfileActive =
    location.pathname.startsWith('/profile') || location.pathname.startsWith('/settings');

  return (
    <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xl text-[#0B1A2E] border-t border-black/[0.06] pb-[env(safe-area-inset-bottom)] no-print">
      {/* Mobile Circular Command Dock (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="w-full max-w-lg mx-auto h-[68px] px-2 grid grid-cols-5 items-center"
      >
        {mobilePrimarySlots.slice(0, 2).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              aria-label={item.label}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px]"
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                      isActive
                        ? 'bg-[#FF6B00] text-[#0B1A2E] shadow-sm'
                        : 'bg-[#E6ECF4] text-[#0B1A2E] hover:bg-[#DCE4F0]'
                    }`}
                  >
                    <Icon size={17} />
                  </span>
                  <span className={`text-[10px] font-semibold leading-none ${isActive ? 'text-[#0B1A2E]' : 'text-slate-500'}`}>
                    {item.shortLabel}
                  </span>
                </>
              )}
            </NavLink>
          );
        })}

        {/* Center Midnight Navy + Action */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={primaryPlusAction.onTrigger}
            aria-label={primaryPlusAction.label}
            title={primaryPlusAction.label}
            className="w-12 h-12 rounded-full bg-[#0B1A2E] hover:bg-[#142A47] text-[#FF6B00] shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
          >
            <Plus size={21} />
          </button>
        </div>

        {mobilePrimarySlots[2] ? (
          (() => {
            const third = mobilePrimarySlots[2];
            const ThirdIcon = third.icon;
            return (
              <NavLink
                to={third.to}
                end={third.to === '/'}
                aria-label={third.label}
                className="flex flex-col items-center justify-center gap-0.5 min-h-[44px]"
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                        isActive
                          ? 'bg-[#FF6B00] text-[#0B1A2E] shadow-sm'
                          : 'bg-[#E6ECF4] text-[#0B1A2E] hover:bg-[#DCE4F0]'
                      }`}
                    >
                      <ThirdIcon size={17} />
                    </span>
                    <span className={`text-[10px] font-semibold leading-none ${isActive ? 'text-[#0B1A2E]' : 'text-slate-500'}`}>
                      {third.shortLabel}
                    </span>
                  </>
                )}
              </NavLink>
            );
          })()
        ) : (
          <div />
        )}

        {/* Direct Settings Tab */}
        <NavLink
          to="/settings"
          aria-label="Settings"
          className="flex flex-col items-center justify-center gap-0.5 min-h-[44px]"
        >
          <span
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              isProfileActive
                ? 'bg-[#FF6B00] text-[#0B1A2E] shadow-sm'
                : 'bg-[#E6ECF4] text-[#0B1A2E] hover:bg-[#DCE4F0]'
            }`}
          >
            <User size={17} />
          </span>
          <span
            className={`text-[10px] font-semibold leading-none ${
              isProfileActive ? 'text-[#0B1A2E]' : 'text-slate-500'
            }`}
          >
            Settings
          </span>
        </NavLink>
      </nav>
    </div>
  );
}
