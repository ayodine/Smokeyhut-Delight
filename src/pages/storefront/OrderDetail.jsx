import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Check } from 'lucide-react';
import { publicSupabase, customerSupabase } from '../../lib/supabase';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { queryKeys } from '../../lib/queryClient';
import { useSEO } from '../../hooks/useSEO';
import { readSavedOrderTrackingContext } from '../../lib/checkoutUtils';
import {
  DELIVERY_PIN_ENABLED,
  findMockOrderById,
  fmtNaira,
  fmtNairaDec,
  formatOrderLocationLabel,
  formatOrderTime,
  getAssignedRiderName,
  getOrderStatusMeta,
  getTimelineStepIndex,
  MOCK_ORDER_HISTORY,
  shouldUseMockOrderFallbacks,
} from '../../lib/orderDisplay';

const TIMELINE_LABELS = [
  'Order Received',
  'Order Packaged',
  'Order Assigned to rider',
  'Order Delivered',
];

export default function OrderDetail() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { customer } = useCustomerAuth();
  const { addItem } = useCart();
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);
  const [simulatedStage, setSimulatedStage] = useState(null);

  const cleanOrderId = String(orderId || '').trim().toUpperCase();

  useSEO({
    title: cleanOrderId ? `Order ${cleanOrderId} – Smokeyhut Delight` : 'Order Details – Smokeyhut Delight',
    description: 'View your Smokeyhut Delight order summary, rider details, and live timeline.',
    path: cleanOrderId ? `/orders/${cleanOrderId}` : '/orders',
  });

  const savedContact = useMemo(() => {
    if (customer?.email || customer?.phone) return customer.email || customer.phone;
    return readSavedOrderTrackingContext().contact || '';
  }, [customer?.email, customer?.phone]);

  const mockOrder = useMemo(
    () => (shouldUseMockOrderFallbacks() ? findMockOrderById(cleanOrderId) : null),
    [cleanOrderId],
  );
  const client = customer?.id ? customerSupabase : publicSupabase;
  const canQuery = Boolean(cleanOrderId && !mockOrder && (customer?.id || savedContact));

  const { data: liveOrder, isLoading, error } = useQuery({
    queryKey: queryKeys.orderTracking(cleanOrderId, savedContact || customer?.id || ''),
    enabled: canQuery,
    queryFn: async () => {
      const { data, error: rpcErr } = await client.rpc('get_order_tracking', {
        p_order_id: cleanOrderId,
        p_phone_or_email: savedContact || null,
      });
      if (rpcErr) throw new Error(rpcErr.message || 'Could not load order');
      return data;
    },
    staleTime: 15 * 1000,
    refetchInterval: 15 * 1000,
  });

  const baseOrder =
    liveOrder ||
    mockOrder ||
    (!isLoading && !error && shouldUseMockOrderFallbacks() ? MOCK_ORDER_HISTORY[1] : null);
  const order = useMemo(() => {
    if (!baseOrder) return null;
    if (!simulatedStage || liveOrder) return baseOrder;
    return {
      ...baseOrder,
      ...simulatedStage.fields,
      stage_timestamps: {
        ...(baseOrder.stage_timestamps || {}),
        ...simulatedStage.timestamps,
      },
      updated_at: simulatedStage.updatedAt,
    };
  }, [baseOrder, liveOrder, simulatedStage]);

  useEffect(() => {
    if (!order?.id) return undefined;
    const invalidateOrder = () => {
      qc.invalidateQueries({ queryKey: ['storefront', 'order-tracking', String(order.id)] });
      qc.invalidateQueries({ queryKey: ['storefront', 'orders-list'] });
    };
    const ch = publicSupabase
      .channel(`customer:order:${order.id}`)
      .on('broadcast', { event: '*' }, invalidateOrder)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${order.id}`,
        },
        invalidateOrder,
      )
      .subscribe();
    return () => {
      publicSupabase.removeChannel(ch);
    };
  }, [order?.id, qc]);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/orders?tab=history');
    }
  };

  const handleCopyId = async () => {
    const idToCopy = order?.id || cleanOrderId;
    if (!idToCopy) return;
    try {
      await navigator.clipboard.writeText(idToCopy);
      setCopied(true);
      showToast('Copied', `${idToCopy} copied to clipboard.`, 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Order ID', idToCopy, 'info');
    }
  };

  const handleOrderAgain = () => {
    const items = order?.order_items || [];
    if (items.length === 0) {
      navigate('/menu');
      return;
    }
    let added = 0;
    items.forEach((item) => {
      if (!item.product_id) return;
      for (let i = 0; i < Math.max(1, Number(item.qty) || 1); i += 1) {
        addItem({
          id: item.product_id,
          name: item.name,
          price: Number(item.price) || 0,
          variant_label: item.variant_label || null,
          image: item.image || undefined,
        });
        added += 1;
      }
    });
    if (added > 0) {
      showToast('Added to Cart', `${items.length} item(s) restored to your cart.`, 'success');
      navigate('/cart');
    }
  };

  const statusMeta = getOrderStatusMeta(order);
  const stepIdx = getTimelineStepIndex(order);
  const items = order?.order_items || [];
  const itemCount = items.reduce((sum, it) => sum + Math.max(1, Number(it.qty) || 1), 0);
  const deliveryFee = Number(order?.delivery_fee ?? 0);
  const total = Number(order?.total ?? 0);
  const couponDiscount = Number(order?.coupon_discount ?? 0);
  const itemsSum = items.reduce((sum, it) => sum + Number(it.line_total ?? (Number(it.price || 0) * Math.max(1, Number(it.qty || 1)))), 0);
  const rawVat = Number(order?.vat_amount ?? 0);
  const inferredVat = rawVat > 0
    ? rawVat
    : (items.length > 0 && Math.round(total - itemsSum - deliveryFee + couponDiscount) === 200 ? 200 : 0);
  const subtotal = Math.max(0, total - deliveryFee - inferredVat + couponDiscount);
  const riderName = getAssignedRiderName(order);
  const riderSubtitle =
    statusMeta.key === 'delivered'
      ? 'Delivered your order'
      : statusMeta.key === 'in_transit'
        ? 'On the way with your order'
        : 'Assigned to your order';
  const orderTime = formatOrderTime(order?.created_at);
  const stageTimestamps = useMemo(() => {
    const realTimestamps = [
      order?.created_at,
      order?.packaged_at || (stepIdx >= 1 ? order?.updated_at : null),
      order?.pickup_at || (stepIdx >= 2 ? order?.updated_at : null),
      order?.delivered_at || (stepIdx >= 3 ? order?.updated_at : null),
    ];
    return TIMELINE_LABELS.map((_, idx) => {
      if (order?.stage_timestamps?.[idx]) {
        return formatOrderTime(order.stage_timestamps[idx]);
      }
      if (realTimestamps[idx]) {
        return formatOrderTime(realTimestamps[idx]);
      }
      return orderTime;
    });
  }, [
    order?.created_at,
    order?.packaged_at,
    order?.pickup_at,
    order?.delivered_at,
    order?.updated_at,
    order?.stage_timestamps,
    stepIdx,
    orderTime,
  ]);
  const heroThumb = items[0]?.image || '/figma-home/cat-guinea-fowl-new.png';
  const stageConfigs = [
    { status: 'confirmed', fulfillment_status: 'received', delivery_status: null },
    { status: 'confirmed', fulfillment_status: 'packaged', delivery_status: null },
    { status: 'shipped', fulfillment_status: 'out_for_delivery', delivery_status: 'in_transit' },
    { status: 'delivered', fulfillment_status: 'delivered', delivery_status: 'delivered' },
  ];
  const handleAdvanceMockStage = () => {
    if (!order || liveOrder) return;
    const nextIdx = stepIdx >= 3 ? 0 : stepIdx + 1;
    const nowIso = new Date().toISOString();
    const prevTs = order.stage_timestamps || {};
    const nextTs = nextIdx === 0 ? { 0: nowIso } : { ...prevTs, [nextIdx]: nowIso };
    setSimulatedStage({
      fields: stageConfigs[nextIdx],
      timestamps: nextTs,
      updatedAt: nowIso,
    });
    showToast('Order status updated', `${TIMELINE_LABELS[nextIdx]}`, 'info');
  };

  return (
    <div className="fig88-order-detail smh-sticky-parent bg-white min-h-dvh mx-[20px] pt-0 pb-[calc(168px+env(safe-area-inset-bottom))] flex flex-col gap-[16px] font-[family-name:var(--font-body)]">
      {/* Sticky Top Back Button */}
      <div className="smh-sticky-header">
        <div className="smh-sticky-header-inner flex items-center">
          <button
            type="button"
            onClick={handleBack}
            className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
            aria-label="Go back"
          >
            <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Centered Hero Status Heading */}
      <h1 className="font-[family-name:var(--font-heading)] font-bold text-[32px] leading-[1.08] tracking-[-0.03em] text-[#1c1917] text-center m-0">
        {statusMeta.heroLines[0]}
        <br />
        {statusMeta.heroLines[1]}
      </h1>

      {/* Order ID Strip (Figma 88:10194) */}
      <div className="w-full rounded-[8px] bg-[#f9efef] p-[4px] flex items-center justify-between gap-[12px]">
        <span className="rounded-[8px] bg-[#c31c1a] text-white px-[14px] py-[10px] text-[14px] font-medium leading-none shrink-0">
          ORDER ID
        </span>
        <button
          type="button"
          onClick={handleCopyId}
          className="inline-flex items-center gap-[8px] pr-[11px] border-0 bg-transparent text-[#1c1917] text-[14px] font-medium cursor-pointer"
          aria-label={`Copy order ID ${order?.id || cleanOrderId}`}
        >
          <span>{order?.id || cleanOrderId}</span>
          {copied ? (
            <Check size={16} className="text-[#15803d]" aria-hidden="true" />
          ) : (
            <Copy size={16} className="text-[#44403c]" aria-hidden="true" />
          )}
        </button>
      </div>

      {isLoading && (
        <div className="rounded-[8px] bg-[#fafaf9] p-6 text-center text-[14px] text-[#57534e]">
          Loading order details…
        </div>
      )}

      {error && (
        <div className="rounded-[8px] bg-[#FFE7E1] p-4 text-[13px] text-[#C31C1A]">
          {error.message}
        </div>
      )}

      {order && (
        <>
          {/* Order Timeline (First below Order ID) */}
          <section className="p-0 m-0 flex flex-col gap-[10px]" aria-label="Order timeline">
            <div className="flex items-center justify-between gap-[8px]">
              <h2 className="font-[family-name:var(--font-heading)] font-bold text-[16px] leading-[1.2] tracking-[-0.02em] text-[#1c1917] m-0">
                Order timeline
              </h2>
              <span
                className={`h-[24px] px-[12px] rounded-full text-[11px] font-medium inline-flex items-center ${statusMeta.pillClass}`}
              >
                {statusMeta.label}
              </span>
            </div>
            <div className="rounded-[8px] bg-[#fafaf9] p-[16px] flex flex-col">
              {TIMELINE_LABELS.map((label, idx) => {
                const reached = stepIdx >= idx;
                const isCurrent = stepIdx === idx;
                const isLast = idx === TIMELINE_LABELS.length - 1;
                return (
                  <div key={label} className="flex items-stretch gap-[12px]">
                    <div className="flex flex-col items-center w-[20px] shrink-0">
                      <span
                        className={`w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 ${
                          reached ? 'border-[#c31c1a]' : 'border-[#d6d3d1]'
                        }`}
                      >
                        <span
                          className={`w-[10px] h-[10px] rounded-full ${
                            reached ? 'bg-[#c31c1a]' : 'bg-[#d6d3d1]'
                          }`}
                        />
                      </span>
                      {!isLast && (
                        <span
                          className={`w-0 flex-1 min-h-[18px] my-[3px] border-l-[2px] border-dashed ${
                            stepIdx > idx ? 'border-[#c31c1a]' : 'border-[#d6d3d1]'
                          }`}
                        />
                      )}
                    </div>
                    <div className={`flex-1 flex items-start justify-between gap-[8px] ${isLast ? '' : 'pb-[14px]'}`}>
                      <span
                        className={`text-[14px] leading-[18px] ${
                          isCurrent
                            ? 'font-semibold text-[#1c1917]'
                            : reached
                              ? 'text-[#1c1917]'
                              : 'text-[#a8a29e]'
                        }`}
                      >
                        {label}
                      </span>
                      <span className="text-[13px] leading-[18px] text-[#78716c] shrink-0">
                        {reached ? stageTimestamps[idx] : '—'}
                      </span>
                    </div>
                  </div>
                );
              })}

              {order.is_mock && !liveOrder && (
                <div className="pt-[6px] border-t border-[#e7e5e4] mt-[4px] flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[#78716c]">Live demo fulfillment preview</span>
                  <button
                    type="button"
                    onClick={handleAdvanceMockStage}
                    className="h-[30px] px-[12px] rounded-full bg-[#ffefe9] text-[#c31c1a] text-[12px] font-semibold border-0 cursor-pointer shrink-0"
                  >
                    {stepIdx >= 3 ? 'Replay Stages' : 'Next Stage'}
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Delivery Confirmation PIN (shown for active delivery orders) */}
          {DELIVERY_PIN_ENABLED &&
            order.delivery_pin &&
            String(order.delivery_zone || '').toLowerCase() !== 'store pickup' &&
            !['delivered', 'cancelled'].includes(String(order.status || '').toLowerCase()) &&
            String(order.fulfillment_status || '').toLowerCase() !== 'delivered' && (
              <section
                data-testid="order-delivery-pin-card"
                aria-label="Delivery Confirmation PIN"
                className="m-0 rounded-[12px] bg-[#fff7ed] border border-[#fed7aa] px-[16px] py-[14px] flex items-center justify-between gap-[12px]"
              >
                <div className="flex flex-col gap-[3px] min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#9a3412]">
                    Delivery Confirmation PIN
                  </span>
                  <p className="text-[12px] leading-[1.35] text-[#7c2d12] m-0">
                    Share this code with your rider only when your order arrives.
                  </p>
                </div>
                <span className="font-[family-name:var(--font-heading)] font-extrabold text-[24px] tracking-[0.16em] text-[#c31c1a] bg-white border border-[#fed7aa] rounded-[10px] px-[12px] py-[6px] shrink-0">
                  {order.delivery_pin}
                </span>
              </section>
            )}

          {/* Order Summary (Figma 88:10384) */}
          <section className="p-0 m-0 flex flex-col gap-[10px]" aria-label="Order Summary">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[16px] leading-[1.2] tracking-[-0.02em] text-[#1c1917] m-0">
              Order Summary
            </h2>
            <div className="flex flex-col gap-[8px]">
              {items.map((it, idx) => (
                <div
                  key={it.id || idx}
                  className="rounded-[8px] bg-[#fafaf9] px-[16px] py-[14px] flex items-center gap-[12px]"
                >
                  <span className="w-[32px] h-[32px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center text-[13px] font-medium text-[#1c1917] shrink-0">
                    {it.qty || 1}x
                  </span>
                  <div className="min-w-0 flex-1 flex flex-col gap-[2px]">
                    <span className="text-[14px] font-medium text-[#292524] truncate">
                      {it.name}
                    </span>
                    <span className="text-[12px] text-[#57534e] truncate">
                      {formatOrderLocationLabel(order)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Totals Card (Figma 88:10291) */}
          <section className="m-0 rounded-[8px] bg-[#fafaf9] p-[16px] flex flex-col gap-[12px]" aria-label="Payment breakdown">
            <div className="flex items-center justify-between text-[15px]">
              <span className="text-[#44403c]">Subtotal ({itemCount} item)</span>
              <span className="font-medium text-[#1c1917]">{fmtNairaDec(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-[15px]">
              <span className="text-[#44403c]">Delivery Fee</span>
              <span
                className={`font-medium ${
                  deliveryFee === 0 && !String(order?.delivery_zone || '').toLowerCase().includes('pickup')
                    ? 'text-[#15803d] font-semibold'
                    : 'text-[#1c1917]'
                }`}
              >
                {deliveryFee > 0
                  ? fmtNaira(deliveryFee)
                  : String(order?.delivery_zone || '').toLowerCase().includes('pickup')
                    ? 'Store Pickup'
                    : 'Free Delivery'}
              </span>
            </div>
            {inferredVat > 0 && (
              <div className="flex items-center justify-between text-[15px]">
                <span className="text-[#44403c]">Tax</span>
                <span className="font-medium text-[#1c1917]">{fmtNairaDec(inferredVat)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-[16px] font-semibold text-[#1c1917]">
              <span>Total</span>
              <span>{fmtNairaDec(total)}</span>
            </div>
            <div className="flex items-center justify-between text-[15px]">
              <span className="font-semibold text-[#1c1917]">Payment Method</span>
              <span className="font-semibold text-[#1c1917]">Paystack</span>
            </div>
          </section>

          {/* Rider Details (only shown once an actual rider is assigned) */}
          {riderName && (
            <section className="p-0 m-0 flex flex-col gap-[10px]" aria-label="Rider details">
              <h2 className="font-[family-name:var(--font-heading)] font-bold text-[16px] leading-[1.2] tracking-[-0.02em] text-[#1c1917] m-0">
                Rider details
              </h2>
              <div className="rounded-[8px] bg-[#fafaf9] px-[16px] py-[12px] flex items-center gap-[12px]">
                <img
                  src={heroThumb}
                  alt={riderName}
                  className="w-[56px] h-[56px] rounded-[8px] object-cover shrink-0 bg-[#f5f5f4]"
                />
                <div className="min-w-0 flex flex-col gap-[2px]">
                  <span className="text-[14px] font-semibold text-[#1c1917]">
                    Rider {riderName}
                  </span>
                  <span className="text-[12px] text-[#57534e]">
                    {riderSubtitle}
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* Floating Bottom Order Again CTA cleanly above Navbar */}
          <div className="fixed left-1/2 -translate-x-1/2 bottom-[calc(76px+env(safe-area-inset-bottom))] w-[min(356px,calc(100vw-32px))] z-[295]">
            <button
              type="button"
              onClick={handleOrderAgain}
              className="w-full h-[54px] rounded-[12px] bg-[#c31c1a] text-white font-[family-name:var(--font-body)] font-medium text-[16px] tracking-[-0.03em] flex items-center justify-center border-0 cursor-pointer shadow-[0_8px_20px_rgba(195,28,26,0.28)] active:scale-[0.99] transition-transform"
            >
              Order Again
            </button>
          </div>
        </>
      )}
    </div>
  );
}
