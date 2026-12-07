import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { PwaInstallProvider, usePwaInstall } from './PwaInstallContext';
import { markOnboardingSeen, ONBOARDING_SEEN_STORAGE_KEY } from '../lib/onboardingProfile';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
}

function Probe() {
  const { shouldShowInstallSheet, isIos, isMobile } = usePwaInstall();
  return (
    <span data-testid="probe">
      {`${shouldShowInstallSheet ? 'yes' : 'no'}|${isIos ? 'ios' : 'other'}|${isMobile ? 'mobile' : 'desktop'}`}
    </span>
  );
}

describe('PwaInstallContext', () => {
  let storage;
  let dispatchedEvents;

  beforeEach(() => {
    storage = createMemoryStorage();
    dispatchedEvents = [];
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
    });
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: (ev) => {
        dispatchedEvents.push(ev.type);
        return true;
      },
    });
    vi.stubGlobal('CustomEvent', class CustomEvent {
      constructor(type) {
        this.type = type;
      }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps shouldShowInstallSheet false before onboarding and enables it on Home after markOnboardingSeen', () => {
    const beforeHtml = renderToString(
      <MemoryRouter initialEntries={['/onboarding']}>
        <PwaInstallProvider>
          <Routes>
            <Route path="/onboarding" element={<Probe />} />
            <Route path="/" element={<Probe />} />
          </Routes>
        </PwaInstallProvider>
      </MemoryRouter>
    );
    expect(beforeHtml).toContain('no|ios|mobile');

    markOnboardingSeen(storage);
    expect(storage.getItem(ONBOARDING_SEEN_STORAGE_KEY)).toBe('true');
    expect(dispatchedEvents).toContain('smokeyhut:onboarding-completed');

    const afterHtml = renderToString(
      <MemoryRouter initialEntries={['/']}>
        <PwaInstallProvider>
          <Routes>
            <Route path="/onboarding" element={<Probe />} />
            <Route path="/" element={<Probe />} />
          </Routes>
        </PwaInstallProvider>
      </MemoryRouter>
    );
    expect(afterHtml).toContain('yes|ios|mobile');
  });

  it('picks up early window.__smokeyDeferredInstallPrompt even on non-iOS Android', () => {
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
      maxTouchPoints: 5,
    });
    vi.stubGlobal('window', {
      __smokeyDeferredInstallPrompt: { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: 'accepted' }) },
      innerWidth: 390,
      matchMedia: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    });
    markOnboardingSeen(storage);

    const html = renderToString(
      <MemoryRouter initialEntries={['/']}>
        <PwaInstallProvider>
          <Routes>
            <Route path="/" element={<Probe />} />
          </Routes>
        </PwaInstallProvider>
      </MemoryRouter>
    );
    expect(html).toContain('yes|other|mobile');
  });
});
