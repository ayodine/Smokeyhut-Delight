import { useEffect, useState } from 'react';
import { getStorefrontFeed } from '../lib/productsCache';

export function useUpsellCatalog(enabled = true, overrideProducts = null) {
  const [fetchedProducts, setFetchedProducts] = useState([]);

  useEffect(() => {
    if (!enabled || Array.isArray(overrideProducts)) return undefined;
    let cancelled = false;

    getStorefrontFeed()
      .then((feed) => {
        if (!cancelled && Array.isArray(feed?.products)) {
          setFetchedProducts(feed.products);
        }
      })
      .catch(() => {
        // Silently degrade when feed cache is unavailable (e.g. offline edge cases)
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, overrideProducts]);

  return Array.isArray(overrideProducts) ? overrideProducts : fetchedProducts;
}
