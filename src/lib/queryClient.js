import { QueryClient } from '@tanstack/react-query';

export const queryKeys = {
  storefrontFeed: ['storefront', 'home-feed'],
  catalogPage: (categoryId = 'all', search = '') => ['storefront', 'catalog', categoryId, search],
  productDetail: (identifier) => ['storefront', 'product', String(identifier)],
  activePromos: ['storefront', 'promos'],
  deliveryZones: ['storefront', 'delivery-zones'],
  orderTracking: (orderId, verifier = '') => ['storefront', 'order-tracking', String(orderId), String(verifier)],
  adminInventoryMovements: (filters = {}) => ['admin', 'inventory-movements', filters],
  adminProductionBatches: (filters = {}) => ['admin', 'production-batches', filters],
};

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

export default queryClient;

