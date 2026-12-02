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
    <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B1A2E]/98 backdrop-blur-xl text-white border-t border-white/12 pb-[env(safe-area-inset-bottom)] no-print">
      {/* Mobile Permanent 5-Slot Dock (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="w-full max-w-lg mx-auto h-[60px] px-1 grid grid-cols-5 items-center"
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
                    className={`w-9 h-7 rounded-full flex items-center justify-center transition-colors ${
                      isActive ? 'bg-[#FF6B00] text-[#0B1A2E]' : 'text-slate-300'
                    }`}
                  >
                    <Icon size={16} />
                  </span>
                  <span className={`text-[10px] font-semibold leading-none ${isActive ? 'text-[#FF6B00]' : 'text-slate-400'}`}>
                    {item.shortLabel}
                  </span>
                </>
              )}
            </NavLink>
          );
        })}

        {/* Center Cargo Orange Context-Aware + Action */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={primaryPlusAction.onTrigger}
            aria-label={primaryPlusAction.label}
            title={primaryPlusAction.label}
            className="w-11 h-11 rounded-full bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
          >
            <Plus size={20} />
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
                      className={`w-9 h-7 rounded-full flex items-center justify-center transition-colors ${
                        isActive ? 'bg-[#FF6B00] text-[#0B1A2E]' : 'text-slate-300'
                      }`}
                    >
                      <ThirdIcon size={16} />
                    </span>
                    <span className={`text-[10px] font-semibold leading-none ${isActive ? 'text-[#FF6B00]' : 'text-slate-400'}`}>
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

        {/* Direct Profile Tab */}
        <NavLink
          to="/profile"
          aria-label="Profile and Settings"
          className="flex flex-col items-center justify-center gap-0.5 min-h-[44px]"
        >
          <span
            className={`w-9 h-7 rounded-full flex items-center justify-center transition-colors ${
              isProfileActive ? 'bg-[#FF6B00] text-[#0B1A2E]' : 'text-slate-300'
            }`}
          >
            <User size={16} />
          </span>
          <span
            className={`text-[10px] font-semibold leading-none ${
              isProfileActive ? 'text-[#FF6B00]' : 'text-slate-400'
            }`}
          >
            Profile
          </span>
        </NavLink>
      </nav>
    </div>
  );
}
