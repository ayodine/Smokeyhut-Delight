import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Check,
  ChevronDown,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { publicSupabase, customerSupabase } from '../../lib/supabase';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useCart } from '../../context/CartContext';
import { useSEO } from '../../hooks/useSEO';
import {
  readSavedOrderTrackingContext,
  saveLastOrderForTracking,
} from '../../lib/checkoutUtils';
import {
  normalizeNigerianPhone,
  readCustomerProfile,
  writeCustomerProfile,
} from '../../lib/onboardingProfile';
import {
  fmtNaira,
  fmtNairaDec,
  formatOrderHistoryTimestamp,
  formatOrderLocationLabel,
  getOrderMonthGroup,
  getOrderStatusMeta,
  getStoredDeliveryState,
  getUnitSuffix,
  MOCK_CART_ITEMS,
  MOCK_ORDER_HISTORY,
  shouldUseMockOrderFallbacks,
} from '../../lib/orderDisplay';

const DATE_PRESETS = [
  { key: 'all', label: 'Date range' },
  { key: 'today', label: 'Today' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
];

const STATUS_PRESETS = [
  { key: 'all', label: 'Status' },
  { key: 'in_transit', label: 'In-Transit' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'rescheduled', label: 'Re-Scheduled' },
  { key: 'failed', label: 'Failed Payment' },
];

export default function Orders() {
  useSEO({
    title: 'Orders – Smokeyhut Delight',
    description: 'Manage your Smokeyhut Delight carts, track live orders, and view order history.',
    path: '/orders',
  });

  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const ch = publicSupabase
      .channel('storefront_orders_list_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        qc.invalidateQueries({ queryKey: ['storefront', 'orders-list'] });
      })
      .subscribe();
    return () => {
      publicSupabase.removeChannel(ch);
    };
  }, [qc]);
  const { customer } = useCustomerAuth();
  const { items: cartItems, addItem, updateQty, removeItem } = useCart();

  const highlightedOrderId = String(searchParams.get('order') || '').trim().toUpperCase();
  const activeTab = searchParams.get('tab') === 'carts' && !highlightedOrderId ? 'carts' : 'history';
  const [dateFilter, setDateFilter] = useState('all');
  const [filterNow, setFilterNow] = useState(() => Date.now());
  const [statusFilter, setStatusFilter] = useState('all');
  const [filterModalType, setFilterModalType] = useState(null);
  const [pendingFilterValue, setPendingFilterValue] = useState('all');
  const [mockCart, setMockCart] = useState(() => MOCK_CART_ITEMS);
  const [lookupNonce, setLookupNonce] = useState(0);
  const [lookupContact, setLookupContact] = useState(() => {
    const ctx = readSavedOrderTrackingContext();
    return ctx.phone || ctx.email || '';
  });
  const [lookupOrderId, setLookupOrderId] = useState(highlightedOrderId);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');

  const deliveryState = getStoredDeliveryState();
  const useMockFallbacks = shouldUseMockOrderFallbacks();
  const usingLiveCart = (cartItems || []).length > 0;
  const activeCartItems = usingLiveCart ? cartItems : (useMockFallbacks ? mockCart : []);
  const cartSubtotal = useMemo(
    () => activeCartItems.reduce((sum, i) => sum + Number(i.price || 0) * Number(i.qty || 1), 0),
    [activeCartItems]
  );
  const totalUnitCount = useMemo(
    () => activeCartItems.reduce((sum, i) => sum + Math.max(1, Number(i.qty || 1)), 0),
    [activeCartItems]
  );
  const deliveryFee = activeCartItems.length > 0 ? deliveryState.fee : 0;
  const grandTotal = cartSubtotal + deliveryFee;

  const savedTrackingCtx = useMemo(
    () => readSavedOrderTrackingContext(),
    [lookupNonce] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const queryPhone = customer?.phone || savedTrackingCtx.phone || null;
  const queryEmail = customer?.email || savedTrackingCtx.email || null;
  const queryOrderIds = useMemo(() => {
    const list = [...savedTrackingCtx.orderIds];
    if (highlightedOrderId && !list.includes(highlightedOrderId)) {
      list.unshift(highlightedOrderId);
    }
    return list;
  }, [savedTrackingCtx.orderIds, highlightedOrderId]);

  // Load customer orders by authenticated user_id, phone, email, or saved device order IDs
  const { data: recentOrders = [], isLoading: loadingOrders } = useQuery({
    queryKey: [
      'storefront',
      'orders-list',
      customer?.id || 'guest',
      queryPhone || '',
      queryEmail || '',
      queryOrderIds.join(','),
      lookupNonce,
    ],
    queryFn: async () => {
      const client = customer?.id ? customerSupabase : publicSupabase;
      const hasContact = Boolean(customer?.id || queryPhone || queryEmail);
      if (hasContact) {
        const { data, error } = await client.rpc('get_customer_orders', {
          p_phone: queryPhone,
          p_email: queryEmail,
          p_order_ids: queryOrderIds.length > 0 ? queryOrderIds : null,
        });
        if (!error && Array.isArray(data)) {
          return data;
        }
      }

      const fallbackOrderId = highlightedOrderId || savedTrackingCtx.lastOrderId;
      const fallbackContact = queryPhone || queryEmail || savedTrackingCtx.contact;
      if (fallbackOrderId && (customer?.id || fallbackContact)) {
        const { data, error } = await client.rpc('get_order_tracking', {
          p_order_id: fallbackOrderId,
          p_phone_or_email: fallbackContact || null,
        });
        if (!error && data?.id) return [data];
      }
      return [];
    },
    placeholderData: [],
    staleTime: 30 * 1000,
  });

  const handleFindMyOrders = async (e) => {
    e.preventDefault();
    const rawContact = String(lookupContact || '').trim();
    const rawOrderId = String(lookupOrderId || '').trim().toUpperCase();
    if (!rawContact) {
      setLookupError('Enter the phone number or email address used for your order.');
      return;
    }

    const isEmail = rawContact.includes('@');
    const normalizedPhone = isEmail ? '' : normalizeNigerianPhone(rawContact);
    if (!isEmail && normalizedPhone.length < 7) {
      setLookupError('Please enter a valid 11-digit phone number or email address.');
      return;
    }

    setLookupBusy(true);
    setLookupError('');
    try {
      const client = customer?.id ? customerSupabase : publicSupabase;
      if (rawOrderId) {
        const { data: singleOrder, error: trackErr } = await client.rpc('get_order_tracking', {
          p_order_id: rawOrderId,
          p_phone_or_email: isEmail ? rawContact : normalizedPhone,
        });
        if (trackErr) {
          setLookupError(trackErr.message || 'Could not find that order with the contact provided.');
          return;
        }
        if (singleOrder?.id) {
          saveLastOrderForTracking({
            orderId: singleOrder.id,
            phone: singleOrder.customer_phone || normalizedPhone,
            email: singleOrder.customer_email || (isEmail ? rawContact : ''),
            total: singleOrder.total || 0,
          });
        }
      }

      const { data: listData, error: listErr } = await client.rpc('get_customer_orders', {
        p_phone: isEmail ? null : normalizedPhone,
        p_email: isEmail ? rawContact : null,
        p_order_ids: rawOrderId ? [rawOrderId] : null,
      });

      if (listErr) {
        setLookupError(listErr.message || 'Unable to load your orders right now.');
        return;
      }

      if (!Array.isArray(listData) || listData.length === 0) {
        setLookupError('No orders matched that phone number or email address.');
        return;
      }

      const first = listData[0];
      const existingProfile = readCustomerProfile();
      writeCustomerProfile({
        ...(existingProfile || {}),
        phone: existingProfile?.phone || first.customer_phone || normalizedPhone || '',
        email: existingProfile?.email || first.customer_email || (isEmail ? rawContact : ''),
      });
      saveLastOrderForTracking({
        orderId: first.id,
        phone: first.customer_phone || normalizedPhone || '',
        email: first.customer_email || (isEmail ? rawContact : ''),
        total: first.total || 0,
      });
      setLookupNonce((n) => n + 1);
    } catch (err) {
      setLookupError(err?.message || 'Unable to find orders right now.');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleTabChange = (nextTab) => {
    setSearchParams({ tab: nextTab });
  };

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const handleCartQtyChange = (item, delta) => {
    const nextQty = Math.max(0, Number(item.qty || 1) + delta);
    if (usingLiveCart) {
      updateQty?.(item.id, nextQty);
      return;
    }
    setMockCart((prev) =>
      nextQty < 1
        ? prev.filter((i) => String(i.id) !== String(item.id))
        : prev.map((i) => (String(i.id) === String(item.id) ? { ...i, qty: nextQty } : i))
    );
  };

  const handleCartRemove = (itemId) => {
    if (usingLiveCart) {
      removeItem?.(itemId);
      return;
    }
    setMockCart((prev) => prev.filter((i) => String(i.id) !== String(itemId)));
  };

  const handleCheckoutAll = () => {
    if (!usingLiveCart && activeCartItems.length > 0) {
      activeCartItems.forEach((item) => addItem?.(item));
    }
    navigate('/checkout');
  };

  const openFilterModal = (type) => {
    setPendingFilterValue(type === 'date' ? dateFilter : statusFilter);
    setFilterModalType(type);
  };

  const applyFilterModal = () => {
    if (filterModalType === 'date') {
      setFilterNow(Date.now());
      setDateFilter(pendingFilterValue);
    } else if (filterModalType === 'status') {
      setStatusFilter(pendingFilterValue);
    }
    setFilterModalType(null);
  };

  const resetFilterModal = () => {
    if (filterModalType === 'date') {
      setDateFilter('all');
    } else if (filterModalType === 'status') {
      setStatusFilter('all');
    }
    setFilterModalType(null);
  };

  // Only use mock order history in dev/preview mode; production shows clean empty state
  const populatedOrders = recentOrders.length > 0 ? recentOrders : (useMockFallbacks ? MOCK_ORDER_HISTORY : []);

  const filteredOrders = useMemo(() => {
    return populatedOrders.filter((o) => {
      if (statusFilter !== 'all' && getOrderStatusMeta(o).key !== statusFilter) {
        return false;
      }
      if (dateFilter !== 'all' && o.created_at) {
        const ts = new Date(o.created_at).getTime();
        if (!Number.isNaN(ts)) {
          const days = Math.abs(filterNow - ts) / (1000 * 60 * 60 * 24);
          if (dateFilter === 'today' && days > 1) return false;
          if (dateFilter === '7d' && days > 7) return false;
          if (dateFilter === '30d' && days > 30) return false;
        }
      }
      return true;
    });
  }, [populatedOrders, statusFilter, dateFilter, filterNow]);

  const groupedOrderSections = useMemo(() => {
    const groups = [];
    const byKey = new Map();
    const now = new Date();
    for (const order of filteredOrders) {
      const { key, label } = getOrderMonthGroup(order.created_at, now);
      let section = byKey.get(key);
      if (!section) {
        section = { key, label, orders: [] };
        byKey.set(key, section);
        groups.push(section);
      }
      section.orders.push(order);
    }
    return groups;
  }, [filteredOrders]);

  const trackTargetOrder = useMemo(() => {
    const ongoing = populatedOrders.find((o) => {
      const s = String(o.status || '').toLowerCase();
      return s !== 'delivered' && s !== 'cancelled';
    });
    return ongoing || populatedOrders[0] || null;
  }, [populatedOrders]);

  const activeDateLabel = DATE_PRESETS.find((p) => p.key === dateFilter)?.label || 'Date range';
  const activeStatusLabel = STATUS_PRESETS.find((p) => p.key === statusFilter)?.label || 'Status';

  return (
    <div className="fig86-orders-page bg-white h-dvh overflow-hidden px-[20px] pt-[max(16px,env(safe-area-inset-top))] flex flex-col font-[family-name:var(--font-body)]">
      {/* Fixed Top Chrome: Back + Orders Heading + Segmented Tabs + History Filters */}
      <div className="shrink-0 flex flex-col gap-[16px] pb-[12px] border-b border-[#f5f5f4] bg-white z-20">
        {/* Top Back Button (Figma 86:9754) */}
        <button
          type="button"
          onClick={handleBack}
          className="w-[40px] h-[40px] rounded-full bg-[#f5f5f4] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
          aria-label="Go back"
        >
          <img src="/figma-home/cat-back-arrow.svg" width="24" height="24" alt="" aria-hidden="true" />
        </button>

        {/* Title + Segmented Pill Switcher (Figma 86:9759) */}
        <div className="flex flex-col gap-[16px]">
          <h1 className="font-[family-name:var(--font-heading)] font-bold text-[24px] leading-[34px] tracking-[-0.0417em] text-[#1c1917] m-0">
            Orders
          </h1>

          <div
            className="w-full rounded-full bg-[#f9efef] p-[4px] flex items-center gap-[5px]"
            role="tablist"
            aria-label="Orders views"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'carts'}
              onClick={() => handleTabChange('carts')}
              className={`flex-1 h-[42px] rounded-full text-[15px] font-medium tracking-[-0.02em] border-0 cursor-pointer transition-all duration-200 active:scale-[0.98] ${
                activeTab === 'carts'
                  ? 'bg-[#c31c1a] text-white shadow-[0_2px_8px_rgba(195,28,26,0.22)]'
                  : 'bg-transparent text-[#676767]'
              }`}
            >
              My Carts ({activeCartItems.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'history'}
              onClick={() => handleTabChange('history')}
              className={`flex-1 h-[42px] rounded-full text-[15px] font-medium tracking-[-0.02em] border-0 cursor-pointer transition-all duration-200 active:scale-[0.98] ${
                activeTab === 'history'
                  ? 'bg-[#c31c1a] text-white shadow-[0_2px_8px_rgba(195,28,26,0.22)]'
                  : 'bg-transparent text-[#676767]'
              }`}
            >
              Order History
            </button>
          </div>
        </div>

        {/* Fixed Filter Pills Row on Order History tab */}
        {activeTab === 'history' && (
          <div className="flex items-center gap-[8px] flex-wrap">
            <button
              type="button"
              onClick={() => openFilterModal('date')}
              className="h-[36px] px-[14px] rounded-full bg-[#c31c1a] text-white text-[12px] font-medium inline-flex items-center gap-[6px] border-0 cursor-pointer active:scale-[0.97] transition-all duration-150"
            >
              <Calendar size={14} aria-hidden="true" />
              <span>{activeDateLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => openFilterModal('status')}
              className={`h-[36px] px-[14px] rounded-full text-[12px] font-medium inline-flex items-center gap-[6px] border-0 cursor-pointer active:scale-[0.97] transition-all duration-150 ${
                statusFilter !== 'all'
                  ? 'bg-[#c31c1a] text-white'
                  : 'bg-[#f5f5f4] text-[#44403c]'
              }`}
            >
              <span>{activeStatusLabel}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Listing Region ONLY */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto overscroll-y-contain pt-[16px] ${
          activeTab === 'carts' && activeCartItems.length > 0
            ? 'pb-[calc(164px+env(safe-area-inset-bottom))]'
            : 'pb-[calc(104px+env(safe-area-inset-bottom))]'
        }`}
      >
        {/* TAB 1: MY CARTS (Figma 86:9752) */}
        {activeTab === 'carts' && (
          <div key="tab-carts" className="smh-tab-panel flex flex-col gap-[20px]">
          {activeCartItems.length === 0 ? (
            <div className="rounded-[8px] bg-[#fafaf9] p-[24px] flex flex-col items-center text-center gap-[12px]">
              <div className="w-[48px] h-[48px] rounded-full bg-[#f5f5f4] flex items-center justify-center text-[#78716c]">
                <ShoppingBag size={22} aria-hidden="true" />
              </div>
              <p className="m-0 text-[15px] font-medium text-[#1c1917]">No items in your cart yet</p>
              <p className="m-0 text-[13px] text-[#57534e]">
                Explore our firewood-grilled guinea fowl, bowls, and packs to start an order.
              </p>
              <Link
                to="/menu"
                className="mt-1 h-[44px] px-[24px] rounded-[8px] bg-[#c31c1a] text-white text-[14px] font-medium inline-flex items-center justify-center no-underline"
              >
                Browse Menu
              </Link>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-[16px]">
                {activeCartItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-[8px] bg-[#fafaf9] p-[16px] flex flex-col gap-[12px]"
                  >
                    <div className="flex items-start justify-between gap-[12px]">
                      <div className="flex items-center gap-[12px] min-w-0 flex-1">
                        <img
                          src={item.image || '/figma-home/cat-guinea-fowl-new.png'}
                          alt={item.name}
                          className="w-[68px] h-[68px] rounded-[4px] object-cover shrink-0 bg-[#f5f5f4]"
                        />
                        <div className="min-w-0 flex flex-col gap-[4px]">
                          <span className="text-[15px] font-medium leading-[1.25] tracking-[-0.02em] text-[#1c1917] line-clamp-2">
                            {item.name}
                          </span>
                          <span className="text-[13px] text-[#57534e]">
                            {fmtNaira(item.price)} / {getUnitSuffix(item)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-[6px] shrink-0">
                        <div className="h-[32px] rounded-full bg-[#f5f5f4] px-2 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCartQtyChange(item, -1)}
                            aria-label={`Decrease ${item.name}`}
                            className="w-5 h-5 border-0 bg-transparent inline-flex items-center justify-center text-[#1c1917] cursor-pointer"
                          >
                            <Minus size={12} strokeWidth={2.2} />
                          </button>
                          <span className="text-[13px] font-semibold text-[#1c1917] min-w-[12px] text-center">
                            {item.qty || 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCartQtyChange(item, 1)}
                            aria-label={`Increase ${item.name}`}
                            className="w-5 h-5 border-0 bg-transparent inline-flex items-center justify-center text-[#1c1917] cursor-pointer"
                          >
                            <Plus size={12} strokeWidth={2.2} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCartRemove(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="w-[34px] h-[34px] rounded-full bg-[#ffefe9] text-[#c31c1a] inline-flex items-center justify-center border-0 cursor-pointer shrink-0"
                        >
                          <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Totals Summary Card */}
              <div className="rounded-[8px] bg-[#fafaf9] p-[16px] flex flex-col gap-[12px]">
                <div className="flex items-center justify-between text-[15px]">
                  <span className="text-[#44403c]">Subtotal ({totalUnitCount} item)</span>
                  <span className="font-medium text-[#1c1917]">{fmtNairaDec(cartSubtotal)}</span>
                </div>
                <div className="flex items-center justify-between text-[15px]">
                  <span className="text-[#44403c]">Delivery Fee</span>
                  <span className="font-medium text-[#1c1917]">{fmtNaira(deliveryFee)}</span>
                </div>
                <div className="flex items-center justify-between text-[16px] font-semibold text-[#1c1917]">
                  <span>Total</span>
                  <span>{fmtNairaDec(grandTotal)}</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: ORDER HISTORY (Figma 87:9954) */}
      {activeTab === 'history' && (
        <div key="tab-history" className="smh-tab-panel flex flex-col gap-[16px]">
          {loadingOrders && (
            <div className="rounded-[8px] bg-[#fafaf9] p-6 text-center text-[14px] text-[#57534e]">
              Loading your orders…
            </div>
          )}

          {!loadingOrders && groupedOrderSections.length > 0 && (
            <div className="flex flex-col gap-[32px]">
              {groupedOrderSections.map((section) => (
                <section key={section.key} className="p-0 m-0 flex flex-col gap-[10px]">
                  <h2 className="font-[family-name:var(--font-heading)] font-bold text-[15px] leading-[1.2] tracking-[-0.02em] text-[#1c1917] m-0">
                    {section.label}
                  </h2>
                  <div className="flex flex-col">
                    {section.orders.map((order, idx) => {
                      const statusMeta = getOrderStatusMeta(order);
                      const firstItem = order.order_items?.[0];
                      const itemTitle = firstItem?.name || 'Smokeyhut Order';
                      const rowTitle = `${order.id} • ${itemTitle}`;
                      const thumb = firstItem?.image || '/figma-home/cat-guinea-fowl-new.png';
                      const isLast = idx === section.orders.length - 1;
                      return (
                        <Link
                          key={order.id}
                          to={`/orders/${order.id}`}
                          className={`py-[14px] flex items-center justify-between gap-[12px] no-underline ${
                            isLast ? '' : 'border-b border-[#e7e5e4]'
                          }`}
                        >
                          <div className="flex items-center gap-[12px] min-w-0 flex-1">
                            <img
                              src={thumb}
                              alt={itemTitle}
                              className="w-[64px] h-[64px] rounded-[8px] object-cover shrink-0 bg-[#f5f5f4]"
                            />
                            <div className="min-w-0 flex-1 flex flex-col gap-[4px]">
                              <span className="text-[14px] font-medium text-[#1c1917] truncate">
                                {rowTitle}
                              </span>
                              <span className="text-[13px] text-[#57534e] truncate">
                                {formatOrderLocationLabel(order)}
                              </span>
                              <span className="text-[11px] text-[#57534e] truncate">
                                {formatOrderHistoryTimestamp(order.created_at)}
                                <span className="mx-[5px] text-[#a8a29e]">|</span>
                                <span className={`font-medium ${statusMeta.inlineTextClass}`}>
                                  {statusMeta.label}
                                </span>
                              </span>
                            </div>
                          </div>

                          <span
                            className="w-[28px] h-[28px] rounded-full border border-[#44403c] inline-flex items-center justify-center shrink-0"
                            aria-hidden="true"
                          >
                            <img
                              src="/figma-home/cat-circle-chevron.svg"
                              width="18"
                              height="18"
                              alt=""
                              className="-rotate-90"
                            />
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}

          {!loadingOrders && filteredOrders.length === 0 && (
            <div className="rounded-[16px] bg-[#fafaf9] border border-[#f0efed] px-[20px] py-[28px] flex flex-col items-center text-center gap-[16px]">
              <div className="w-[48px] h-[48px] rounded-full bg-white border border-[#f0efed] flex items-center justify-center text-[#c31c1a]">
                <ShoppingBag size={22} aria-hidden="true" />
              </div>

              <div className="flex flex-col gap-[6px] max-w-[310px]">
                <h2 className="m-0 font-[family-name:var(--font-heading)] text-[18px] font-bold leading-[1.25] tracking-[-0.03em] text-[#1c1917]">
                  {populatedOrders.length === 0
                    ? 'No orders yet'
                    : 'No matching orders found'}
                </h2>
                {populatedOrders.length === 0 && (
                  <p className="m-0 text-[14px] leading-[1.45] text-[#57534e]">
                    Already placed an order? Enter the phone number or email used at checkout to load your order history.
                  </p>
                )}
              </div>

              {populatedOrders.length === 0 ? (
                <form
                  onSubmit={handleFindMyOrders}
                  className="w-full max-w-[340px] flex flex-col gap-[10px] text-left"
                >
                  <input
                    type="text"
                    value={lookupContact}
                    onChange={(e) => setLookupContact(e.target.value)}
                    placeholder="Phone number or email"
                    aria-label="Phone number or email"
                    className="w-full h-[50px] px-[14px] rounded-[10px] border border-[#e7e5e4] bg-white text-[15px] text-[#1c1917] placeholder:text-[#a8a29e] focus:border-[#c31c1a] outline-none box-border"
                  />
                  <input
                    type="text"
                    value={lookupOrderId}
                    onChange={(e) => setLookupOrderId(e.target.value)}
                    placeholder="Order ID (optional, e.g. SHD-13133)"
                    aria-label="Order ID (optional)"
                    className="w-full h-[50px] px-[14px] rounded-[10px] border border-[#e7e5e4] bg-white text-[15px] text-[#1c1917] placeholder:normal-case placeholder:text-[#a8a29e] uppercase focus:border-[#c31c1a] outline-none box-border"
                  />
                  {lookupError && (
                    <p className="m-0 text-[13px] text-[#c31c1a] font-medium">
                      {lookupError}
                    </p>
                  )}
                  <div className="flex items-center gap-[10px] pt-[4px]">
                    <button
                      type="submit"
                      disabled={lookupBusy}
                      className="flex-1 h-[48px] px-[16px] rounded-[10px] bg-[#c31c1a] text-white text-[15px] font-semibold border-0 cursor-pointer disabled:opacity-60"
                    >
                      {lookupBusy ? 'Finding…' : 'Find Orders'}
                    </button>
                    <Link
                      to="/menu"
                      className="flex-1 h-[48px] px-[16px] rounded-[10px] bg-white border border-[#e7e5e4] text-[#1c1917] text-[15px] font-semibold inline-flex items-center justify-center no-underline box-border"
                    >
                      Browse Menu
                    </Link>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDateFilter('all');
                    setStatusFilter('all');
                  }}
                  className="h-[44px] px-[20px] rounded-[10px] bg-[#1c1917] text-white text-[14px] font-semibold border-0 cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          )}
        </div>
      )}
      </div>

      {/* Floating Bottom Checkout CTA cleanly above Navbar */}
      {activeTab === 'carts' && activeCartItems.length > 0 && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-[calc(76px+env(safe-area-inset-bottom))] w-[min(356px,calc(100vw-32px))] z-[295]">
          <button
            type="button"
            onClick={handleCheckoutAll}
            className="w-full h-[54px] rounded-[12px] bg-[#c31c1a] text-white px-[20px] flex items-center justify-center text-[16px] font-medium tracking-[-0.03em] border-0 cursor-pointer shadow-[0_8px_20px_rgba(195,28,26,0.28)] active:scale-[0.99] transition-transform"
          >
            <span>Checkout</span>
          </button>
        </div>
      )}

      {/* Pinned Bottom-Sheet Filter Modal Overlay */}
      {filterModalType && (
        <div
          className="fixed inset-0 z-[340] bg-black/50 flex items-end justify-center"
          onClick={() => setFilterModalType(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={filterModalType === 'date' ? 'Filter by Date Range' : 'Filter by Order Status'}
            className="smh-tab-panel w-full max-w-[440px] bg-white rounded-t-[24px] px-[20px] pt-[18px] pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.18)] flex flex-col gap-[16px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-[family-name:var(--font-heading)] font-bold text-[20px] leading-[1.2] tracking-[-0.03em] text-[#1c1917] m-0">
                {filterModalType === 'date' ? 'Filter by Date Range' : 'Filter by Order Status'}
              </h2>
              <button
                type="button"
                onClick={() => setFilterModalType(null)}
                aria-label="Close filter options"
                className="w-[30px] h-[30px] rounded-full bg-[#f5f5f4] border-0 inline-flex items-center justify-center cursor-pointer text-[#313131]"
              >
                <X size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col">
              {(filterModalType === 'date' ? DATE_PRESETS : STATUS_PRESETS).map((option, idx, arr) => {
                const selected = pendingFilterValue === option.key;
                const isLast = idx === arr.length - 1;
                const displayLabel =
                  option.key === 'all'
                    ? filterModalType === 'date'
                      ? 'All Dates'
                      : 'All Status'
                    : option.key === 'in_transit'
                      ? 'In-transit'
                      : option.label;
                return (
                  <button
                    key={option.key}
                    type="button"
                    role="checkbox"
                    aria-checked={selected}
                    onClick={() => setPendingFilterValue(option.key)}
                    className={`w-full bg-transparent border-0 py-[14px] px-0 flex items-center justify-between text-left cursor-pointer ${
                      isLast ? '' : 'border-b border-[#e7e5e4]'
                    }`}
                  >
                    <span className="font-[family-name:var(--font-body)] font-medium text-[17px] leading-[1.3] tracking-[-0.02em] text-[#313131]">
                      {displayLabel}
                    </span>
                    <span
                      className={`w-[18px] h-[18px] rounded-[5px] border-[1.2px] inline-flex items-center justify-center shrink-0 transition-colors ${
                        selected
                          ? 'border-[#c31c1a] bg-[#c31c1a] text-white'
                          : 'border-[#78716c] bg-white'
                      }`}
                    >
                      {selected && <Check size={12} strokeWidth={2.5} aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-[8px] h-[48px] pt-1">
              <button
                type="button"
                onClick={resetFilterModal}
                className="w-[124px] h-[48px] rounded-[8px] border-[0.85px] border-[#c31c1a] bg-white text-[#313131] font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.03em] cursor-pointer shrink-0"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={applyFilterModal}
                className="flex-1 h-[48px] rounded-[8px] bg-[#c31c1a] text-white border-0 font-[family-name:var(--font-body)] font-semibold text-[15px] tracking-[-0.03em] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
