import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Trash2, Utensils } from 'lucide-react';
import { ToastNotification } from '../../components/ui';
import CutoffClosedSheet from '../../components/CutoffClosedSheet';
import CartUpsellRail from '../../components/CartUpsellRail';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { verifyCartItemsAvailability } from '../../lib/productAvailability';
import { evaluateCartPreorders } from '../../lib/preorderUtils';
import { evaluateDispatchCapacitySurcharge } from '../../lib/dispatchPricing';
import { anyItemPastCutoff, getCutoffState } from '../../lib/deliveryCutoff';
import { readSavedAddress } from '../../lib/onboardingProfile';
import { readSavedDeliveryZone } from '../../components/DeliveryAreaSheet';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();
const fmtCta = (n) =>
  '₦' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Cart() {
  const navigate = useNavigate();
  const { items, updateQty, removeItem, total, promoRewardItem, syncCartWithDbProducts } = useCart();
  const { showToast } = useToast();

  const [unavailableItems, setUnavailableItems] = React.useState([]);
  const [cutoffClosedSheetOpen, setCutoffClosedSheetOpen] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    if (!items || items.length === 0) {
      setUnavailableItems([]);
      return;
    }
    verifyCartItemsAvailability(items).then((res) => {
      if (!cancelled) {
        setUnavailableItems(res.unavailableItems || []);
        if (res.dbProductsMap) syncCartWithDbProducts(res.dbProductsMap);
      }
    });
    return () => { cancelled = true; };
  }, [items, syncCartWithDbProducts]);

  const cartPreorders = React.useMemo(() => evaluateCartPreorders(items), [items]);
  const dispatchSurcharge = React.useMemo(() => evaluateDispatchCapacitySurcharge(items, 0, 'delivery'), [items]);
  const unavailableIdSet = React.useMemo(
    () => new Set(unavailableItems.map((u) => String(u.id))),
    [unavailableItems]
  );
  const pastCutoffItems = React.useMemo(
    () => items.filter((it) => !unavailableIdSet.has(String(it.id)) && getCutoffState(it).isPastCutoff),
    [items, unavailableIdSet]
  );
  const primaryCutoffLabel = React.useMemo(
    () => (pastCutoffItems.length > 0 ? getCutoffState(pastCutoffItems[0]).cutoffLabel || '3:00 PM' : '3:00 PM'),
    [pastCutoffItems]
  );

  const savedAddr = readSavedAddress();
  const savedZone = readSavedDeliveryZone();
  const addressDisplay = [
    savedAddr?.street || savedAddr?.details,
    savedAddr?.areaName || savedZone?.areaName || savedZone?.label,
    savedAddr?.state || 'Lagos State',
  ]
    .filter(Boolean)
    .join(', ') || 'Select a delivery address';

  const handleRemoveUnavailableItems = () => {
    const idsToRemove = new Set(unavailableItems.map((u) => String(u.id)));
    items.forEach((i) => {
      if (idsToRemove.has(String(i.id))) {
        removeItem(i.id);
      }
    });
    setUnavailableItems([]);
    showToast('Bag updated', 'Unavailable items have been removed.', 'success');
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  /* ── Empty State ── */
  if (items.length === 0) {
    return (
      <div className="fig57-cart-page smh-sticky-parent bg-white min-h-dvh mx-[20px] pt-0 pb-[24px] px-0 flex flex-col font-[family-name:var(--font-body)]">
        <div className="smh-sticky-header">
          <div className="smh-sticky-header-inner flex items-center">
            <button
              type="button"
              onClick={handleBack}
              className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer"
              aria-label="Go back"
            >
              <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center text-center px-4 gap-3">
          <div className="w-16 h-16 rounded-full bg-[#f5f5f4] flex items-center justify-center text-[#78716c]">
            <ShoppingBag size={28} strokeWidth={1.8} />
          </div>
          <h1 className="font-[family-name:var(--font-heading)] font-bold text-[22px] text-[#1c1917] m-0">
            Your cart is empty
          </h1>
          <p className="text-[14px] text-[#78716c] m-0 max-w-[260px]">
            Add firewood-grilled guinea fowl, rice bowls, or packs to get started.
          </p>
          <Link
            to="/menu"
            className="mt-2 h-[48px] px-7 rounded-[8px] bg-[var(--ds-red-600)] text-white font-medium text-[15px] inline-flex items-center justify-center no-underline"
          >
            Browse Menu
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="fig57-cart-page smh-sticky-parent bg-white min-h-dvh mx-[20px] pt-0 pb-[calc(176px+env(safe-area-inset-bottom))] px-0 flex flex-col gap-[24px] font-[family-name:var(--font-body)]">
      {/* Sticky Header: Back Button + Cart Title */}
      <div className="smh-sticky-header">
        <div className="smh-sticky-header-inner flex flex-col gap-[12px]">
          <button
            type="button"
            onClick={handleBack}
            className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer"
            aria-label="Go back"
          >
            <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
          </button>

          <h1 className="font-[family-name:var(--font-heading)] font-bold text-[24px] leading-[34px] tracking-[-0.0417em] text-black m-0">
            Cart
          </h1>
        </div>
      </div>

      <div className="flex flex-col gap-[24px]">

        {/* Delivery Address Selector Row (Figma 57:8323) */}
        <Link
          to="/address"
          className="w-full flex items-center justify-between gap-3 no-underline"
        >
          <div className="flex items-center gap-[8px] min-w-0">
            <img src="/figma-home/header-location.svg" width="29" height="29" alt="" aria-hidden="true" className="shrink-0" />
            <div className="flex flex-col gap-[4px] min-w-0">
              <span className="text-[12px] font-medium leading-[20px] text-[#78716c]">Delivery Address</span>
              <span className="text-[15px] font-medium leading-[1.2] tracking-[-0.03em] text-[#1c1917] truncate">
                {addressDisplay}
              </span>
            </div>
          </div>
          <img src="/figma-home/cat-circle-chevron.svg" width="24" height="24" alt="" aria-hidden="true" className="shrink-0" />
        </Link>

        {/* Single Prioritized Design System Notice */}
        {unavailableItems.length > 0 ? (
          <ToastNotification
            type="error"
            title={
              unavailableItems.length === 1
                ? `${unavailableItems[0].name} is currently unavailable`
                : `${unavailableItems.length} items are currently unavailable`
            }
            message="Remove unavailable items using the trash icon to continue to checkout."
          />
        ) : cartPreorders.hasPreorder ? (
          <ToastNotification
            type="warning"
            title={
              cartPreorders.formattedLatestReleaseDate
                ? `Pre-order available from ${cartPreorders.formattedLatestReleaseDate}`
                : 'Pre-order item in your cart'
            }
            message={
              cartPreorders.isMixedCart
                ? cartPreorders.mixedCartNotice
                : cartPreorders.formattedLatestReleaseDate
                  ? `Ready for delivery from ${cartPreorders.formattedLatestReleaseDate}.`
                  : 'Ready for delivery soon.'
            }
          />
        ) : pastCutoffItems.length > 0 ? (
          <ToastNotification
            type="warning"
            title={
              pastCutoffItems.length === 1
                ? `${pastCutoffItems[0].name} is not available today`
                : `${pastCutoffItems.length} items are not available today`
            }
            message={`Closed at ${primaryCutoffLabel}. Schedule for tomorrow at checkout or remove.`}
          />
        ) : dispatchSurcharge.applies ? (
          <ToastNotification
            type="info"
            title="Dedicated Dispatch Fee"
            message={dispatchSurcharge.message}
          />
        ) : null}

        {/* Cart Items List (Figma 57:8335) */}
        <section className="p-0 m-0 flex flex-col gap-3" aria-label="Cart items">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-[8px] bg-[#fafafa] border border-[#f5f5f4] p-3 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {item.image ? (
                  <img
                    src={item.image}
                    alt={item.name}
                    className="w-[56px] h-[56px] rounded-[4px] object-cover shrink-0 bg-[#f5f5f4]"
                  />
                ) : (
                  <div className="w-[56px] h-[56px] rounded-[4px] bg-[#f5f5f4] flex items-center justify-center shrink-0 text-[#a8a29e]">
                    <Utensils size={20} />
                  </div>
                )}

                <div className="flex flex-col gap-1 min-w-0">
                  <h3 className="m-0 font-medium text-[15px] leading-[1.25] tracking-[-0.03em] text-[#57534e] line-clamp-2">
                    {item.name}
                  </h3>
                  <p className="m-0 font-semibold text-[15px] tracking-[-0.03em] text-[#1c1917]">
                    {fmt(item.price)}{' '}
                    <span className="font-medium text-[#78716c]">/ {item.unit || 'Pcs'}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="h-[34px] rounded-full bg-[#f5f5f4] px-2 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => updateQty(item.id, item.qty - 1)}
                    aria-label={`Decrease ${item.name}`}
                    className="w-6 h-6 border-0 bg-transparent inline-flex items-center justify-center text-[#1c1917] cursor-pointer"
                  >
                    <Minus size={13} strokeWidth={2.2} />
                  </button>
                  <span className="text-[14px] font-semibold text-[#1c1917] min-w-[14px] text-center">
                    {item.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQty(item.id, item.qty + 1)}
                    aria-label={`Increase ${item.name}`}
                    className="w-6 h-6 border-0 bg-transparent inline-flex items-center justify-center text-[#1c1917] cursor-pointer"
                  >
                    <Plus size={13} strokeWidth={2.2} />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  aria-label={`Remove ${item.name}`}
                  className="w-[34px] h-[34px] rounded-full border-0 bg-[#fff1f2] text-[var(--ds-red-600)] inline-flex items-center justify-center cursor-pointer"
                >
                  <Trash2 size={15} strokeWidth={2} />
                </button>
              </div>
            </div>
          ))}

          {promoRewardItem && (
            <div className="rounded-[8px] bg-[#ffefe9] p-3 flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-[12px] font-semibold text-[var(--ds-red-600)]">Daily Promo Reward</span>
                <span className="text-[14px] font-medium text-[#1c1917]">{promoRewardItem.name}</span>
              </div>
              <span className="text-[13px] font-bold text-[var(--ds-red-600)]">FREE</span>
            </div>
          )}

          <CartUpsellRail variant="cart" />

          {/* Add another item pill (Figma 67:8697) */}
          <div className="pt-1">
            <Link
              to="/menu"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#d6d3d1] py-2.5 px-4 text-[14px] font-medium text-[#1c1917] no-underline"
            >
              <Plus size={15} strokeWidth={2} />
              <span>Add another item</span>
            </Link>
          </div>
        </section>
      </div>

      {/* Floating Bottom Checkout CTA cleanly above floating capsule Navbar */}
      <div className="fixed left-1/2 -translate-x-1/2 bottom-[calc(76px+env(safe-area-inset-bottom))] w-[min(356px,calc(100vw-32px))] z-[295]">
        <button
          type="button"
          onClick={() => navigate('/checkout')}
          className="w-full h-[54px] rounded-[12px] border-0 bg-[var(--ds-red-600)] text-white px-5 flex items-center justify-between font-[family-name:var(--font-body)] font-medium text-[16px] tracking-[-0.03em] cursor-pointer shadow-[0_8px_20px_rgba(195,28,26,0.28)] active:scale-[0.99] transition-transform"
        >
          <span>Proceed to Checkout</span>
          <span>{fmtCta(total)}</span>
        </button>
      </div>

      <CutoffClosedSheet
        isOpen={cutoffClosedSheetOpen}
        items={pastCutoffItems}
        onClose={() => setCutoffClosedSheetOpen(false)}
        onProceedNextDay={() => {
          setCutoffClosedSheetOpen(false);
          navigate('/checkout');
        }}
        onRemoveAffectedItems={() => {
          const count = pastCutoffItems.length;
          pastCutoffItems.forEach((it) => removeItem(it.id));
          setCutoffClosedSheetOpen(false);
          showToast(
            'Bag updated',
            count === 1 ? 'Affected item removed from your bag.' : 'Affected items removed from your bag.',
            'success'
          );
        }}
        onBrowseMenu={() => {
          setCutoffClosedSheetOpen(false);
          navigate('/menu');
        }}
      />
    </div>
  );
}
