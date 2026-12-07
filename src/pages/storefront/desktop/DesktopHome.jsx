import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getStorefrontFeed } from '../../../lib/productsCache';
import { fetchDeliveryZones } from '../../../lib/deliveryMatcher';
import { queryKeys } from '../../../lib/queryClient';
import { publicSupabase } from '../../../lib/supabase';
import { getActiveHomepagePromotions } from '../../../lib/preorderUtils';
import { useCart } from '../../../context/CartContext';
import { useToast } from '../../../context/ToastContext';
import { useSEO } from '../../../hooks/useSEO';
import { getCutoffState } from '../../../lib/deliveryCutoff';
import ProductDetailSheet from '../../../components/ProductDetailSheet';
import SameDayCutoffModal from '../../../components/SameDayCutoffModal';
import HeroSection from '../../../components/desktop/sections/HeroSection';
import WhatsOnGrillSection from '../../../components/desktop/sections/WhatsOnGrillSection';
import ExperienceCardsSection from '../../../components/desktop/sections/ExperienceCardsSection';
import StepsShowcaseSection from '../../../components/desktop/sections/StepsShowcaseSection';
import CoveredReelSection from '../../../components/desktop/sections/CoveredReelSection';
import LagosCoverageSection from '../../../components/desktop/sections/LagosCoverageSection';
import BehindTheSmokeSection from '../../../components/desktop/sections/BehindTheSmokeSection';
import FaqMasterDetailSection from '../../../components/desktop/sections/FaqMasterDetailSection';
import ConversionBannerSection from '../../../components/desktop/sections/ConversionBannerSection';
import { useDesktopShell } from '../../../components/desktop/DesktopShellContext';

export default function DesktopHome() {
  useSEO({
    title: "Smokeyhut Delight – Lagos's Finest Firewood Grilled Guineafowl",
    description:
      'Order fresh firewood grilled guineafowl, smoky rice bowls, and palm wine online for same day delivery across Lagos.',
    path: '/',
  });

  const location = useLocation();
  const { addItem } = useCart();
  const { showToast } = useToast();
  const { openCart } = useDesktopShell();

  const [detailProduct, setDetailProduct] = useState(null);
  const [cutoffProduct, setCutoffProduct] = useState(null);

  const { data: feed } = useQuery({
    queryKey: queryKeys.storefrontFeed,
    queryFn: () => getStorefrontFeed(),
    staleTime: 2 * 60 * 1000,
  });

  const { data: zones = [] } = useQuery({
    queryKey: queryKeys.deliveryZones,
    queryFn: () => fetchDeliveryZones(publicSupabase),
    staleTime: 5 * 60 * 1000,
  });

  const { data: catalogPriceRows = [] } = useQuery({
    queryKey: ['storefront', 'catalog-price-rows'],
    queryFn: async () => {
      try {
        const base = publicSupabase.from('products').select('category_id, price');
        if (typeof base?.is !== 'function') return [];
        const { data, error } = await base.is('deleted_at', null).gt('price', 0);
        if (error || !Array.isArray(data)) return [];
        return data;
      } catch {
        return [];
      }
    },
    staleTime: 10 * 60 * 1000,
  });

  const products = useMemo(() => feed?.products || [], [feed]);
  const categories = useMemo(() => feed?.categories || [], [feed]);
  const promotedPreorders = useMemo(
    () => getActiveHomepagePromotions(products),
    [products]
  );

  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.replace('#', '');
    const timer = setTimeout(() => {
      const target = document.getElementById(id);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => clearTimeout(timer);
  }, [location.hash]);

  const handleQuickOrder = (product) => {
    const hasMultipleVariants = Array.isArray(product?.variants) && product.variants.length > 1;
    if (hasMultipleVariants) {
      setDetailProduct(product);
      return;
    }

    if (getCutoffState(product).isPastCutoff) {
      setCutoffProduct(product);
      return;
    }

    addItem(product);
    showToast('Added to bag', `${product.name} is ready in your bag.`, 'success');
    openCart();
  };

  const handlePromoPreorderNow = (promo) => {
    addItem({ ...promo.product, is_preorder: true });
    showToast(
      `${promo.product.name} added`,
      promo.formattedReleaseDate ? `Fulfilment from ${promo.formattedReleaseDate}` : 'Check your cart',
      'success'
    );
    openCart();
  };

  return (
    <div>
      <HeroSection zones={zones} />
      <WhatsOnGrillSection
        products={products}
        categories={categories}
        fallbackProducts={catalogPriceRows}
      />
      <ExperienceCardsSection
        promotedPreorders={promotedPreorders}
        onPreorderNow={handlePromoPreorderNow}
        onOpenPromoDetails={(prod) => setDetailProduct(prod)}
      />
      <StepsShowcaseSection />
      <CoveredReelSection />
      <LagosCoverageSection
        zones={zones}
        products={products}
        categories={categories}
        onQuickOrder={handleQuickOrder}
      />
      <BehindTheSmokeSection />
      <FaqMasterDetailSection />
      <ConversionBannerSection />

      <ProductDetailSheet
        product={detailProduct}
        isOpen={Boolean(detailProduct)}
        onClose={() => setDetailProduct(null)}
      />

      <SameDayCutoffModal
        isOpen={Boolean(cutoffProduct)}
        product={cutoffProduct}
        onClose={() => setCutoffProduct(null)}
        onConfirm={() => {
          if (cutoffProduct) {
            addItem(cutoffProduct);
            showToast('Added to bag', `${cutoffProduct.name} added for next day delivery.`, 'success');
            openCart();
          }
          setCutoffProduct(null);
        }}
      />
    </div>
  );
}
