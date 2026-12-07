import React, { useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Package } from 'lucide-react';
import { publicSupabase, customerSupabase } from '../../lib/supabase';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { queryKeys } from '../../lib/queryClient';
import { useSEO } from '../../hooks/useSEO';
import { readSavedOrderTrackingContext } from '../../lib/checkoutUtils';
import {
  DELIVERY_PIN_ENABLED,
  findMockOrderById,
  formatOrderLocationLabel,
  formatOrderTime,
  getAssignedRiderName,
  getOrderStatusMeta,
  getTimelineStepIndex,
  shouldUseMockOrderFallbacks,
} from '../../lib/orderDisplay';

const TIMELINE_LABELS = [
  'Order Confirmed',
  'Order Packaged',
  'Out for Delivery',
  'Order Delivered',
];

function getSavedGuestContact() {
  return readSavedOrderTrackingContext().contact || '';
}

export default function TrackOrder() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { customer } = useCustomerAuth();
  const cleanOrderId = decodeURIComponent(orderId || '').trim().toUpperCase();

  useSEO({
    title: `Track ${cleanOrderId || 'Order'} – Smokeyhut Delight`,
    description: 'Live order timeline, product itinerary, and delivery confirmation PIN.',
    path: `/orders/${cleanOrderId}/track`,
  });

  const { data: liveOrder, isLoading, error } = useQuery({
    queryKey: queryKeys.orderTracking(cleanOrderId || 'unknown'),
    enabled: Boolean(cleanOrderId) && !cleanOrderId.startsWith('SHD-1116') && !cleanOrderId.startsWith('SHD-1115'),
    queryFn: async () => {
      const contact = customer?.phone || customer?.email || getSavedGuestContact();
      const client = customer?.id ? customerSupabase : publicSupabase;
      const { data, error: rpcErr } = await client.rpc('get_order_tracking', {
        p_order_id: cleanOrderId,
        p_phone_or_email: contact || null,
      });
      if (rpcErr) throw rpcErr;
      return data;
    },
    staleTime: 15 * 1000,
    retry: 1,
  });

  const mockOrder = useMemo(
    () => (shouldUseMockOrderFallbacks() ? findMockOrderById(cleanOrderId) : null),
    [cleanOrderId],
  );
  const order = liveOrder || mockOrder;

  useEffect(() => {
    if (!order?.id || order.is_mock) return undefined;
    const invalidateTracking = () => {
      qc.invalidateQueries({ queryKey: queryKeys.orderTracking(cleanOrderId) });
      qc.invalidateQueries({ queryKey: ['storefront', 'orders-list'] });
    };
    const ch = publicSupabase
      .channel(`customer:order:${order.id}`)
      .on('broadcast', { event: '*' }, invalidateTracking)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${order.id}`,
        },
        invalidateTracking,
      )
      .subscribe();
    return () => {
      publicSupabase.removeChannel(ch);
    };
  }, [order?.id, order?.is_mock, cleanOrderId, qc]);

  const statusMeta = getOrderStatusMeta(order);
  const stepIdx = getTimelineStepIndex(order);
  const items = Array.isArray(order?.order_items) ? order.order_items : [];
  const riderName = getAssignedRiderName(order);

  const stageTimestamps = useMemo(() => {
    const baseMs = order?.created_at ? new Date(order.created_at).getTime() : NaN;
    return TIMELINE_LABELS.map((_, idx) => {
      if (!Number.isNaN(baseMs)) {
        return formatOrderTime(new Date(baseMs + idx * 15 * 60 * 1000).toISOString());
      }
      return '—';
    });
  }, [order]);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(`/orders/${encodeURIComponent(cleanOrderId)}`);
    }
  };

  return (
    <div className="smh-sticky-parent bg-white min-h-dvh mx-[20px] pt-0 pb-[calc(108px+env(safe-area-inset-bottom))] flex flex-col gap-[20px] font-[family-name:var(--font-body)]">
      {/* Sticky Header: Back + Order ID + Track Order Heading */}
      <div className="smh-sticky-header">
        <div className="smh-sticky-header-inner flex flex-col gap-[12px]">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleBack}
              className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
              aria-label="Go back"
            >
              <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
            </button>

            <span className="rounded-full bg-[#f9efef] text-[#c31c1a] px-[14px] py-[8px] text-[12px] font-semibold">
              {order?.id || cleanOrderId}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <h1 className="font-[family-name:var(--font-heading)] font-bold text-[24px] leading-[1.15] tracking-[-0.03em] text-[#1c1917] m-0">
              Track Order
            </h1>
            {order && (
              <span className={`h-[26px] px-[12px] rounded-full text-[11px] font-semibold inline-flex items-center ${statusMeta.pillClass}`}>
                {statusMeta.label}
              </span>
            )}
          </div>
        </div>
      </div>

      {isLoading && (
        <div className="rounded-[8px] bg-[#fafaf9] p-6 text-center text-[14px] text-[#57534e]">
          Loading live tracking…
        </div>
      )}

      {error && !order && (
        <div className="rounded-[8px] bg-[#FFE7E1] p-4 text-[13px] text-[#C31C1A]">
          {error.message}
        </div>
      )}

      {order && (
        <>
          {/* 1. Delivery Confirmation PIN */}
          {DELIVERY_PIN_ENABLED &&
            order.delivery_pin &&
            String(order.delivery_zone || '').toLowerCase() !== 'store pickup' &&
            !['delivered', 'cancelled'].includes(String(order.status || '').toLowerCase()) &&
            String(order.fulfillment_status || '').toLowerCase() !== 'delivered' && (
              <section
                aria-label="Delivery Confirmation PIN"
                className="m-0 rounded-[12px] bg-[#fff7ed] border border-[#fed7aa] px-[16px] py-[14px] flex items-center justify-between gap-[12px]"
              >
                <div className="flex flex-col gap-[3px] min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#9a3412]">
                    Delivery Confirmation PIN
                  </span>
                  <p className="text-[12px] leading-[1.35] text-[#7c2d12] m-0">
                    Share this 4-digit PIN with your rider only when your order arrives.
                  </p>
                </div>
                <span className="font-[family-name:var(--font-heading)] font-extrabold text-[24px] tracking-[0.16em] text-[#c31c1a] bg-white border border-[#fed7aa] rounded-[10px] px-[12px] py-[6px] shrink-0">
                  {order.delivery_pin}
                </span>
              </section>
            )}

          {/* 2. Order Timeline */}
          <section className="flex flex-col gap-[10px]" aria-label="Order timeline">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[16px] leading-[1.2] tracking-[-0.02em] text-[#1c1917] m-0">
              Order Timeline
            </h2>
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
            </div>
          </section>

          {/* 3. Product Itinerary */}
          <section className="flex flex-col gap-[10px]" aria-label="Product itinerary">
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[16px] leading-[1.2] tracking-[-0.02em] text-[#1c1917] m-0">
              Product Itinerary
            </h2>
            <div className="rounded-[8px] bg-[#fafaf9] p-[14px] flex items-start gap-[10px]">
              <MapPin size={18} className="text-[#c31c1a] shrink-0 mt-[2px]" aria-hidden="true" />
              <div className="min-w-0 flex flex-col gap-[2px]">
                <span className="text-[13px] font-semibold text-[#1c1917]">
                  {formatOrderLocationLabel(order)}
                </span>
                <span className="text-[12px] text-[#57534e]">
                  {order.delivery_address || 'Delivery address confirmed'}
                </span>
                {riderName && (
                  <span className="text-[12px] font-medium text-[#15803d] mt-[2px]">
                    Assigned Rider: {riderName}
                  </span>
                )}
              </div>
            </div>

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
                    <span className="text-[14px] font-medium text-[#292524]">
                      {it.name}
                    </span>
                    {it.variant_label && (
                      <span className="text-[12px] text-[#78716c]">{it.variant_label}</span>
                    )}
                  </div>
                  <Package size={16} className="text-[#a8a29e] shrink-0" aria-hidden="true" />
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
