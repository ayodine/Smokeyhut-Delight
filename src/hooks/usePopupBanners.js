import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { publicSupabase } from '../lib/supabase';

const POPUP_BANNERS_QUERY_KEY = ['storefront', 'popup-banners'];

let popupSyncInitialized = false;
let popupSyncChannel = null;

/**
 * Initializes a single shared Supabase Realtime listener for `popup_banners`
 * so multiple simultaneous storefront slots (PopupBannerOverlay, HeadingAdBanner,
 * InlineProductAdCard) never register duplicate `.on('postgres_changes', ...)` callbacks
 * onto an already-subscribed channel.
 */
export function ensurePopupBannersRealtimeSync(qc) {
  if (popupSyncInitialized || typeof window === 'undefined') return popupSyncChannel;
  popupSyncInitialized = true;
  try {
    popupSyncChannel = publicSupabase
      .channel('storefront_popup_banners_live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'popup_banners' }, () => {
        qc.invalidateQueries({ queryKey: POPUP_BANNERS_QUERY_KEY });
      })
      .subscribe();
  } catch {
    popupSyncInitialized = false;
  }
  return popupSyncChannel;
}

export function resetPopupBannersSyncForTests() {
  popupSyncInitialized = false;
  popupSyncChannel = null;
}

export async function trackPopupBannerEvent(bannerId, eventType) {
  if (!bannerId || !eventType || typeof window === 'undefined') return;
  try {
    await publicSupabase.rpc('record_popup_banner_event', {
      p_banner_id: bannerId,
      p_event_type: eventType,
    });
  } catch {
    // Non-fatal analytics tracking failure
  }
}

export function usePopupBanners() {
  const qc = useQueryClient();
  const isBrowser = typeof window !== 'undefined';

  useEffect(() => {
    if (!isBrowser) return;
    ensurePopupBannersRealtimeSync(qc);
  }, [isBrowser, qc]);

  const { data: banners = [] } = useQuery({
    queryKey: POPUP_BANNERS_QUERY_KEY,
    enabled: isBrowser,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const { data, error } = await publicSupabase
        .from('popup_banners')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });

      if (error || !Array.isArray(data)) return [];
      return data;
    },
  });

  return banners;
}
