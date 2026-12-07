/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext } from 'react';

const DesktopShellContext = createContext({
  openCart: () => {},
  closeCart: () => {},
  openDeliveryArea: () => {},
  openInstallModal: () => {},
  selectedZone: null,
  setSelectedZone: () => {},
});

export function DesktopShellProvider({ value, children }) {
  return (
    <DesktopShellContext.Provider value={value}>
      {children}
    </DesktopShellContext.Provider>
  );
}

export function useDesktopShell() {
  return useContext(DesktopShellContext);
}
