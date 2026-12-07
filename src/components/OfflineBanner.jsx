import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

/**
 * Slim non-intrusive offline status strip displayed when device connectivity drops.
 */
export default function OfflineBanner() {
  const [offline, setOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      className="bg-[#1c1917] text-white text-[12px] font-medium px-4 py-2 flex items-center justify-center gap-2 sticky top-0 z-[450]"
      role="status"
    >
      <WifiOff size={14} className="text-[#fca5a5] shrink-0" aria-hidden="true" />
      <span>You&apos;re offline — browsing cached menu</span>
    </div>
  );
}
