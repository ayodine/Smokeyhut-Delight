import { handleCachedRpcGet } from './_cache.js';

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const category = url.searchParams.get('category') || null;
  const search = url.searchParams.get('q') || null;
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 24), 1), 100);
  const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);

  return handleCachedRpcGet({
    request: context.request,
    env: context.env,
    waitUntil: context.waitUntil,
    rpcName: 'get_catalog_page',
    rpcBody: {
      p_category: category,
      p_search: search,
      p_limit: limit,
      p_offset: offset,
    },
  });
}
