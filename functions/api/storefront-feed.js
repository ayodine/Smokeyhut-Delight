import { handleCachedRpcGet } from './_cache.js';

export async function onRequestGet(context) {
  return handleCachedRpcGet({
    request: context.request,
    env: context.env,
    waitUntil: context.waitUntil,
    rpcName: 'get_storefront_home_feed',
    rpcBody: {},
  });
}
