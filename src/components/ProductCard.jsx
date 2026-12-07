import React, { useState, useMemo, memo } from 'react';
import { ShoppingCart, Utensils, Calendar, Clock, Sparkles, SlidersHorizontal, Flame } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useNavigate } from 'react-router-dom';
import { isPastCutoffForProduct, formatCutoffTime } from '../lib/deliveryCutoff';
import { getPreorderState, formatReleaseDate } from '../lib/preorderUtils';
import { formatVariantOrderItemName } from '../lib/productVariants';
import SameDayCutoffModal from './SameDayCutoffModal';
import ProductDetailSheet from './ProductDetailSheet';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

function ProductCard({ product }) {
  const { addItem } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [imgErr, setImgErr] = useState(false);
  const [cutoffModalOpen, setCutoffModalOpen] = useState(false);
  const [detailSheetOpen, setDetailSheetOpen] = useState(false);

  const hasVariants = Array.isArray(product?.variants) && product.variants.length > 1;
  const activeVariant = useMemo(() => {
    if (Array.isArray(product?.variants) && product.variants.length > 0) {
      return product.variants.find((v) => v.is_active !== false) || product.variants[0];
    }
    return product;
  }, [product]);

  const activeItem = activeVariant || product;
  const displayPrice = hasVariants && product.max_price > product.price
    ? `${fmt(product.price)} – ${fmt(product.max_price)}`
    : fmt(activeItem?.price ?? product?.price);

  const preorder = getPreorderState(activeItem);
  const isPreorder = Boolean(preorder.isPreorderActive);
  const isPreorderClosed = Boolean(preorder.isPreorderEnabled && ['closed', 'completed', 'capacity_reached'].includes(preorder.windowState));
  const effectiveStock = Number(activeItem?.stock ?? product?.stock ?? 0);
  const isMock = Boolean(product?.is_mock || activeItem?.is_mock);
  const isGrillSpecial = (product?.collection_tags || []).includes('grill-specials');
  const isOutOfStock = isPreorderClosed || (!preorder.isPreorderEnabled && effectiveStock <= 0);
  const pastCutoff = !isPreorder && isPastCutoffForProduct(activeItem);
  const isAllVariantsInactive = hasVariants && product.variants.every((v) => v.is_active === false);
  const effectiveOutOfStock = isOutOfStock || isAllVariantsInactive || activeItem?.is_active === false;

  const commitAdd = (itemToAdd) => {
    const finalName = itemToAdd.variant_label
      ? formatVariantOrderItemName(product.name, itemToAdd.variant_label, itemToAdd.name)
      : itemToAdd.name || product.name;
    addItem({
      ...itemToAdd,
      id: itemToAdd.id,
      name: finalName,
      category_id: product.category_id || itemToAdd.category_id,
      image: itemToAdd.image || product.image,
      is_mock: isMock,
      is_preorder: isPreorder,
    });
    showToast('Added to Bag', `${finalName} added to your cart.`, 'success');
  };

  const handlePrimaryAction = (e) => {
    e.stopPropagation();
    if (hasVariants) {
      setDetailSheetOpen(true);
      return;
    }
    if (effectiveOutOfStock) return;
    if (pastCutoff) {
      setCutoffModalOpen(true);
      return;
    }
    commitAdd(activeItem);
  };

  const handleOrderNow = (e) => {
    e.stopPropagation();
    if (hasVariants) {
      setDetailSheetOpen(true);
      return;
    }
    if (effectiveOutOfStock) return;
    commitAdd(activeItem);
    navigate('/checkout');
  };

  return (
    <>
      <article className="scard" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div
          className="scard-img-wrap"
          onClick={() => setDetailSheetOpen(true)}
          style={{ cursor: 'pointer', position: 'relative' }}
        >
          {product.image && !imgErr ? (
            <img
              src={product.image}
              alt={product.name}
              className="scard-img"
              loading="lazy"
              decoding="async"
              onError={() => setImgErr(true)}
            />
          ) : (
            <div className="scard-img-fallback">
              <Utensils size={38} color="rgba(255,255,255,0.4)" />
            </div>
          )}

          {/* Top Badges */}
          <div style={{ position: 'absolute', top: 10, left: 10, display: 'flex', gap: 6, flexWrap: 'wrap', zIndex: 2 }}>
            {isMock && (
              <span className="mock-preview-badge">
                <Sparkles size={11} /> Preview • Coming Soon
              </span>
            )}
            {!isMock && isGrillSpecial && (
              <span className="scard-badge" style={{ background: '#7c2d12', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Flame size={11} /> Grill Special
              </span>
            )}
          </div>

          {preorder.isPreorderEnabled && (
            <div style={{
              position: 'absolute',
              bottom: 10,
              left: 10,
              background: isPreorderClosed ? '#374151' : '#92400e',
              color: '#fff',
              fontSize: '0.68rem',
              fontWeight: 800,
              padding: '4px 9px',
              borderRadius: 999,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}>
              <Calendar size={11} />
              {isPreorderClosed ? 'Pre-order closed' : `Pre-order${preorder.releaseDate ? ` · Available ${formatReleaseDate(preorder.releaseDate)}` : ''}`}
            </div>
          )}

          {effectiveOutOfStock && (
            <div className="scard-oos-overlay">
              <span>{isPreorderClosed ? 'Pre-order closed' : 'Sold Out'}</span>
            </div>
          )}
        </div>

        <div className="scard-body" style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between', gap: 10 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <h3
                className="scard-title"
                onClick={() => setDetailSheetOpen(true)}
                style={{ cursor: 'pointer', margin: 0 }}
              >
                {product.name}
              </h3>
            </div>

            {product.desc && (
              <p className="scard-desc" style={{ margin: '6px 0 8px' }}>
                {product.desc}
              </p>
            )}

            {hasVariants && (
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                {product.variants.map((v) => v.short_label || v.variant_label).filter(Boolean).join(' · ')}
              </div>
            )}

            {pastCutoff && !effectiveOutOfStock && (
              <div style={{ fontSize: '0.72rem', color: '#b45309', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Clock size={12} /> Next batch dispatch (past {formatCutoffTime(activeItem.same_day_cutoff)})
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 6 }}>
            <div className="scard-price" style={{ fontWeight: 900, fontSize: '1rem' }}>
              {displayPrice}
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              {hasVariants ? (
                <button
                  type="button"
                  onClick={() => setDetailSheetOpen(true)}
                  className="scard-add-btn"
                  style={{ minHeight: 40, padding: '8px 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <SlidersHorizontal size={14} /> Choose options
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={effectiveOutOfStock}
                    onClick={handlePrimaryAction}
                    className="scard-add-btn"
                    style={{ minHeight: 40, padding: '8px 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <ShoppingCart size={15} />
                    {effectiveOutOfStock ? 'Sold Out' : isPreorder ? 'Pre-order' : 'Add'}
                  </button>
                  {!effectiveOutOfStock && !isMock && (
                    <button
                      type="button"
                      onClick={handleOrderNow}
                      title="Quick checkout"
                      style={{
                        minHeight: 40,
                        padding: '8px 10px',
                        borderRadius: 10,
                        border: '1px solid var(--border-subtle)',
                        background: 'transparent',
                        fontSize: '0.76rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      Buy
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </article>

      <ProductDetailSheet
        product={product}
        isOpen={detailSheetOpen}
        onClose={() => setDetailSheetOpen(false)}
      />

      <SameDayCutoffModal
        isOpen={cutoffModalOpen}
        product={activeItem}
        mode="cutoff"
        onConfirm={() => {
          setCutoffModalOpen(false);
          commitAdd(activeItem);
        }}
        onClose={() => setCutoffModalOpen(false)}
      />
    </>
  );
}

export default memo(ProductCard);
