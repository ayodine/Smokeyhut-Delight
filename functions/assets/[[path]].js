/**
 * Cloudflare Pages Edge Guard for /assets/*.
 *
 * When a returning Mobile PWA or Desktop browser requests a stale hashed JS/CSS
 * chunk after a new deploy, Cloudflare Pages' SPA fallback would normally serve
 * /index.html with HTTP 200 text/html. Returning a real 404 prevents browsers
 * and Service Workers from caching HTML under a .js/.css URL.
 */
function buildStaleAssetResponse(includeBody) {
  return new Response(includeBody ? 'Asset not found' : null, {
    status: 404,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-cache, no-store, must-revalidate',
      'x-smokey-asset-guard': 'stale-chunk-404',
    },
  });
}

export async function onRequestGet(context) {
  const response = await context.next();
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (response.status === 200 && contentType.includes('text/html')) {
    return buildStaleAssetResponse(true);
  }
  return response;
}

export async function onRequestHead(context) {
  const response = await context.next();
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (response.status === 200 && contentType.includes('text/html')) {
    return buildStaleAssetResponse(false);
  }
  return response;
}
