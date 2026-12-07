import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { initPwaFreshness, purgeClientCaches } from './lib/pwaFreshness';

// Capture native PWA install prompt as early as possible before React mounts
if (typeof window !== 'undefined') {
  window.__smokeyDeferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    window.__smokeyDeferredInstallPrompt = event;
  });
}

// Auto-recover from Vite dynamic import chunk mismatches after new production deployments
window.addEventListener('vite:preloadError', (event) => {
  console.warn('[Vite] Chunk preload error detected after new deployment. Auto-reloading for clean assets...');
  event.preventDefault();
  const PRELOAD_RECOVER_KEY = 'smh_preload_recover_ts';
  const now = Date.now();
  try {
    const prev = Number(window.sessionStorage.getItem(PRELOAD_RECOVER_KEY) || 0);
    if (prev && now - prev < 30000) return;
    window.sessionStorage.setItem(PRELOAD_RECOVER_KEY, String(now));
  } catch {
    // Proceed even if sessionStorage is unavailable
  }
  purgeClientCaches().finally(() => {
    try {
      const u = new URL(window.location.href);
      u.searchParams.set('_smh_r', String(now));
      window.location.replace(u.toString());
    } catch {
      window.location.reload();
    }
  });
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if (typeof window !== 'undefined') {
  window.__SMOKEY_APP_MOUNTED__ = true;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('_smh_r')) {
      url.searchParams.delete('_smh_r');
      const cleaned = url.pathname + (url.search || '') + (url.hash || '');
      window.history.replaceState(null, '', cleaned);
    }
  } catch {
    // Ignore history API issues
  }
}

initPwaFreshness();
