import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { onRequestGet, onRequestHead } from '../../functions/assets/[[path]]';
import { SettingsProvider, useSettings } from '../context/SettingsContext';
import { publicSupabase } from '../lib/supabase';
import {
  ensurePopupBannersRealtimeSync,
  resetPopupBannersSyncForTests,
} from '../hooks/usePopupBanners';

describe('White-page glitch prevention & recovery', () => {
  const originalLocalStorage = globalThis.localStorage;
  const originalWindow = globalThis.window;

  beforeEach(() => {
    vi.restoreAllMocks();
    resetPopupBannersSyncForTests();
  });

  afterEach(() => {
    if (originalLocalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalLocalStorage;
    }
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it('Edge Guard returns 404 when a missing /assets/* chunk falls through to text/html', async () => {
    const htmlFallback = new Response('<!DOCTYPE html><html></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });

    const getRes = await onRequestGet({ next: async () => htmlFallback.clone() });
    expect(getRes.status).toBe(404);
    expect(getRes.headers.get('content-type')).toContain('text/plain');
    expect(getRes.headers.get('cache-control')).toContain('no-store');
    expect(getRes.headers.get('x-smokey-asset-guard')).toBe('stale-chunk-404');

    const headRes = await onRequestHead({ next: async () => htmlFallback.clone() });
    expect(headRes.status).toBe(404);
    expect(headRes.headers.get('x-smokey-asset-guard')).toBe('stale-chunk-404');
    expect(await headRes.text()).toBe('');
  });

  it('Edge Guard passes valid /assets/* JavaScript responses through unchanged', async () => {
    const validJs = new Response('export default 1;', {
      status: 200,
      headers: {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'public, max-age=31536000, immutable',
      },
    });

    const res = await onRequestGet({ next: async () => validJs });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/javascript');
    expect(await res.text()).toBe('export default 1;');
  });

  it('SettingsProvider survives corrupt JSON or null in localStorage', () => {
    globalThis.localStorage = {
      getItem: vi.fn((key) => (key === 'smokey_settings' ? 'null' : null)),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    };

    function Probe() {
      const { settings } = useSettings();
      return <span>{settings.storeName}</span>;
    }

    const nullHtml = renderToString(
      <SettingsProvider>
        <Probe />
      </SettingsProvider>
    );
    expect(nullHtml).toContain('Smokeyhut Delight');

    globalThis.localStorage.getItem = vi.fn(() => '{bad json');
    const brokenHtml = renderToString(
      <SettingsProvider>
        <Probe />
      </SettingsProvider>
    );
    expect(brokenHtml).toContain('Smokeyhut Delight');
  });

  it('ensurePopupBannersRealtimeSync creates only one shared Realtime channel and never adds postgres_changes after subscribe()', () => {
    globalThis.window = globalThis.window || {};
    let subscribed = false;
    const channelObj = {
      on: vi.fn(() => {
        if (subscribed) {
          throw new Error(
            'cannot add `postgres_changes` callbacks for realtime:storefront_popup_banners_live after `subscribe()`.'
          );
        }
        return channelObj;
      }),
      subscribe: vi.fn(() => {
        subscribed = true;
        return channelObj;
      }),
    };
    const channelSpy = vi
      .spyOn(publicSupabase, 'channel')
      .mockReturnValue(channelObj);

    const mockQc = { invalidateQueries: vi.fn() };

    expect(() => ensurePopupBannersRealtimeSync(mockQc)).not.toThrow();
    expect(() => ensurePopupBannersRealtimeSync(mockQc)).not.toThrow();
    expect(() => ensurePopupBannersRealtimeSync(mockQc)).not.toThrow();

    expect(channelSpy).toHaveBeenCalledTimes(1);
    expect(channelObj.on).toHaveBeenCalledTimes(1);
    expect(channelObj.subscribe).toHaveBeenCalledTimes(1);
  });
});
