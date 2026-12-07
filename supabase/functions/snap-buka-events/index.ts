import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const ALLOWED_EVENTS = new Set([
  'PAGE_VIEW',
  'VIEW_CONTENT',
  'ADD_CART',
  'START_CHECKOUT',
  'ADD_BILLING',
  'PURCHASE',
]);

function sanitizeUserData(
  raw: Record<string, unknown> | undefined,
  req: Request
): Record<string, unknown> {
  const userData: Record<string, unknown> = {};
  if (raw && typeof raw === 'object') {
    for (const [key, val] of Object.entries(raw)) {
      if (val === undefined || val === null || val === '') continue;
      if (Array.isArray(val)) {
        const cleaned = val.filter((v) => v !== undefined && v !== null && v !== '');
        if (cleaned.length > 0) userData[key] = cleaned;
      } else {
        userData[key] = val;
      }
    }
  }

  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const serverIp = cfIp || xff;
  if (serverIp) {
    userData.client_ip_address = serverIp;
  }

  const ua = req.headers.get('user-agent')?.trim();
  if (userData.user_agent && !userData.client_user_agent) {
    userData.client_user_agent = userData.user_agent;
    delete userData.user_agent;
  }
  if (!userData.client_user_agent && ua) {
    userData.client_user_agent = ua;
  }

  return userData;
}

function sanitizeCustomData(
  raw: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  const customData: Record<string, unknown> = {};
  if (raw && typeof raw === 'object') {
    for (const [key, val] of Object.entries(raw)) {
      if (val === undefined || val === null || val === '') continue;
      if (Array.isArray(val) && val.length === 0) continue;
      customData[key] = val;
    }
  }
  return Object.keys(customData).length > 0 ? customData : undefined;
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json(405, { ok: false, error: 'Method not allowed' });
  }

  try {
    const pixelId = Deno.env.get('SNAP_BUKA_PIXEL_ID')?.trim();
    const capiToken = Deno.env.get('SNAP_BUKA_CAPI_TOKEN')?.trim();

    if (!pixelId || !capiToken) {
      return json(500, { ok: false, error: 'Snap CAPI configuration missing' });
    }

    const body = await req.json();
    const eventName = String(body?.event_name || '').trim().toUpperCase();

    if (!ALLOWED_EVENTS.has(eventName)) {
      return json(400, { ok: false, error: `Unsupported event_name: ${eventName}` });
    }

    const eventTime =
      typeof body?.event_time === 'number' && Number.isFinite(body.event_time)
        ? Math.floor(body.event_time)
        : Math.floor(Date.now() / 1000);

    const eventId =
      typeof body?.event_id === 'string' && body.event_id.trim()
        ? body.event_id.trim()
        : typeof body?.custom_data?.event_id === 'string' && body.custom_data.event_id.trim()
        ? body.custom_data.event_id.trim()
        : undefined;

    const eventPayload: Record<string, unknown> = {
      event_name: eventName,
      action_source: 'WEB',
      event_time: eventTime,
      user_data: sanitizeUserData(body?.user_data, req),
    };

    if (eventId) {
      eventPayload.event_id = eventId;
    }

    if (typeof body?.event_source_url === 'string' && body.event_source_url.trim()) {
      eventPayload.event_source_url = body.event_source_url.trim();
    }

    const customData = sanitizeCustomData(body?.custom_data);
    if (customData) {
      eventPayload.custom_data = customData;
    }

    const isValidate = Boolean(body?.validate);
    const snapUrl = `https://tr.snapchat.com/v3/${encodeURIComponent(pixelId)}/events${
      isValidate ? '/validate' : ''
    }?access_token=${encodeURIComponent(capiToken)}`;

    const snapRes = await fetch(snapUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ data: [eventPayload] }),
    });

    const snapText = await snapRes.text();
    let snapJson: unknown = snapText;
    try {
      snapJson = JSON.parse(snapText);
    } catch {
      // Leave raw text when response is not JSON.
    }

    return json(snapRes.ok ? 200 : snapRes.status, {
      ok: snapRes.ok,
      status: snapRes.status,
      validate: isValidate,
      event_name: eventName,
      snap: snapJson,
    });
  } catch (err) {
    return json(500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected server error',
    });
  }
});
