import { useEffect, useState } from 'react';

export const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';
export const STANDALONE_MEDIA_QUERY = '(display-mode: standalone)';

/**
 * Returns true when running inside an installed standalone PWA shell.
 */
export function checkIsStandalonePwa(win = typeof window !== 'undefined' ? window : undefined) {
  if (!win || typeof win.matchMedia !== 'function') {
    return false;
  }

  const isStandaloneDisplay = Boolean(win.matchMedia(STANDALONE_MEDIA_QUERY)?.matches);
  const isNavigatorStandalone = Boolean(win.navigator?.standalone);
  return isStandaloneDisplay || isNavigatorStandalone;
}

/**
 * Returns true when running inside a desktop-width browser (>= 1024px)
 * and NOT inside an installed standalone PWA shell.
 */
export function checkIsDesktopViewport(win = typeof window !== 'undefined' ? window : undefined) {
  if (!win || typeof win.matchMedia !== 'function') {
    return false;
  }

  const isWide = Boolean(win.matchMedia(DESKTOP_MEDIA_QUERY)?.matches);
  return isWide && !checkIsStandalonePwa(win);
}

export function useIsStandalonePwa() {
  const [isStandalone, setIsStandalone] = useState(() => checkIsStandalonePwa());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }

    const standaloneMq = window.matchMedia(STANDALONE_MEDIA_QUERY);
    const sync = () => setIsStandalone(checkIsStandalonePwa(window));
    sync();

    standaloneMq.addEventListener?.('change', sync);
    return () => standaloneMq.removeEventListener?.('change', sync);
  }, []);

  return isStandalone;
}

export function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() => checkIsDesktopViewport());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }

    const wideMq = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const standaloneMq = window.matchMedia(STANDALONE_MEDIA_QUERY);

    const sync = () => {
      setIsDesktop(checkIsDesktopViewport(window));
    };

    sync();

    wideMq.addEventListener?.('change', sync);
    standaloneMq.addEventListener?.('change', sync);
    window.addEventListener('resize', sync);

    return () => {
      wideMq.removeEventListener?.('change', sync);
      standaloneMq.removeEventListener?.('change', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);

  return isDesktop;
}

export default useIsDesktop;
