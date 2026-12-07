import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  detectPwaPlatform,
  readPwaInstallState,
  shouldShowFirstTimeInstallPrompt,
  writePwaInstallDismissed,
  writePwaInstalled,
} from '../lib/pwaInstall';
import { hasCompletedOnboarding } from '../lib/onboardingProfile';

const PwaInstallContext = createContext(null);

export function PwaInstallProvider({ children }) {
  const location = useLocation();
  const [deferredPrompt, setDeferredPrompt] = useState(
    () => (typeof window !== 'undefined' ? window.__smokeyDeferredInstallPrompt || null : null)
  );
  const [platform, setPlatform] = useState(() => detectPwaPlatform());
  const [storedState, setStoredState] = useState(() => readPwaInstallState());
  const [, setOnboardingRevision] = useState(0);
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    const syncOnboarding = () => {
      setOnboardingRevision((n) => n + 1);
    };

    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      window.__smokeyDeferredInstallPrompt = event;
      setDeferredPrompt(event);
    };

    const handleAppInstalled = () => {
      writePwaInstalled();
      setStoredState((prev) => ({ ...prev, installed: true }));
      window.__smokeyDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      setManualOpen(false);
    };

    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      setPlatform(detectPwaPlatform());
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('smokeyhut:onboarding-completed', syncOnboarding);
    window.addEventListener('storage', syncOnboarding);
    window.addEventListener('resize', handleDisplayModeChange);
    mediaQuery?.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('smokeyhut:onboarding-completed', syncOnboarding);
      window.removeEventListener('storage', syncOnboarding);
      window.removeEventListener('resize', handleDisplayModeChange);
      mediaQuery?.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const triggerNativeInstall = useCallback(async () => {
    const promptEvent =
      deferredPrompt || (typeof window !== 'undefined' ? window.__smokeyDeferredInstallPrompt : null);
    if (!promptEvent) return { outcome: 'unavailable' };
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        writePwaInstalled();
        setStoredState((prev) => ({ ...prev, installed: true }));
        setManualOpen(false);
      } else {
        const now = Date.now();
        writePwaInstallDismissed(now);
        setStoredState((prev) => ({ ...prev, dismissedAt: now }));
      }
      if (typeof window !== 'undefined') {
        window.__smokeyDeferredInstallPrompt = null;
      }
      setDeferredPrompt(null);
      return choice || { outcome: 'dismissed' };
    } catch {
      return { outcome: 'error' };
    }
  }, [deferredPrompt]);

  const dismissInstallPrompt = useCallback(() => {
    const now = Date.now();
    writePwaInstallDismissed(now);
    setStoredState((prev) => ({ ...prev, dismissedAt: now }));
    setManualOpen(false);
  }, []);

  const openInstallSheet = useCallback(() => {
    setManualOpen(true);
  }, []);

  const closeInstallSheet = useCallback(() => {
    setManualOpen(false);
  }, []);

  const onboardingCompleted = Boolean(location.pathname) && hasCompletedOnboarding();
  const canPromptNative = Boolean(deferredPrompt);

  const shouldShowFirstTimeSheet = shouldShowFirstTimeInstallPrompt({
    isMobile: platform.isMobile,
    isNarrowViewport: platform.isNarrowViewport,
    isStandalone: platform.isStandalone,
    onboardingCompleted,
    hasNativePrompt: canPromptNative,
    dismissedAt: storedState.dismissedAt,
    installed: storedState.installed,
  });

  const value = useMemo(() => ({
    ...platform,
    isInstalled: platform.isStandalone || storedState.installed,
    canPromptNative,
    canInstallOrGuide: !platform.isStandalone && !storedState.installed,
    shouldShowInstallSheet: manualOpen || shouldShowFirstTimeSheet,
    isManualInstallOpen: manualOpen,
    triggerNativeInstall,
    dismissInstallPrompt,
    openInstallSheet,
    closeInstallSheet,
  }), [
    platform,
    storedState.installed,
    canPromptNative,
    manualOpen,
    shouldShowFirstTimeSheet,
    triggerNativeInstall,
    dismissInstallPrompt,
    openInstallSheet,
    closeInstallSheet,
  ]);

  return (
    <PwaInstallContext.Provider value={value}>
      {children}
    </PwaInstallContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePwaInstall() {
  const ctx = useContext(PwaInstallContext);
  if (!ctx) {
    return {
      isIos: false,
      isAndroid: false,
      isMobile: false,
      isSafari: false,
      isStandalone: false,
      isInstalled: false,
      canPromptNative: false,
      canInstallOrGuide: false,
      shouldShowInstallSheet: false,
      isManualInstallOpen: false,
      triggerNativeInstall: async () => ({ outcome: 'unavailable' }),
      dismissInstallPrompt: () => {},
      openInstallSheet: () => {},
      closeInstallSheet: () => {},
    };
  }
  return ctx;
}
