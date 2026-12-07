-- Pop-up & Multi-Slot Banner Ads Manager + Per-User Home Overview Preferences

CREATE TABLE IF NOT EXISTS public.popup_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT '',
  image_url text NOT NULL,
  mobile_image_url text,
  cta_label text NOT NULL DEFAULT 'View Offer',
  link_to text NOT NULL DEFAULT '/menu',
  placement text NOT NULL DEFAULT 'popup_overlay'
    CHECK (placement IN ('popup_overlay', 'heading_banner', 'inline_product')),
  target_devices text NOT NULL DEFAULT 'all'
    CHECK (target_devices IN ('all', 'mobile_pwa', 'desktop')),
  target_pages text[] NOT NULL DEFAULT ARRAY['all']::text[],
  inline_after_row integer NOT NULL DEFAULT 2 CHECK (inline_after_row >= 1),
  sort_order integer NOT NULL DEFAULT 0,
  display_delay_seconds integer NOT NULL DEFAULT 2 CHECK (display_delay_seconds >= 0),
  frequency_cap text NOT NULL DEFAULT 'once_per_session'
    CHECK (frequency_cap IN ('once_per_session', 'once_per_day', 'every_visit', 'once_ever')),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  impressions_count integer NOT NULL DEFAULT 0,
  clicks_count integer NOT NULL DEFAULT 0,
  dismissals_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_popup_banners_active_placement_order
  ON public.popup_banners (placement, is_active, sort_order, created_at DESC);

ALTER TABLE public.popup_banners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read popup banners" ON public.popup_banners;
CREATE POLICY "Public read popup banners"
  ON public.popup_banners FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Ops manage popup banners" ON public.popup_banners;
CREATE POLICY "Ops manage popup banners"
  ON public.popup_banners FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  BEGIN
    ALTER TABLE public.popup_banners REPLICA IDENTITY FULL;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.popup_banners;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;

CREATE OR REPLACE FUNCTION public.record_popup_banner_event(
  p_banner_id uuid,
  p_event_type text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_event_type = 'impression' THEN
    UPDATE public.popup_banners SET impressions_count = impressions_count + 1 WHERE id = p_banner_id;
  ELSIF p_event_type = 'click' THEN
    UPDATE public.popup_banners SET clicks_count = clicks_count + 1 WHERE id = p_banner_id;
  ELSIF p_event_type = 'dismiss' THEN
    UPDATE public.popup_banners SET dismissals_count = dismissals_count + 1 WHERE id = p_banner_id;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_popup_banner_event(uuid, text) TO anon, authenticated, service_role;

-- Per-User Home Overview Section Ordering Preferences
CREATE TABLE IF NOT EXISTS public.dashboard_user_preferences (
  user_email text PRIMARY KEY,
  overview_section_order text[] NOT NULL DEFAULT ARRAY['operation_overview', 'order_tracking_diagram', 'analytics']::text[],
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.dashboard_user_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Ops manage dashboard user preferences" ON public.dashboard_user_preferences;
CREATE POLICY "Ops manage dashboard user preferences"
  ON public.dashboard_user_preferences FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);
