import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[72px] left-3 sm:left-4 z-50 flex items-center gap-2 rounded-full bg-[#0B1A2E] border border-[#FF6B00]/40 px-4 py-2 text-xs font-semibold text-white shadow-xl"
    >
      <span className="h-2 w-2 rounded-full bg-[#FF6B00] animate-pulse shrink-0" />
      <WifiOff size={13} className="text-[#FF6B00] shrink-0" />
      <span>Offline Mode — Cached app &amp; assets active</span>
    </div>
  );
}
