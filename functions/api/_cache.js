export const EDGE_CACHE_CONTROL = 'public, max-age=60, s-maxage=180, stale-while-revalidate=300';
export const EDGE_CDN_CACHE_CONTROL = 'public, s-maxage=180, stale-while-revalidate=300';
export const DEFAULT_SUPABASE_URL = 'https://itpnfalqjjicesqcjzix.supabase.co';

export function buildEdgeHeaders(cacheStatus = 'MISS', extraHeaders = {}) {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': EDGE_CACHE_CONTROL,
    'CDN-Cache-Control': EDGE_CDN_CACHE_CONTROL,
    'X-Cache-Status': cacheStatus,
    'Vary': 'Accept-Encoding',
    ...extraHeaders,
  };
}

export async function handleCachedRpcGet({ request, env, waitUntil, rpcName, rpcBody = {} }) {
  const supabaseUrl = (env?.VITE_SUPABASE_URL || env?.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, '');
  const anonKey = env?.SUPABASE_ANON_KEY || env?.VITE_SUPABASE_ANON_KEY || '';

  if (!anonKey) {
    return new Response(JSON.stringify({ error: 'Edge cache missing SUPABASE_ANON_KEY' }), {
      status: 503,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Cache-Status': 'BYPASS',
      },
    });
  }

  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKeyUrl = new URL(request.url);
  const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });

  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const hitHeaders = new Headers(cached.headers);
      hitHeaders.set('X-Cache-Status', 'HIT');
      return new Response(cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers: hitHeaders,
      });
    }
  }

  const upstream = await fetch(`${supabaseUrl}/rest/v1/rpc/${rpcName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': anonKey,
      'Authorization': `Bearer ${anonKey}`,
    },
    body: JSON.stringify(rpcBody),
  });

  if (!upstream.ok) {
    const errBody = await upstream.text();
    return new Response(errBody || JSON.stringify({ error: `Upstream RPC ${rpcName} failed` }), {
      status: upstream.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Cache-Status': 'ERROR',
      },
    });
  }

  const payload = await upstream.text();
  const response = new Response(payload, {
    status: 200,
    headers: buildEdgeHeaders('MISS'),
  });

  if (cache && typeof waitUntil === 'function') {
    waitUntil(cache.put(cacheKey, response.clone()));
  } else if (cache) {
    await cache.put(cacheKey, response.clone());
  }

  return response;
}
