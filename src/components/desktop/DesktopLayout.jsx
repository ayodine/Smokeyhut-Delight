import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import DesktopNavbar from './DesktopNavbar';
import DesktopFooter from './DesktopFooter';
import SmokeyStickerFooter from './SmokeyStickerFooter';
import CartSidebar from '../CartSidebar';
import DeliveryAreaSheet, { readSavedDeliveryZone } from '../DeliveryAreaSheet';
import DesktopAppInstallModal from './DesktopAppInstallModal';
import { DesktopShellProvider } from './DesktopShellContext';

function DesktopOfflineBanner() {
  const [offline, setOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));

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
    <div className="offline-banner fixed top-0 inset-x-0 z-[350]" role="status">
      <WifiOff size={15} />
      <span>You are currently offline. Cached menu items remain browsable; live checkout requires a connection.</span>
    </div>
  );
}

export default function DesktopLayout({ children }) {
  const location = useLocation();
  const isDesktopHome = location.pathname === '/' || location.pathname === '';
  const [cartOpen, setCartOpen] = useState(false);
  const [deliverySheetOpen, setDeliverySheetOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [selectedZone, setSelectedZone] = useState(() => readSavedDeliveryZone());

  const openCart = useCallback(() => setCartOpen(true), []);
  const closeCart = useCallback(() => setCartOpen(false), []);
  const openDeliveryArea = useCallback(() => setDeliverySheetOpen(true), []);
  const openInstallModal = useCallback(() => setInstallModalOpen(true), []);

  const contextValue = useMemo(
    () => ({
      openCart,
      closeCart,
      openDeliveryArea,
      openInstallModal,
      selectedZone,
      setSelectedZone,
    }),
    [openCart, closeCart, openDeliveryArea, openInstallModal, selectedZone]
  );

  return (
    <DesktopShellProvider value={contextValue}>
      <div className="desktop-shell">
        <DesktopOfflineBanner />
        <DesktopNavbar />
        <main>{children}</main>
        {isDesktopHome ? <SmokeyStickerFooter /> : <DesktopFooter />}

        <CartSidebar isOpen={cartOpen} onClose={closeCart} />

        <DeliveryAreaSheet
          isOpen={deliverySheetOpen}
          onClose={() => setDeliverySheetOpen(false)}
          selectedZone={selectedZone}
          onSelectZone={(zone) => {
            setSelectedZone(zone);
            setDeliverySheetOpen(false);
          }}
        />

        <DesktopAppInstallModal
          isOpen={installModalOpen}
          onClose={() => setInstallModalOpen(false)}
        />
      </div>
    </DesktopShellProvider>
  );
}
