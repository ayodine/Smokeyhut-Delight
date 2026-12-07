import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Search, Loader2, FileText, Plus, Trash2, X, ChevronUp, ChevronDown, Clock, Truck, CheckCircle, XCircle, RefreshCw, RotateCcw, AlertTriangle, Layers, BellRing, Sparkles } from 'lucide-react';
import { SkelTable, SkelKpiGrid } from '../../components/Skeleton';
import Pagination from '../../components/Pagination';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useOutletContext } from 'react-router-dom';
import { fetchFlatAreas } from '../../lib/deliveryMatcher';
import CustomSelect from '../../components/CustomSelect';
import BulkActionBar from '../../components/BulkActionBar';
import DashCalendar from '../../components/DashCalendar';
import ConfirmModal from '../../components/ConfirmModal';
import { parseOrderAttribution } from '../../lib/attribution';
import {
  deriveAdminPreorderInfo,
  matchesAdminPreorderFilter,
  validatePreorderDeliveryDate,
  formatReleaseDate,
  PREORDER_ADMIN_FILTERS,
  PREORDER_STATUS_OPTIONS,
} from '../../lib/preorderUtils';

const fmt = (n) => '₦' + Number(n).toLocaleString();
const statuses = ['all', 'pending_payment', 'pending', 'processing', 'shipped', 'delivered', 'cancelled', 'rescheduled'];

const PERIODS = [
  { label: 'Today',      value: 'today' },
  { label: 'This Week',  value: 'week' },
  { label: 'This Month', value: 'month' },
  { label: 'This Year',  value: 'year' },
  { label: 'All Time',   value: 'all' },
];

function getPeriodParams(key, customDate) {
  const now = new Date();
  if (key === 'today') {
    const d = new Date(now); d.setHours(0, 0, 0, 0); return { start: d.toISOString(), end: null };
  }
  if (key === 'week') {
    const d = new Date(now);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    d.setHours(0, 0, 0, 0);
    return { start: d.toISOString(), end: null };
  }
  if (key === 'month') {
    return { start: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), end: null };
  }
  if (key === 'year') {
    return { start: new Date(now.getFullYear(), 0, 1).toISOString(), end: null };
  }
  if (key === 'all' && customDate && (customDate.start || customDate.end)) {
    const s = customDate.start ? new Date(`${customDate.start}T00:00:00`) : null;
    const e = customDate.end ? new Date(`${customDate.end}T23:59:59.999`) : null;
    return { start: s ? s.toISOString() : null, end: e ? e.toISOString() : null };
  }
  return { start: null, end: null };
}
const CHANNELS = ['WhatsApp', 'Instagram', 'Facebook', 'Offline', 'Walk-in', 'Phone', 'Website'];
const PAYMENT_METHODS = ['cash', 'bank_transfer', 'pos', 'other'];

const getChannel = (notes) => {
  if (!notes) return null;
  const match = notes.match(/^\[via (.+?)\]/);
  return match ? match[1] : null;
};

export const cleanOrderNotes = (notes) => {
  if (!notes || typeof notes !== 'string') return '';
  return notes
    .replace(/^\[via [^\]]+\]\s*/gm, '')
    .replace(/\[Source: [^\]]+\]\s*/g, '')
    .replace(/\[Pre-Order: [^\]]+\]\s*/g, '')
    .replace(/\[Dedicated Dispatch[^\]]*\]\s*/g, '')
    .replace(/\[Scheduled Delivery: [^\]]+\]\s*/g, '')
    .replace(/\[Scheduled Dispatch: [^\]]+\]\s*/g, '')
    .replace(/\[Rescheduled[^\]]*\]\s*/g, '')
    .trim();
};

function generateInvoice(order) {
  const items = order.order_items || [];
  const deliveryFee = order.delivery_fee || 0;
  const couponDiscount = order.coupon_discount || 0;
  let subtotal = items.reduce((s, i) => s + (i.price * i.qty), 0);
  if (!subtotal) subtotal = (order.total || 0) + couponDiscount;
  const dateStr = new Date(order.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' });
  const channel = getChannel(order.notes);
  const notes = cleanOrderNotes(order.notes);

  const logoUrl = window.location.origin + '/logo.svg';

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Receipt ${order.id} — Smokeyhut Delight</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; background: #fff; }
    body { display: flex; justify-content: center; align-items: flex-start; }
    .receipt {
      font-family: 'Courier New', Courier, monospace;
      width: 148mm;
      max-width: 148mm;
      padding: 10mm 12mm 14mm;
      font-size: 12px;
      color: #000;
      background: #fff;
    }
    .center { text-align: center; }
    .logo { width: 36mm; height: auto; display: block; margin: 0 auto 3mm; }
    .brand { font-size: 14px; font-weight: 900; letter-spacing: 0.5px; }
    .brand span { color: #C0201F; }
    .sub { font-size: 9px; color: #555; margin-top: 1mm; }
    .divider { border: none; border-top: 1px dashed #aaa; margin: 3mm 0; }
    .divider-solid { border: none; border-top: 1px solid #000; margin: 3mm 0; }
    .label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.5px; color: #555; }
    .value { font-size: 11px; font-weight: 700; }
    .row { display: flex; justify-content: space-between; margin-bottom: 1.5mm; font-size: 11px; }
    .row.bold { font-weight: 700; }
    .row.total { font-size: 13px; font-weight: 900; border-top: 1px solid #000; padding-top: 2mm; margin-top: 1mm; }
    .item-name { flex: 1; padding-right: 2mm; }
    .item-qty { width: 8mm; text-align: center; }
    .item-price { width: 20mm; text-align: right; }
    .badge { display: inline-block; border: 1px solid #000; padding: 1px 6px; font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; border-radius: 3px; }
    .footer { font-size: 9px; color: #555; text-align: center; line-height: 1.8; margin-top: 4mm; }
    @media print {
      html, body { width: 100%; margin: 0; padding: 0; display: flex; justify-content: center; }
      .receipt { padding: 10mm 12mm 14mm; }
      @page { size: A5 portrait; margin: 0; }
    }
  </style>
</head>
<body>
<div class="receipt">
  <div class="center">
    <img src="${logoUrl}" class="logo" alt="Smokeyhut Delight" onerror="this.style.display='none'" />
    <div class="brand">Smokeyhut <span>Delight</span></div>
    <div class="sub">13 McNeil St, Yaba, Lagos</div>
    <div class="sub">smokeyhutdelight.com</div>
  </div>

  <hr class="divider" />

  <div class="center" style="margin-bottom:2mm">
    <div class="label">Receipt</div>
    <div class="value">${order.id}</div>
    <div class="sub">${dateStr}</div>
  </div>

  <hr class="divider" />

  <div style="margin-bottom:2mm">
    <div class="label">Customer</div>
    <div class="value">${order.customer_name}</div>
    <div class="sub">${order.customer_phone}</div>
    ${order.customer_email ? `<div class="sub">${order.customer_email}</div>` : ''}
  </div>

  <div style="margin-bottom:2mm">
    <div class="label">Delivery Address</div>
    <div style="font-size:10px">${order.delivery_address || '—'}</div>
  </div>

  <div style="margin-bottom:2mm">
    <div class="label">Payment</div>
    <div style="font-size:10px">${(order.payment_method || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}</div>
  </div>

  ${channel ? `<div style="margin-bottom:2mm"><div class="label">Channel</div><div style="font-size:10px">${channel}</div></div>` : ''}

  <hr class="divider-solid" />

  <div class="row bold" style="font-size:9px; text-transform:uppercase; letter-spacing:0.5px; color:#555; margin-bottom:2mm;">
    <span class="item-name">Item</span>
    <span class="item-qty">Qty</span>
    <span class="item-price">Amount</span>
  </div>

  ${items.map(item => `
  <div class="row">
    <span class="item-name">${item.name}</span>
    <span class="item-qty">${item.qty}</span>
    <span class="item-price">₦${(item.price * item.qty).toLocaleString()}</span>
  </div>`).join('')}

  <hr class="divider" />

  <div class="row"><span>Subtotal</span><span>₦${subtotal.toLocaleString()}</span></div>
  <div class="row"><span>Delivery Fee</span><span>${deliveryFee > 0 ? '₦' + deliveryFee.toLocaleString() : 'Free'}</span></div>
  ${order.coupon_code ? `<div class="row" style="color:#16a34a"><span>Promo (${order.coupon_code})</span><span>${couponDiscount > 0 ? `−₦${couponDiscount.toLocaleString()}` : 'Free Item'}</span></div>` : ''}
  ${notes ? `<div style="font-size:9px;color:#555;margin:2mm 0">Notes: ${notes}</div>` : ''}
  <div class="row total"><span>TOTAL PAID</span><span>₦${Number(order.total).toLocaleString()}</span></div>

  <div class="footer">
    <hr class="divider" />
    <p><strong>Thank you for choosing Smokeyhut Delight!</strong></p>
    <p>Smokeyhut04@gmail.com</p>
    <p>This is a computer-generated receipt.</p>
  </div>

  <script>window.onload = () => { window.print(); }</script>
</div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank');
  if (w) { w.addEventListener('load', () => URL.revokeObjectURL(url)); }
}

function getLocalDateStr(dateInput) {
  const d = new Date(dateInput);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
function todayDate() {
  return getLocalDateStr(new Date());
}
function currentTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

const emptyNewOrder = {
  name: '', phone: '', email: '', address: '', store: '',
  channel: 'WhatsApp', payment: 'bank_transfer', notes: '',
  items: [{ product: '', name: '', qty: 1, price: '' }],
  zoneId: '', deliveryFee: 0,
  orderDate: todayDate(), orderTime: currentTime(),
};
export default function Orders() {
  const { user, userRole, userPermissions } = useAuth();
  const { selectedStore } = useOutletContext() || {};
  const { showToast } = useToast();
  const isAdmin = userRole === 'Admin';
  const canCreateOrder = isAdmin || userRole === 'Manager' || (userPermissions || []).includes('Orders:create');
  const canCancelOrder = isAdmin || userRole === 'Manager' || (userPermissions || []).includes('Orders:cancel');
  const canDeleteOrder = isAdmin || userRole === 'Manager' || (userPermissions || []).includes('Orders:delete');
  const canManageOrder = isAdmin || userRole === 'Manager' || (userPermissions || []).includes('Orders:manage');
  const [orders, setOrders] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [statusCounts, setStatusCounts] = useState({ all: 0, pending: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0 });
  const [sourceCounts, setSourceCounts] = useState({ storefront: 0, whatsapp: 0, snapchat: 0, meta: 0 });
  const [expandedCustomerOrderCount, setExpandedCustomerOrderCount] = useState(0);
  const [products, setProducts] = useState([]);
  const [storeList, setStoreList] = useState([]);
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tableLoading, setTableLoading] = useState(false);
  const isFirstMount = useRef(true);
  const [filter, setFilter] = useState('all');
  const [period, setPeriod] = useState('month');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [sortKey, setSortKey] = useState('created_at');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const PER_PAGE = 15;
  const [showNewOrder, setShowNewOrder] = useState(false);
  const [newOrder, setNewOrder] = useState(emptyNewOrder);
  const [savingNew, setSavingNew] = useState(false);

  const [showBulkOrder, setShowBulkOrder] = useState(false);
  const [bulkOrders, setBulkOrders] = useState([{ ...emptyNewOrder }]);
  const [savingBulk, setSavingBulk] = useState(false);
  const [dateFilter, setDateFilter] = useState({ start: null, end: null });
  const [confirmAction, setConfirmAction] = useState(null);
  const [cancelPrompt, setCancelPrompt] = useState(null); // { ids: string[], reason: string, onConfirm: (reason) => void }
  const [sourceFilter, setSourceFilter] = useState('all'); // 'all' | 'storefront' | 'whatsapp'
  const [orderTab, setOrderTab] = useState('all'); // 'all' | 'preorders'
  const [preorderFilter, setPreorderFilter] = useState('all');
  const [allPreorders, setAllPreorders] = useState([]);
  const [newOrderAlert, setNewOrderAlert] = useState(null); // { id, name, total }
  
  // Reschedule Delivery state
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [showReschedulePicker, setShowReschedulePicker] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [rescheduleErr, setRescheduleErr] = useState('');

  const handleSaveReschedule = async (order) => {
    setRescheduleErr('');
    if (!rescheduleDate) {
      setRescheduleErr('Please select a new delivery date.');
      return;
    }
    const todayStr = new Date().toISOString().split('T')[0];
    if (rescheduleDate < todayStr) {
      setRescheduleErr('Delivery date cannot be in the past.');
      return;
    }
    const preInfo = deriveAdminPreorderInfo(order);
    if (preInfo.isPreorder && preInfo.releaseDate) {
      const val = validatePreorderDeliveryDate({
        selectedDate: rescheduleDate,
        releaseDate: preInfo.releaseDate,
        isAdminOverride: true,
      });
      if (!val.valid) {
        setRescheduleErr(val.error);
        return;
      }
    }
    setRescheduling(true);
    try {
      const oldDateFormatted = order.scheduled_delivery_date
        ? new Date(`${order.scheduled_delivery_date}T00:00:00`).toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        : new Date(order.created_at).toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      const newDateFormatted = new Date(`${rescheduleDate}T00:00:00`).toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const adminName = user?.user_metadata?.full_name || user?.email || 'Admin';

      const auditLog = `[Rescheduled] ${oldDateFormatted} → ${newDateFormatted} by ${adminName} at ${timeStr}`;
      const updatedNotes = order.notes ? `${order.notes}\n${auditLog}` : auditLog;

      const existingHistory = Array.isArray(order.scheduling_history) ? order.scheduling_history : [];
      const historyEntry = {
        action: order.scheduled_delivery_date ? 'rescheduled' : 'initial_selection',
        actor: `admin:${adminName}`,
        previous_date: order.scheduled_delivery_date || null,
        new_date: rescheduleDate,
        timestamp: new Date().toISOString(),
      };
      const updatedHistory = [...existingHistory, historyEntry];

      const updatePayload = {
        scheduled_delivery_date: rescheduleDate,
        delivery_status: 'Rescheduled',
        delivery_rescheduled_at: new Date().toISOString(),
        delivery_rescheduled_by: adminName,
        notes: updatedNotes,
        ...(preInfo.isPreorder ? {
          preorder_status: 'date_selected',
          preorder_date_conflict_flagged: false,
          scheduling_history: updatedHistory,
        } : {
          scheduling_history: updatedHistory,
        }),
      };

      const { error } = await supabase.from('orders').update(updatePayload).eq('id', order.id);
      if (error) {
        // Fallback if new pre-order columns are not yet migrated
        const fallbackPayload = {
          scheduled_delivery_date: rescheduleDate,
          delivery_status: 'Rescheduled',
          delivery_rescheduled_at: new Date().toISOString(),
          delivery_rescheduled_by: adminName,
          notes: updatedNotes,
        };
        const { error: fbErr } = await supabase.from('orders').update(fallbackPayload).eq('id', order.id);
        if (fbErr) throw fbErr;
      }

      setOrders(prev => prev.map(o => o.id === order.id ? { ...o, ...updatePayload } : o));
      setAllPreorders(prev => prev.map(o => o.id === order.id ? { ...o, ...updatePayload } : o));
      showToast('Delivery Rescheduled', `Delivery date updated to ${newDateFormatted}`, 'success');
      setShowReschedulePicker(false);
      setRescheduleDate('');
    } catch (err) {
      showToast('Reschedule failed', err.message || 'Failed to update delivery date', 'error');
    } finally {
      setRescheduling(false);
    }
  };
  
  // Auto-clear new order alert after 10 seconds
  useEffect(() => {
    if (!newOrderAlert) return;
    const t = setTimeout(() => setNewOrderAlert(null), 10000);
    return () => clearTimeout(t);
  }, [newOrderAlert]);

  // Bulk action selections state
  const [selectedIds, setSelectedIds] = useState([]);

  // Auto-reset selections when view or filters change
  useEffect(() => {
    setSelectedIds([]);
  }, [filter, sourceFilter, page]);

  const [realtimeStatus] = useState('disabled'); // Realtime disabled in /admin — use Smokey Ops Dashboard for live broadcast
  const [isRinging, setIsRinging] = useState(false);
  const ringTimeoutRef = useRef(null);
  const audioCtxRef = useRef(null);
  const mountedRef = useRef(true);

  // Create (or reuse) a single AudioContext and keep it alive
  const getAudioCtx = useCallback(() => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioCtxRef.current;
  }, []);

  // Play the original 5-second melodic chime using Web Audio API
  const playChime = useCallback(async () => {
    try {
      const ctx = getAudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      // Trigger red ringing visual state for the duration of the 5-second chime
      setIsRinging(true);
      if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = setTimeout(() => {
        setIsRinging(false);
      }, 5000);

      const compressor = ctx.createDynamicsCompressor();
      compressor.connect(ctx.destination);

      const now = ctx.currentTime;

      // Original 5-second chime: ascending then descending melody [freq, startSec, durationSec]
      [
        [880,  0.0,  0.8],
        [1100, 0.9,  0.8],
        [1320, 1.8,  0.8],
        [1100, 2.7,  0.8],
        [880,  3.6,  1.4],
      ].forEach(([freq, start, dur]) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(compressor);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(0.0001, now + start);
        gain.gain.linearRampToValueAtTime(1.0, now + start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        osc.start(now + start);
        osc.stop(now + start + dur + 0.05);
      });
      return true;
    } catch (err) {
      console.warn('[Audio] Could not play notification chime:', err);
      setIsRinging(false);
      return false;
    }
  }, [getAudioCtx]);

  // Auto-unlock Web Audio on first user interaction anywhere on the window
  useEffect(() => {
    const unlockAudio = () => {
      try {
        const ctx = getAudioCtx();
        if (ctx && ctx.state === 'suspended') {
          ctx.resume();
        }
      } catch (e) {
        // ignore
      }
    };

    window.addEventListener('click', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    window.addEventListener('touchstart', unlockAudio, { once: true });

    return () => {
      window.removeEventListener('click', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
    };
  }, [getAudioCtx]);

  const ordersRef = useRef(orders);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  // Realtime subscription disconnected in /admin — orders are queried by store, date, and filter via fetchData()
  // Live Realtime & Broadcast features are handled exclusively in Smokey Ops Dashboard.

  // Fetch customer's total orders count when drawer opens
  useEffect(() => {
    if (!expandedId) {
      setExpandedCustomerOrderCount(0);
      return;
    }
    const fetchCustomerOrderCount = async () => {
      const order = orders.find(o => o.id === expandedId);
      if (order && order.customer_phone) {
        const { count } = await supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('customer_phone', order.customer_phone)
          .is('deleted_at', null);
        setExpandedCustomerOrderCount(count || 0);
      }
      // On-demand fetch of order_items if missing from the primary batch
      if (order && (!order.order_items || order.order_items.length === 0)) {
        const { data: directItems } = await supabase
          .from('order_items')
          .select('*')
          .eq('order_id', order.id);
        if (directItems && directItems.length > 0) {
          setOrders(prev => prev.map(o => o.id === order.id ? { ...o, order_items: directItems } : o));
        }
      }
    };
    fetchCustomerOrderCount();
  }, [expandedId, orders]);

  useEffect(() => {
    setPage(1);
  }, [selectedStore, filter, sourceFilter, period, debouncedSearch, dateFilter, orderTab, preorderFilter]);

  useEffect(() => {
    const isDateFilterIncomplete = dateFilter && dateFilter.start && !dateFilter.end;
    if (isDateFilterIncomplete) return;

    if (isFirstMount.current) {
      isFirstMount.current = false;
      fetchData(true);
    } else {
      fetchData(false);
    }
  }, [selectedStore, period, dateFilter, page, filter, sourceFilter, sortKey, sortDir, debouncedSearch, orderTab, preorderFilter]);

  async function fetchData(isInitial = false) {
    if (isInitial) {
      setLoading(true);
    } else {
      setTableLoading(true);
    }
    try {
      const storeFilter = selectedStore && selectedStore !== 'all' ? selectedStore : null;
      const { start, end } = getPeriodParams(period, dateFilter);
      const p_start = start || null;
      const p_end = end || null;
      const p_store_id = storeFilter ? Number(storeFilter) : null;

      const getBaseCountQuery = () => {
        let q = supabase.from('orders').select('id', { count: 'exact', head: true }).is('deleted_at', null)
          .neq('status', 'pending_payment'); // keep source pills consistent with the default (unpaid-excluded) list
        if (storeFilter) q = q.or(`store_id.eq.${storeFilter},store_id.is.null`);
        if (p_start) q = q.gte('created_at', p_start);
        if (p_end) q = q.lte('created_at', p_end);
        return q;
      };

      const [countsRes, storefrontRes, whatsappRes, snapchatRes, metaRes, rescheduledRes, productsRes, storesRes, zonesRes] = await Promise.all([
        supabase.rpc('get_orders_status_counts', { p_store_id, p_start, p_end }),
        getBaseCountQuery().eq('channel', 'storefront'),
        getBaseCountQuery().eq('channel', 'whatsapp'),
        getBaseCountQuery().or('traffic_source.ilike.%snap%,notes.ilike.%[Source: Snapchat%'),
        getBaseCountQuery().or('traffic_source.ilike.%facebook%,traffic_source.ilike.%instagram%,traffic_source.ilike.%meta%,notes.ilike.%[Source: Facebook%,notes.ilike.%[Source: Instagram%'),
        getBaseCountQuery().or('delivery_status.eq.Rescheduled,delivery_status.eq.Scheduled,notes.ilike.%[Rescheduled]%,notes.ilike.%[Scheduled Delivery%,scheduled_delivery_date.not.is.null'),
        supabase.from('products').select('id, name, price, is_active, stock').is('deleted_at', null).order('name'),
        supabase.from('stores').select('id, name').eq('is_active', true).order('id'),
        fetchFlatAreas(supabase),
      ]);

      if (countsRes.data) {
        setStatusCounts({
          ...countsRes.data,
          rescheduled: rescheduledRes.count || 0
        });
      }
      setSourceCounts({
        storefront: storefrontRes.count || 0,
        whatsapp: whatsappRes.count || 0,
        snapchat: snapchatRes.count || 0,
        meta: metaRes.count || 0,
      });

      // Fetch pre-orders dataset for the Pre-orders tab and badge counts
      let preQuery = supabase
        .from('orders')
        .select('*, order_items(*)')
        .is('deleted_at', null)
        .or('is_preorder.eq.true,notes.ilike.%[Pre-Order:%')
        .order('created_at', { ascending: false })
        .limit(500);
      if (storeFilter) preQuery = preQuery.or(`store_id.eq.${storeFilter},store_id.is.null`);
      let { data: preData, error: preErr } = await preQuery;
      if (preErr) {
        // Fallback if is_preorder column is not yet migrated on remote DB
        let fbPreQuery = supabase
          .from('orders')
          .select('*, order_items(*)')
          .is('deleted_at', null)
          .ilike('notes', '%[Pre-Order:%')
          .order('created_at', { ascending: false })
          .limit(500);
        if (storeFilter) fbPreQuery = fbPreQuery.or(`store_id.eq.${storeFilter},store_id.is.null`);
        const fbRes = await fbPreQuery;
        preData = fbRes.data || [];
      }
      const normalizedPreorders = (preData || []).map(o => {
        const info = deriveAdminPreorderInfo(o);
        return { ...o, is_preorder: info.isPreorder, preorder_release_date: o.preorder_release_date || info.releaseDate };
      });
      setAllPreorders(normalizedPreorders);

      if (orderTab === 'preorders') {
        let filteredPre = normalizedPreorders.filter(o => matchesAdminPreorderFilter(o, preorderFilter));
        if (debouncedSearch.trim()) {
          const sv = debouncedSearch.trim().toLowerCase();
          filteredPre = filteredPre.filter(o =>
            String(o.id || '').toLowerCase().includes(sv) ||
            String(o.customer_name || '').toLowerCase().includes(sv) ||
            String(o.customer_phone || '').toLowerCase().includes(sv)
          );
        }
        setTotalCount(filteredPre.length);
        setOrders(filteredPre.slice((page - 1) * PER_PAGE, page * PER_PAGE));
      } else {
        let q = supabase.from('orders').select('*, order_items(*)', { count: 'exact' }).is('deleted_at', null);
        if (storeFilter) q = q.or(`store_id.eq.${storeFilter},store_id.is.null`);
        if (p_start) q = q.gte('created_at', p_start);
        if (p_end) q = q.lte('created_at', p_end);
        if (filter === 'rescheduled') {
          q = q.or('delivery_status.eq.Rescheduled,delivery_status.eq.Scheduled,notes.ilike.%[Rescheduled]%,notes.ilike.%[Scheduled Delivery%,scheduled_delivery_date.not.is.null');
        } else if (filter !== 'all') {
          q = q.eq('status', filter);
        } else {
          q = q.neq('status', 'pending_payment'); // hide unpaid Paystack orders from the default view
        }
        if (sourceFilter === 'storefront') {
          q = q.eq('channel', 'storefront');
        } else if (sourceFilter === 'whatsapp') {
          q = q.eq('channel', 'whatsapp');
        } else if (sourceFilter === 'snapchat') {
          q = q.or('traffic_source.ilike.%snap%,notes.ilike.%[Source: Snapchat%');
        } else if (sourceFilter === 'meta') {
          q = q.or('traffic_source.ilike.%facebook%,traffic_source.ilike.%instagram%,traffic_source.ilike.%meta%,notes.ilike.%[Source: Facebook%,notes.ilike.%[Source: Instagram%');
        }

        if (debouncedSearch.trim()) {
          const searchVal = debouncedSearch.trim();
          q = q.or(`id.ilike.%${searchVal}%,customer_name.ilike.%${searchVal}%,customer_phone.ilike.%${searchVal}%`);
        }

        q = q.order(sortKey === 'items' ? 'created_at' : sortKey, { ascending: sortDir === 'asc' });
        q = q.range((page - 1) * PER_PAGE, page * PER_PAGE - 1);

        const { data, count, error } = await q;
        if (!error && data) {
          setOrders(data);
          setTotalCount(count || 0);
        } else {
          console.error('[Orders] Error loading paginated orders:', error);
          setOrders([]);
          setTotalCount(0);
        }
      }

      if (productsRes.data) setProducts(productsRes.data);
      if (storesRes.data) {
        setStoreList(storesRes.data);
        if (storesRes.data.length > 0) setNewOrder(f => ({ ...f, store: String(storesRes.data[0].id) }));
      }
      setAreas(zonesRes);
    } finally {
      if (isInitial) setLoading(false);
      setTableLoading(false);
    }
  }

  const buildHarmonizedStatusPayload = (newStatus) => {
    const now = new Date().toISOString();
    const payload = {
      status: newStatus,
      updated_at: now
    };
    if (newStatus === 'delivered') {
      payload.delivery_status = 'Delivered';
      payload.packaging_status = 'packaged';
      payload.delivered_at = now;
    } else if (newStatus === 'shipped') {
      payload.delivery_status = 'In Transit';
      payload.packaging_status = 'packaged';
      payload.pickup_at = now;
    } else if (newStatus === 'processing') {
      payload.packaging_status = 'ready_for_fulfillment';
    }
    return payload;
  };

  const updateStatus = async (id, newStatus) => {
    const payload = buildHarmonizedStatusPayload(newStatus);
    await supabase.from('orders').update(payload).eq('id', id);
    setOrders(prev => prev.map(o => o.id === id ? { ...o, ...payload } : o));
    await fetchData(false);
  };

  const updateStatusWithReason = async (ids, status, reason) => {
    try {
      setLoading(true);
      const { error } = await supabase
        .from('orders')
        .update({ status, cancel_reason: reason, updated_at: new Date().toISOString() })
        .in('id', ids);
      if (!error) {
        setOrders(prev => prev.map(o => ids.includes(o.id) ? { ...o, status, cancel_reason: reason } : o));
        setSelectedIds([]);
        showToast('Orders Cancelled', `Successfully cancelled ${ids.length} order(s).`, 'success');
        await fetchData();
      } else {
        showToast('Cancellation failed', error.message, 'error');
      }
    } catch (err) {
      console.error(err);
      showToast('Error', 'An unexpected error occurred during cancellation', 'error');
    } finally {
      setLoading(false);
    }
  };

  const deleteOrder = (id) => {
    if (!canDeleteOrder) return showToast('Permission Denied', 'You do not have permission to delete orders.', 'error');
    setConfirmAction({
      title: 'Permanently Delete Order?',
      message: 'Are you sure you want to delete this order? This action cannot be undone.',
      isDestructive: true,
      onConfirm: async () => {
        setConfirmAction(prev => ({ ...prev, isLoading: true }));
        await supabase.from('order_items').delete().eq('order_id', id);
        const { error } = await supabase.from('orders').delete().eq('id', id);
        if (!error) {
          setOrders(prev => prev.filter(o => o.id !== id));
          showToast('Order permanently deleted', '', 'info');
          await fetchData();
        } else {
          showToast('Failed to delete order', error.message, 'error');
        }
        setConfirmAction(null);
      }
    });
  };

  // ── Bulk Actions Helpers ──────────────────────────────────
  const handleBulkStatusUpdate = async (newStatus) => {
    if (selectedIds.length === 0) return;
    try {
      setLoading(true);
      const payload = buildHarmonizedStatusPayload(newStatus);
      const { error } = await supabase.from('orders').update(payload).in('id', selectedIds);
      if (!error) {
        setOrders(prev => prev.map(o => selectedIds.includes(o.id) ? { ...o, ...payload } : o));
        setSelectedIds([]);
        showToast('Bulk Status Updated', `Successfully updated ${selectedIds.length} orders to ${newStatus}`, 'success');
        await fetchData();
      } else {
        showToast('Update failed', error.message, 'error');
      }
    } catch (err) {
      console.error(err);
      showToast('Update failed', 'An unexpected error occurred', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleBulkDelete = () => {
    if (!canDeleteOrder) return showToast('Permission Denied', 'You do not have permission to delete orders.', 'error');
    if (selectedIds.length === 0) return;
    setConfirmAction({
      title: 'Delete Selected Forever?',
      message: `Are you sure you want to permanently delete the ${selectedIds.length} selected orders? This action cannot be undone.`,
      isDestructive: true,
      onConfirm: async () => {
        setConfirmAction(prev => ({ ...prev, isLoading: true }));
        // Delete child items first to satisfy foreign keys
        await supabase.from('order_items').delete().in('order_id', selectedIds);
        const { error } = await supabase.from('orders').delete().in('id', selectedIds);
        if (!error) {
          setOrders(prev => prev.filter(o => !selectedIds.includes(o.id)));
          setSelectedIds([]);
          showToast('Permanently deleted', 'Selected orders deleted forever', 'info');
          await fetchData();
        } else {
          showToast('Failed to delete', error.message, 'error');
        }
        setConfirmAction(null);
      }
    });
  };

  // ── Manual order helpers ──────────────────────────────────
  const setField = (k) => (e) => setNewOrder(f => ({ ...f, [k]: e.target.value }));

  const addItemRow = () => setNewOrder(f => ({
    ...f, items: [...f.items, { product: '', name: '', qty: 1, price: '' }],
  }));

  const removeItemRow = (i) => setNewOrder(f => ({
    ...f, items: f.items.filter((_, idx) => idx !== i),
  }));

  const updateItemField = (i, field, value) => setNewOrder(f => {
    const items = [...f.items];
    items[i] = { ...items[i], [field]: value };
    return { ...f, items };
  });

  const pickZone = (areaId) => {
    const area = areas.find(a => String(a.id) === String(areaId));
    setNewOrder(f => ({ ...f, zoneId: areaId, deliveryFee: area ? area.price : 0 }));
  };

  const pickProduct = (i, productId) => {
    const p = products.find(pr => String(pr.id) === String(productId));
    if (p && p.is_active === false) {
      showToast('Notice', `${p.name} is hidden / out of stock.`, 'warning');
    }
    setNewOrder(f => {
      const items = [...f.items];
      items[i] = { ...items[i], product: productId, name: p ? p.name : '', price: p ? String(p.price) : '' };
      return { ...f, items };
    });
  };

  const itemsSubtotal = newOrder.items.reduce((s, i) => s + (Number(i.qty) * Number(i.price) || 0), 0);
  const newOrderTotal = itemsSubtotal;

  const handleSaveNewOrder = async () => {
    if (!newOrder.name.trim() || !newOrder.phone.trim()) return;
    const validItems = newOrder.items.filter(i => i.name.trim() && Number(i.price) > 0);
    if (validItems.length === 0) return;

    // Check if any product is hidden or out of stock from local state first
    const hiddenItem = validItems.find(i => {
      if (!i.product) return false;
      const p = products.find(pr => String(pr.id) === String(i.product));
      return p && p.is_active === false;
    });
    if (hiddenItem) {
      showToast('Cannot Add Product', `${hiddenItem.name} is hidden / out of stock and cannot be added to an order.`, 'error');
      return;
    }

    // Live verify products against database in case status changed while modal was open
    const productIds = validItems.map(i => i.product).filter(Boolean);
    if (productIds.length > 0) {
      const { data: dbProducts } = await supabase.from('products').select('id, name, is_active, deleted_at').in('id', productIds);
      if (dbProducts) {
        const dbMap = Object.fromEntries(dbProducts.map(p => [String(p.id), p]));
        const unavailable = validItems.find(i => {
          const p = dbMap[String(i.product)];
          return !p || p.is_active === false || p.deleted_at !== null;
        });
        if (unavailable) {
          showToast('Cannot Add Product', `${unavailable.name} is hidden / out of stock and cannot be added to an order.`, 'error');
          return;
        }
      }
    }

    setSavingNew(true);
    try {
      const notesStr = `[via ${newOrder.channel}]${newOrder.notes ? '\n' + newOrder.notes : ''}`;
      const orderTimestamp = newOrder.orderDate
        ? new Date(`${newOrder.orderDate}T${newOrder.orderTime || '00:00'}:00`).toISOString()
        : new Date().toISOString();

      const selectedArea = areas.find(a => String(a.id) === String(newOrder.zoneId));
      const orderDeliveryFee = Number(newOrder.deliveryFee || 0);
      const { data: inserted, error } = await supabase.from('orders').insert([{
        customer_name: newOrder.name.trim(),
        customer_email: newOrder.email || null,
        customer_phone: newOrder.phone.trim(),
        delivery_address: newOrder.address.trim() || 'Manual / Offline',
        delivery_zone: selectedArea?.name || null,
        payment_method: newOrder.payment,
        store_id: newOrder.store ? Number(newOrder.store) : null,
        total: newOrderTotal,
        delivery_fee: orderDeliveryFee,
        base_delivery_fee: Number(selectedArea?.price ?? orderDeliveryFee) || 0,
        status: 'pending',
        notes: notesStr,
        created_at: orderTimestamp,
      }]).select('id').single();
      if (error) throw error;
      await supabase.from('order_items').insert(
        validItems.map(i => ({
          order_id: inserted.id,
          product_id: i.product || null,
          name: i.name.trim(),
          price: Number(i.price),
          qty: Number(i.qty),
        }))
      );
      setShowNewOrder(false);
      setNewOrder(emptyNewOrder);
      await fetchData();
    } catch (err) {
      console.error('Manual order error:', err);
      showToast('Save failed', err.message || 'Could not save order', 'error');
    } finally {
      setSavingNew(false);
    }
  };

  const updateBulkOrder = (index, field, value) => setBulkOrders(prev => { const c = [...prev]; c[index] = { ...c[index], [field]: value }; return c; });
  const updateBulkItemField = (oIdx, iIdx, field, value) => setBulkOrders(prev => {
    const c = [...prev]; const it = [...c[oIdx].items]; it[iIdx] = { ...it[iIdx], [field]: value };
    c[oIdx] = { ...c[oIdx], items: it }; return c;
  });
  const addBulkItemRow = (oIdx) => setBulkOrders(prev => { const c = [...prev]; c[oIdx] = { ...c[oIdx], items: [...c[oIdx].items, { product: '', name: '', qty: 1, price: '' }] }; return c; });
  const removeBulkItemRow = (oIdx, iIdx) => setBulkOrders(prev => { const c = [...prev]; c[oIdx] = { ...c[oIdx], items: c[oIdx].items.filter((_, i) => i !== iIdx) }; return c; });
  const pickBulkProduct = (oIdx, iIdx, productId) => {
    const p = products.find(pr => String(pr.id) === String(productId));
    if (p && p.is_active === false) {
      showToast('Notice', `${p.name} is hidden / out of stock.`, 'warning');
    }
    setBulkOrders(prev => {
      const c = [...prev]; const it = [...c[oIdx].items];
      it[iIdx] = { ...it[iIdx], product: productId, name: p ? p.name : '', price: p ? String(p.price) : '' };
      c[oIdx] = { ...c[oIdx], items: it }; return c;
    });
  };
  const pickBulkZone = (oIdx, areaId) => {
    const area = areas.find(a => String(a.id) === String(areaId));
    setBulkOrders(prev => { const c = [...prev]; c[oIdx] = { ...c[oIdx], zoneId: areaId, deliveryFee: area ? area.price : 0 }; return c; });
  };
  const addBulkOrder = () => setBulkOrders(prev => [...prev, { ...emptyNewOrder, orderDate: todayDate(), orderTime: currentTime() }]);
  const removeBulkOrder = (index) => setBulkOrders(prev => prev.filter((_, i) => i !== index));

  const handleSaveBulkOrders = async () => {
    const validOrders = bulkOrders.filter(o => o.name.trim() && o.phone.trim() && o.items.some(i => i.name.trim() && Number(i.price) > 0));
    if (validOrders.length === 0) return;

    setSavingBulk(true);
    try {
      // Aggregate qty needed per product across all bulk orders before inserting anything
      const qtyNeeded = {};
      validOrders.forEach(o => o.items.filter(i => i.product && i.name.trim() && Number(i.price) > 0).forEach(i => {
        qtyNeeded[String(i.product)] = (qtyNeeded[String(i.product)] || 0) + Number(i.qty);
      }));
      const productIds = Object.keys(qtyNeeded);
      if (productIds.length > 0) {
        const { data: stockData } = await supabase.from('products').select('id,name,stock,is_active,deleted_at').in('id', productIds);
        if (stockData) {
          const stockMap = Object.fromEntries(stockData.map(p => [String(p.id), p]));
          const inactiveFailures = Object.keys(qtyNeeded).filter(id => {
            const p = stockMap[id];
            return p && (p.is_active === false || p.deleted_at !== null);
          });
          if (inactiveFailures.length) {
            const msg = inactiveFailures.map(id => `${stockMap[id]?.name || 'Item'} is hidden / out of stock`).join(' · ');
            showToast('Order creation failed', msg, 'error');
            setSavingBulk(false);
            return;
          }
        }
      }

      for (const orderData of validOrders) {
        const notesStr = `[via ${orderData.channel}]${orderData.notes ? '\n' + orderData.notes : ''}`;
        const orderTimestamp = orderData.orderDate
          ? new Date(`${orderData.orderDate}T${orderData.orderTime || '00:00'}:00`).toISOString()
          : new Date().toISOString();

        const validItems = orderData.items.filter(i => i.name.trim() && Number(i.price) > 0);
        const itemsSubtotal = validItems.reduce((s, i) => s + (Number(i.qty) * Number(i.price) || 0), 0);
        const selectedArea = areas.find(a => String(a.id) === String(orderData.zoneId));
        const orderDeliveryFee = Number(orderData.deliveryFee || 0);
        const total = itemsSubtotal + orderDeliveryFee;

        const { data: inserted, error: orderError } = await supabase.from('orders').insert({
          customer_name: orderData.name.trim(),
          customer_email: orderData.email || null,
          customer_phone: orderData.phone.trim(),
          delivery_address: orderData.address.trim() || 'Manual / Offline',
          delivery_zone: selectedArea?.name || null,
          payment_method: orderData.payment,
          store_id: orderData.store ? Number(orderData.store) : null,
          total,
          delivery_fee: orderDeliveryFee,
          base_delivery_fee: Number(selectedArea?.price ?? orderDeliveryFee) || 0,
          status: 'pending',
          notes: notesStr,
          created_at: orderTimestamp,
        }).select('id').single();
        if (orderError) throw orderError;

        if (validItems.length > 0) {
          const { error: itemsError } = await supabase.from('order_items').insert(
            validItems.map(i => ({
              order_id: inserted.id,
              product_id: i.product || null,
              name: i.name.trim(),
              price: Number(i.price),
              qty: Number(i.qty),
            }))
          );
          if (itemsError) throw itemsError;
        }
      }
      
      setShowBulkOrder(false);
      setBulkOrders([{ ...emptyNewOrder, orderDate: todayDate(), orderTime: currentTime() }]);
      await fetchData();
      showToast('Success', `${validOrders.length} manual order(s) added successfully`, 'success');
    } catch (err) {
      console.error('Bulk order error:', err);
      showToast('Save failed', err.message || 'Could not save bulk orders', 'error');
    } finally {
      setSavingBulk(false);
    }
  };

  // ── Filter + Sort ────────────────────────────────────────
  const handleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };
  const SortIcon = ({ col }) => {
    if (sortKey !== col) return <ChevronUp size={11} style={{ opacity: 0.25, verticalAlign: 'middle', marginLeft: 3 }} />;
    return sortDir === 'asc'
      ? <ChevronUp size={11} style={{ verticalAlign: 'middle', marginLeft: 3, color: 'var(--red)' }} />
      : <ChevronDown size={11} style={{ verticalAlign: 'middle', marginLeft: 3, color: 'var(--red)' }} />;
  };
  const thStyle = (col) => ({ cursor: 'pointer', userSelect: 'none', background: sortKey === col ? 'var(--black2)' : undefined });

  if (loading) return (
    <div>
      <SkelKpiGrid count={5} />
      <SkelTable rows={8} cols={8} />
    </div>
  );

  return (
    <div>
      {/* New order alert banner */}
      {newOrderAlert && (
        <div style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 9999,
          width: 340,
          background: 'var(--white)',
          border: '1px solid var(--border-subtle)',
          borderLeft: '4px solid var(--red)',
          borderRadius: '16px',
          boxShadow: '0 16px 48px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.06)',
          overflow: 'hidden',
          animation: 'toastSlideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        }}>
          <style>{`
            @keyframes toastSlideIn {
              from { opacity: 0; transform: translateX(60px) scale(0.97); }
              to   { opacity: 1; transform: translateX(0)   scale(1);    }
            }
            @keyframes bellPulse {
              0%   { box-shadow: 0 0 0 0   rgba(192,32,31,0.35); }
              70%  { box-shadow: 0 0 0 8px rgba(192,32,31,0);    }
              100% { box-shadow: 0 0 0 0   rgba(192,32,31,0);    }
            }
            @keyframes shrinkBar {
              from { width: 100%; }
              to   { width: 0%;   }
            }
          `}</style>

          {/* Body */}
          <div style={{ padding: '16px 16px 12px', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{
              width: 40, height: 40, borderRadius: 12, flexShrink: 0,
              background: 'rgba(192,32,31,0.08)', border: '1px solid rgba(192,32,31,0.15)',
              color: 'var(--red)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              animation: 'bellPulse 2s infinite',
            }}>
              <BellRing size={18} />
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 3 }}>
                <span style={{ fontWeight: 800, fontSize: '0.88rem', color: 'var(--text)', fontFamily: "'Mona Sans', sans-serif" }}>
                  New Order
                </span>
                <Sparkles size={13} style={{ color: '#f59e0b', flexShrink: 0 }} />
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.4, marginBottom: 8 }}>
                <strong style={{ color: 'var(--text)', fontWeight: 700 }}>{newOrderAlert.name}</strong> just placed an order
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="status-badge pending">Pending</span>
                <span style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text)', fontFamily: "'Mona Sans', sans-serif" }}>
                  ₦{Number(newOrderAlert.total).toLocaleString()}
                </span>
              </div>
            </div>

            <button
              onClick={() => setNewOrderAlert(null)}
              style={{
                background: 'none', border: 'none', color: 'var(--text-muted)',
                cursor: 'pointer', padding: 4, borderRadius: '50%', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <X size={15} />
            </button>
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', gap: 8, padding: '0 16px 14px' }}>
            <button
              onClick={() => { setSearch(newOrderAlert.id); setNewOrderAlert(null); }}
              style={{
                flex: 1, background: 'var(--red)', color: '#fff', border: 'none',
                borderRadius: 8, padding: '8px 12px', fontSize: '0.82rem', fontWeight: 700,
                cursor: 'pointer', fontFamily: "'DM Sans', sans-serif",
              }}
            >
              View Order
            </button>
            <button
              onClick={() => setNewOrderAlert(null)}
              style={{
                background: 'var(--black2)', color: 'var(--text-muted)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 8, padding: '8px 14px', fontSize: '0.82rem', fontWeight: 700,
                cursor: 'pointer', fontFamily: "'DM Sans', sans-serif",
              }}
            >
              Dismiss
            </button>
          </div>

          {/* Timer bar */}
          <div style={{
            height: 3, background: 'var(--red)', opacity: 0.6,
            animation: 'shrinkBar 10s linear forwards',
          }} />
        </div>
      )}
      {/* Redesigned Orders Page Header & Action Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 14 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="dash-card-title" style={{ fontFamily: "'Mona Sans', 'Mona-Sans', 'Helvetica Neue', sans-serif", fontSize: '1.4rem', fontWeight: 800 }}>
              Orders Management
            </div>
            {/* Manual Refresh Button (Realtime disabled in /admin) */}
            <button
              type="button"
              onClick={() => fetchData()}
              disabled={tableLoading}
              title="Refresh orders for current store & date filter"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px', borderRadius: 12,
                fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer',
                background: '#f3f4f6',
                color: '#374151',
                border: '1px solid #e5e7eb',
              }}
            >
              <RefreshCw size={11} className={tableLoading ? 'spin' : ''} />
              {tableLoading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: 3 }}>
            Track, fulfill, and manage all customer & store orders
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            onClick={async () => {
              const ok = await playChime();
              if (ok) {
                showToast('🔔 Chime Active', 'Notification chime playing. Order alerts are ready.', 'info');
              } else {
                showToast('Audio Notice', 'Click anywhere on the page first to enable sound.', 'warning');
              }
            }}
            title={isRinging ? "Order notification chime playing" : "Test notification alert chime"}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', width: 38, height: 38,
              borderRadius: 10, cursor: 'pointer',
              border: `1.5px solid ${isRinging ? 'var(--red)' : 'var(--border-subtle)'}`,
              background: isRinging ? 'var(--red)' : 'var(--white)',
              color: isRinging ? '#ffffff' : 'var(--text-muted)',
              boxShadow: isRinging ? '0 0 14px rgba(192, 32, 31, 0.45)' : 'none',
              transform: isRinging ? 'scale(1.05)' : 'scale(1)',
              transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
            }}
          >
            <BellRing size={16} className={isRinging ? 'bell-shake' : ''} />
          </button>

          {canCreateOrder && (
            <>
              <button
                className="btn-secondary"
                onClick={() => {
                  if (bulkOrders.length === 1 && !bulkOrders[0].name) {
                    setBulkOrders([{ ...emptyNewOrder, orderDate: todayDate(), orderTime: currentTime() }]);
                  }
                  setShowBulkOrder(true);
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px',
                  fontSize: '0.84rem', borderRadius: 10, border: '1px solid var(--border-subtle)',
                  background: 'var(--white)', color: 'var(--text)', cursor: 'pointer',
                  fontFamily: "'DM Sans',sans-serif", fontWeight: 700
                }}
              >
                <Layers size={16} /> Bulk Orders
              </button>
              <button
                className="btn-primary"
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px',
                  fontSize: '0.84rem', borderRadius: 10, fontWeight: 700
                }}
                onClick={() => {
                  setNewOrder({ ...emptyNewOrder, orderDate: todayDate(), orderTime: currentTime() });
                  setShowNewOrder(true);
                }}
              >
                <Plus size={16} /> New Order
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards - 5 columns in single block */}
      <div className="kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 14, marginBottom: 20 }}>
        <div className="kpi-card yellow" style={{ padding: '18px 16px' }}>
          <div className="kpi-icon"><Clock size={24} /></div>
          <div className="kpi-value">{statusCounts.pending || 0}</div>
          <div className="kpi-label">Pending</div>
          <div className="kpi-change down">Awaiting action</div>
        </div>
        <div className="kpi-card blue" style={{ padding: '18px 16px' }}>
          <div className="kpi-icon"><RefreshCw size={24} /></div>
          <div className="kpi-value">{statusCounts.processing || 0}</div>
          <div className="kpi-label">Processing</div>
          <div className="kpi-change up">Being prepared</div>
        </div>
        <div className="kpi-card purple" style={{ padding: '18px 16px' }}>
          <div className="kpi-icon"><Truck size={24} /></div>
          <div className="kpi-value">{statusCounts.shipped || 0}</div>
          <div className="kpi-label">Shipped</div>
          <div className="kpi-change up">On the way</div>
        </div>
        <div className="kpi-card green" style={{ padding: '18px 16px' }}>
          <div className="kpi-icon"><CheckCircle size={24} /></div>
          <div className="kpi-value">{statusCounts.delivered || 0}</div>
          <div className="kpi-label">Delivered</div>
          <div className="kpi-change up">Completed</div>
        </div>
        <div className="kpi-card red" style={{ padding: '18px 16px' }}>
          <div className="kpi-icon"><XCircle size={24} /></div>
          <div className="kpi-value">{statusCounts.cancelled || 0}</div>
          <div className="kpi-label">Cancelled</div>
          <div className="kpi-change down">{(statusCounts.cancelled || 0) > 0 ? 'Review needed' : 'None this period'}</div>
        </div>
      </div>

      {/* Controls Row: Date/Period, Sources, Search */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        flexWrap: 'wrap', gap: 12, marginBottom: 12
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {/* Date, Period & Sources Controls in matching dash-filters pill container */}
          <div className="dash-filters" style={{ margin: 0, padding: '4px 6px', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {/* Sources Dropdown */}
            <div style={{ minWidth: 175 }}>
              <CustomSelect
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                options={[
                  { value: 'all', label: `All Sources (${statusCounts.all || 0})` },
                  { value: 'storefront', label: `Website (${sourceCounts.storefront || 0})` },
                  { value: 'whatsapp', label: `WhatsApp (${sourceCounts.whatsapp || 0})` },
                  { value: 'snapchat', label: `Snapchat Ads (${sourceCounts.snapchat || 0})` },
                  { value: 'meta', label: `Facebook / Meta Ads (${sourceCounts.meta || 0})` }
                ]}
              />
            </div>

            {/* Period Dropdown */}
            <div style={{ width: 135 }}>
              <CustomSelect
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value);
                  setDateFilter({ start: null, end: null });
                }}
                options={PERIODS}
              />
            </div>

            {/* Custom Date Range Picker */}
            <DashCalendar
              range={true}
              value={dateFilter}
              onChange={v => {
                setDateFilter(v);
                if (v && (v.start || v.end)) setPeriod('all');
              }}
              placeholder="Filter date range"
            />

            {((dateFilter && (dateFilter.start || dateFilter.end)) || (period && period !== 'month') || (sourceFilter !== 'all')) && (
              <button
                onClick={() => {
                  setDateFilter({ start: null, end: null });
                  setPeriod('month');
                  setSourceFilter('all');
                }}
                className="dash-filter-btn"
                style={{ padding: '6px 14px', fontSize: '0.78rem' }}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Search Bar & Button in matching dash-filters pill container */}
        <div className="dash-filters" style={{ margin: 0, padding: '4px 6px', display: 'flex', alignItems: 'center', minWidth: 280, maxWidth: 380, flex: 1, gap: 4 }}>
          <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
            <Search size={14} color="var(--text-muted)" style={{ position: 'absolute', left: 10, pointerEvents: 'none' }} />
            <input
              placeholder="Search orders, phone, ID..."
              value={search}
              onChange={e => {
                setSearch(e.target.value);
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  setDebouncedSearch(search);
                }
              }}
              style={{
                width: '100%',
                padding: '6px 28px 6px 30px',
                borderRadius: 20,
                border: 'none',
                background: 'transparent',
                fontSize: '0.82rem',
                fontWeight: 600,
                color: 'var(--text)',
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
            {search && (
              <button
                onClick={() => {
                  setSearch('');
                  setDebouncedSearch('');
                }}
                style={{
                  position: 'absolute',
                  right: 4,
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: 2,
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center'
                }}
                title="Clear search"
              >
                ✕
              </button>
            )}
          </div>
          <button
            className="dash-filter-btn active"
            onClick={() => setDebouncedSearch(search)}
            disabled={tableLoading}
            style={{
              padding: '6px 16px',
              fontSize: '0.8rem',
              flexShrink: 0,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            {tableLoading && <Loader2 size={12} className="spin" />}
            Search
          </button>
        </div>
      </div>

      {/* Top-Level View Switcher: All Orders vs Pre-orders */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div className="dash-filters" style={{ marginBottom: 0 }}>
          <button
            className={`dash-filter-btn${orderTab === 'all' ? ' active' : ''}`}
            onClick={() => setOrderTab('all')}
          >
            All Orders ({statusCounts.all || 0})
          </button>
          <button
            className={`dash-filter-btn${orderTab === 'preorders' ? ' active' : ''}`}
            onClick={() => setOrderTab('preorders')}
          >
            Pre-orders ({allPreorders.filter(o => matchesAdminPreorderFilter(o, 'all')).length})
          </button>
        </div>
      </div>

      {/* Status Filters (or 11 Operational Pre-Order Stage Filters when Pre-orders tab is active) */}
      {orderTab === 'preorders' ? (
        <div className="dash-filters" style={{ marginBottom: 16 }}>
          {PREORDER_ADMIN_FILTERS.map(pf => {
            const count = allPreorders.filter(o => matchesAdminPreorderFilter(o, pf.key)).length;
            return (
              <button
                key={pf.key}
                className={`dash-filter-btn${preorderFilter === pf.key ? ' active' : ''}`}
                onClick={() => setPreorderFilter(pf.key)}
              >
                {pf.label} ({count})
              </button>
            );
          })}
        </div>
      ) : (
        <div className="dash-filters" style={{ marginBottom: 16 }}>
          {statuses.map(s => (
            <button key={s} className={`dash-filter-btn${filter === s ? ' active' : ''}`} onClick={() => setFilter(s)}>
              {s === 'all' ? `All (${statusCounts.all || 0})`
                : s === 'pending_payment' ? `Awaiting Payment (${statusCounts.pending_payment || 0})`
                : s === 'rescheduled' ? `Rescheduled Delivery (${statusCounts.rescheduled || 0})`
                : `${s.charAt(0).toUpperCase() + s.slice(1)} (${statusCounts[s] || 0})`}
            </button>
          ))}
        </div>
      )}

      <div className="dash-card" style={{ position: 'relative', overflow: 'hidden' }}>
        {/* Inline table loading overlay */}
        {tableLoading && (
          <div style={{
            position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.7)',
            zIndex: 10, display: 'flex', alignItems: 'center', justifyContent: 'center',
            backdropFilter: 'blur(2px)', minHeight: 220
          }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8, background: '#fff',
              padding: '10px 22px', borderRadius: 24, boxShadow: '0 8px 24px rgba(0,0,0,0.10)',
              fontSize: '0.84rem', fontWeight: 700, color: 'var(--text)'
            }}>
              <Loader2 size={16} className="spin" color="var(--red)" />
              Fetching orders...
            </div>
          </div>
        )}
        <div style={{ overflowX: 'auto' }}>
          <table className="dash-table">
            <thead><tr>
              <th style={{ width: 44, textAlign: 'center' }}>
                <input
                  type="checkbox"
                  checked={orders.length > 0 && orders.every(o => selectedIds.includes(o.id))}
                  onChange={(e) => {
                    if (e.target.checked) {
                      const newSel = [...new Set([...selectedIds, ...orders.map(o => o.id)])];
                      setSelectedIds(newSel);
                    } else {
                      const pageIds = orders.map(o => o.id);
                      setSelectedIds(selectedIds.filter(id => !pageIds.includes(id)));
                    }
                  }}
                  style={{ cursor: 'pointer', width: 16, height: 16, accentColor: 'var(--red)' }}
                />
              </th>
              <th style={thStyle('id')} onClick={() => handleSort('id')}>ID <SortIcon col="id" /></th>
              <th style={thStyle('customer_name')} onClick={() => handleSort('customer_name')}>Customer <SortIcon col="customer_name" /></th>
              <th style={thStyle('items')} onClick={() => handleSort('items')}>Items <SortIcon col="items" /></th>
              <th style={thStyle('total')} onClick={() => handleSort('total')}>Total <SortIcon col="total" /></th>
              <th>Channel / Payment</th>
              <th style={thStyle('status')} onClick={() => handleSort('status')}>Status <SortIcon col="status" /></th>
              <th style={thStyle('created_at')} onClick={() => handleSort('created_at')}>Date &amp; Time <SortIcon col="created_at" /></th>
            </tr></thead>
            <tbody>
              {orders.map(order => {
                const itemsCount = order.order_items?.length || 0;
                const channel = getChannel(order.notes);
                const isSelected = selectedIds.includes(order.id);
                return (
                  <React.Fragment key={order.id}>
                    <tr 
                      style={{ 
                        cursor: 'pointer',
                        background: isSelected ? 'rgba(192, 32, 31, 0.06)' : undefined,
                        borderLeft: isSelected ? '3px solid var(--red)' : undefined,
                      }} 
                      onClick={() => setExpandedId(expandedId === order.id ? null : order.id)}
                    >
                      <td style={{ width: 44, textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds([...selectedIds, order.id]);
                            } else {
                              setSelectedIds(selectedIds.filter(id => id !== order.id));
                            }
                          }}
                          style={{ cursor: 'pointer', width: 16, height: 16, accentColor: 'var(--red)' }}
                        />
                      </td>
                      <td style={{ fontWeight: 700, color: 'var(--red)' }}>
                        <div>{order.id}</div>
                        {(() => {
                          const preInfo = deriveAdminPreorderInfo(order);
                          const isDed = Boolean(order.requires_dedicated_dispatch || /\[Dedicated Dispatch/i.test(order.notes || ''));
                          if (!preInfo.isPreorder && !isDed) return null;
                          return (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                              {preInfo.isPreorder && (
                                <span className="status-badge info" style={{ fontSize: '0.64rem', padding: '1px 6px' }}>
                                  Pre-Order
                                </span>
                              )}
                              {isDed && (
                                <span className="status-badge pending" style={{ fontSize: '0.64rem', padding: '1px 6px' }} title="Dedicated dispatch box (2× delivery fee)">
                                  Dedicated Dispatch (2×)
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{order.customer_name}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{order.customer_phone}</div>
                      </td>
                      <td>
                        <div>{itemsCount} item{itemsCount !== 1 ? 's' : ''}</div>
                        {orderTab === 'preorders' && order.order_items?.length > 0 && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {order.order_items.map(it => `${it.qty}× ${it.name}`).join(', ')}
                          </div>
                        )}
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {fmt(order.total || 0)}
                        {order.coupon_code && (
                          <div style={{ fontSize: '0.7rem', background: 'rgba(34,197,94,0.12)', color: '#16a34a', padding: '1px 7px', borderRadius: 20, display: 'inline-block', fontWeight: 800, marginLeft: 6 }}>
                            {order.coupon_code}
                          </div>
                        )}
                        {order.delivery_fee > 0 && (
                          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--red)', marginTop: 4 }}>
                            To Collect: {fmt(order.delivery_fee)}
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: '0.82rem' }}>
                        {(() => {
                          const attr = parseOrderAttribution(order);
                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                              <span style={{
                                fontSize: '0.70rem',
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: 20,
                                background: attr.bg,
                                color: attr.color,
                                border: `1px solid ${attr.border}`,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                letterSpacing: '0.2px'
                              }}>
                                {attr.isAd && <span style={{ width: 6, height: 6, borderRadius: '50%', background: attr.color, display: 'inline-block' }} />}
                                {attr.badgeText}
                              </span>
                              {attr.campaign && (
                                <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontWeight: 600, maxWidth: 125, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`Campaign: ${attr.campaign}`}>
                                  🎯 {attr.campaign}
                                </span>
                              )}
                              <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                                {(order.payment_method || '').replace(/_/g, ' ')}
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                          <span className={`status-badge ${order.status}`}>{order.status}</span>
                          {order.packaging_status === 'packaged' && (
                            <span className="status-badge" style={{ fontSize: '0.64rem', padding: '1px 6px', background: '#dbeafe', color: '#1e40af' }}>
                              📦 Packaged
                            </span>
                          )}
                          {order.rider_name && order.rider_name !== 'Unassigned' && (
                            <span className="status-badge" style={{ fontSize: '0.64rem', padding: '1px 6px', background: '#ecfdf5', color: '#065f46' }}>
                              🚴 {order.rider_name}
                            </span>
                          )}
                          {(() => {
                            const preInfo = deriveAdminPreorderInfo(order);
                            if (!preInfo.isPreorder) return null;
                            return (
                              <>
                                <span className={`status-badge ${preInfo.badgeClass}`} style={{ fontSize: '0.66rem', padding: '2px 7px' }}>
                                  {preInfo.stageLabel}
                                </span>
                                {preInfo.isOverdue && (
                                  <span className="status-badge cancelled" style={{ fontSize: '0.64rem', padding: '1px 6px' }}>
                                    Overdue / Attention
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        <div>{new Date(order.created_at).toLocaleDateString()}</div>
                        <div style={{ fontSize: '0.75rem', marginTop: 2 }}>{new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}</div>
                        {(() => {
                          const preInfo = deriveAdminPreorderInfo(order);
                          if (!preInfo.isPreorder) return null;
                          return (
                            <div style={{ marginTop: 5, fontSize: '0.72rem', lineHeight: 1.35 }}>
                              {preInfo.formattedReleaseDate && (
                                <div style={{ color: 'var(--text)', fontWeight: 700 }}>
                                  Release: {preInfo.formattedReleaseDate}
                                </div>
                              )}
                              <div style={{ color: preInfo.hasSelectedDate ? '#16a34a' : '#d97706', fontWeight: 700 }}>
                                {preInfo.hasSelectedDate
                                  ? `Delivery: ${preInfo.formattedSelectedDate}`
                                  : 'Delivery date not yet selected'}
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
              {orders.length === 0 && (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>No orders found matching your filter.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={totalCount} perPage={PER_PAGE} onChange={setPage} />
      </div>

      {/* ── Slide-Out Drawer ── */}
      <div className={`dash-drawer-overlay ${expandedId ? 'open' : ''}`} onClick={() => setExpandedId(null)}></div>
      <div className={`dash-drawer ${expandedId ? 'open' : ''}`}>
        {(() => {
          const sel = orders.find(o => o.id === expandedId);
          if (!sel) return null;
          const selChannel = getChannel(sel.notes);
          return (
            <>
              <div className="dash-drawer-header">
                <div>
                  <h3 style={{ margin: 0, fontFamily: "'Mona Sans', sans-serif", fontSize: '1.2rem', color: 'var(--red)' }}>#{sel.id}</h3>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    {new Date(sel.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className={`status-badge ${sel.status}`}>{sel.status}</span>
                  {sel.packaging_status === 'packaged' && (
                    <span className="status-badge" style={{ fontSize: '0.66rem', padding: '2px 8px', background: '#dbeafe', color: '#1e40af' }}>
                      📦 Packaged
                    </span>
                  )}
                  {sel.rider_name && sel.rider_name !== 'Unassigned' && (
                    <span className="status-badge" style={{ fontSize: '0.66rem', padding: '2px 8px', background: '#ecfdf5', color: '#065f46' }}>
                      🚴 {sel.rider_name}
                    </span>
                  )}
                  <button className="dash-drawer-close" onClick={() => setExpandedId(null)}><X size={16} /></button>
                </div>
              </div>
              <div className="dash-drawer-content">
                <div style={{ background: 'var(--card-bg2)', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 20, marginBottom: 20 }}>
                  <h4 style={{ fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)', marginBottom: 12 }}>Customer Details</h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12, fontSize: '0.9rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span><strong>Name:</strong> {sel.customer_name}</span>
                      {(() => {
                        const isNew = expandedCustomerOrderCount <= 1;
                        return (
                          <span style={{
                            fontSize: '0.68rem', fontWeight: 800, padding: '2px 8px', borderRadius: 20, flexShrink: 0,
                            ...(isNew ? { background: '#dbeafe', color: '#1d4ed8' } : { background: '#dcfce7', color: '#15803d' })
                          }}>
                            {isNew ? 'New' : 'Returning'}
                          </span>
                        );
                      })()}
                    </div>
                    <div><strong>Phone:</strong> {sel.customer_phone}</div>
                    <div><strong>Email:</strong> {sel.customer_email || '—'}</div>
                    <div><strong>Address:</strong> {sel.delivery_address}</div>
                  </div>
                </div>

                <div style={{ background: 'var(--white)', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 20, marginBottom: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.02)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <h4 style={{ fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)', margin: 0 }}>Order Items</h4>
                    {(!sel.order_items || sel.order_items.length === 0) && (
                      <button
                        onClick={async () => {
                          const { data: directItems } = await supabase.from('order_items').select('*').eq('order_id', sel.id);
                          if (directItems && directItems.length > 0) {
                            setOrders(prev => prev.map(o => o.id === sel.id ? { ...o, order_items: directItems } : o));
                            showToast('Items synced', `${directItems.length} line items loaded`, 'success');
                          } else {
                            showToast('Item status', 'No direct line items found in database', 'info');
                          }
                        }}
                        style={{
                          fontSize: '0.72rem',
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--red)',
                          cursor: 'pointer',
                          fontWeight: 700,
                          padding: 0
                        }}
                      >
                        Reload Items
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {(() => {
                      if (sel.order_items && sel.order_items.length > 0) {
                        return sel.order_items.map((item, i) => (
                          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8, borderBottom: '1px dashed var(--border-subtle)', fontSize: '0.9rem' }}>
                            <div>
                              <span style={{ fontWeight: 700 }}>{item.qty}x</span> {item.name}
                            </div>
                            <div style={{ fontWeight: 600 }}>{fmt(item.price * item.qty)}</div>
                          </div>
                        ));
                      }

                      // Fallback: Check if items were recorded in order notes
                      const noteMatch = sel.notes?.match(/Items:\s*([^|\]\n]+)/i);
                      if (noteMatch && noteMatch[1]) {
                        const noteItems = noteMatch[1].trim().split(/,\s*|\s*\+\s*/);
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', fontSize: '0.74rem', color: 'var(--text-muted)', background: 'var(--card-bg2)', padding: '2px 8px', borderRadius: 6, alignSelf: 'flex-start' }}>
                              Recorded from Order Notes
                            </div>
                            {noteItems.map((str, i) => (
                              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 6, borderBottom: '1px dashed var(--border-subtle)', fontSize: '0.9rem' }}>
                                <span style={{ fontWeight: 600 }}>{str}</span>
                              </div>
                            ))}
                          </div>
                        );
                      }

                      return <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No items found.</div>;
                    })()}
                  </div>
                </div>

                {/* ── Ad & Traffic Attribution ── */}
                {(() => {
                  const selAttr = parseOrderAttribution(sel);
                  return (
                    <div style={{
                      background: selAttr.bg || 'var(--card-bg2)',
                      border: `1px solid ${selAttr.border || 'var(--border-subtle)'}`,
                      borderRadius: 12,
                      padding: 16,
                      marginBottom: 20
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                        <h4 style={{
                          fontSize: '0.82rem',
                          textTransform: 'uppercase',
                          letterSpacing: 0.5,
                          color: selAttr.color || 'var(--text-muted)',
                          margin: 0,
                          fontWeight: 800,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6
                        }}>
                          <Sparkles size={14} color={selAttr.color} /> Ad & Traffic Attribution
                        </h4>
                        <span style={{
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: 20,
                          background: '#fff',
                          color: selAttr.color,
                          border: `1px solid ${selAttr.border}`
                        }}>
                          {selAttr.badgeText}
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, fontSize: '0.85rem' }}>
                        <div>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>Platform / Source</span>
                          <strong style={{ color: selAttr.color }}>{selAttr.platform || selAttr.source}</strong>
                        </div>
                        {selAttr.campaign && (
                          <div>
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>Campaign</span>
                            <strong>{selAttr.campaign}</strong>
                          </div>
                        )}
                        {selAttr.medium && (
                          <div>
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>Medium</span>
                            <strong>{selAttr.medium}</strong>
                          </div>
                        )}
                        {selAttr.clickId && (
                          <div style={{ gridColumn: '1 / -1' }}>
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>Ad Click ID (Proof)</span>
                            <code style={{ fontSize: '0.75rem', background: 'rgba(255,255,255,0.85)', padding: '2px 6px', borderRadius: 4, wordBreak: 'break-all', display: 'inline-block', border: '1px solid rgba(0,0,0,0.06)' }}>
                              {selAttr.clickId}
                            </code>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div style={{ background: 'rgba(192,32,31,0.03)', border: '1px solid rgba(192,32,31,0.1)', borderRadius: 12, padding: 20, marginBottom: 20 }}>
                  <h4 style={{ fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--red)', marginBottom: 12 }}>Payment & Fulfillment</h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12, fontSize: '0.9rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Amount Paid:</span>
                      <strong style={{ fontSize: '1.1rem' }}>{fmt(sel.total || 0)}</strong>
                    </div>
                    {sel.delivery_fee > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--red)' }}>
                        <span>To Collect on Delivery:</span>
                        <strong>{fmt(sel.delivery_fee)}</strong>
                      </div>
                    )}
                    {sel.coupon_code && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#16a34a' }}>
                        <span>Promo ({sel.coupon_code}):</span>
                        <strong>{(sel.coupon_discount || 0) > 0 ? `−${fmt(sel.coupon_discount)}` : 'Free Item'}</strong>
                      </div>
                    )}
                    <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }}></div>
                    <div><strong>Channel:</strong> {selChannel || 'Storefront'}</div>
                    <div><strong>Method:</strong> {(sel.payment_method || '').replace(/_/g, ' ')}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong>Store:</strong>
                      {canManageOrder ? (
                        storeList.length > 1 ? (
                          <select
                            value={sel.store_id || ''}
                            onChange={async (e) => {
                              const storeId = e.target.value ? Number(e.target.value) : null;
                              await supabase.from('orders').update({ store_id: storeId }).eq('id', sel.id);
                              setOrders(prev => prev.map(o => o.id === sel.id ? { ...o, store_id: storeId } : o));
                            }}
                            style={{ padding: '4px 24px 4px 8px', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--white)', fontSize: '0.82rem', fontFamily: "'DM Sans', sans-serif", outline: 'none' }}
                          >
                            <option value="">Unassigned</option>
                            {storeList.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        ) : (
                          <span>{storeList.find(s => s.id === sel.store_id)?.name || sel.store_id || 'Unassigned'}</span>
                        )
                      ) : (
                        <span>{storeList.find(s => s.id === sel.store_id)?.name || 'Unassigned'}</span>
                      )}
                    </div>
                    {(() => {
                      const cleanNote = cleanOrderNotes(sel.notes);
                      if (!cleanNote) return null;
                      return (
                        <div style={{ marginTop: 8, padding: 12, background: '#fff', borderRadius: 8, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                          <strong>Note:</strong> {cleanNote}
                        </div>
                      );
                    })()}
                    {sel.status === 'cancelled' && (
                      <div style={{ marginTop: 12, padding: '12px 16px', background: 'rgba(239, 68, 68, 0.07)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: 10, fontSize: '0.85rem', color: '#dc2626' }}>
                        <div style={{ fontWeight: 800, textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: 0.5, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <AlertTriangle size={14} color="#dc2626" /> Cancellation Reason (Audit Log)
                        </div>
                        <div style={{ fontWeight: 600 }}>{sel.cancel_reason || 'No reason provided.'}</div>
                      </div>
                    )}
                  </div>
                </div>

                {/* ── Pre-Order Fulfilment & Snapshot ── */}
                {(() => {
                  const preInfo = deriveAdminPreorderInfo(sel);
                  if (!preInfo.isPreorder) return null;
                  const historyList = Array.isArray(sel.scheduling_history) ? sel.scheduling_history : [];
                  return (
                    <div style={{ background: 'rgba(59,130,246,0.04)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: 12, padding: 20, marginBottom: 20 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                        <h4 style={{ fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: 0.5, color: '#1d4ed8', margin: 0, fontWeight: 800 }}>
                          Pre-Order Fulfilment & Snapshot
                        </h4>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span className={`status-badge ${preInfo.badgeClass}`}>{preInfo.stageLabel}</span>
                          {preInfo.isOverdue && <span className="status-badge cancelled">Overdue / Attention</span>}
                        </div>
                      </div>

                      {sel.preorder_date_conflict_flagged && (
                        <div style={{ background: '#fee2e2', border: '1px solid #fecaca', borderRadius: 8, padding: '10px 12px', marginBottom: 12, fontSize: '0.8rem', color: '#991b1b', fontWeight: 700 }}>
                          ⚠️ Release-date conflict: Product release date was moved later than the customer's selected delivery date. Please coordinate with the customer and select a new delivery date.
                        </div>
                      )}

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: '0.85rem', marginBottom: 14 }}>
                        <div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Release Date</div>
                          <div style={{ fontWeight: 800, color: 'var(--text)', marginTop: 2 }}>
                            {preInfo.formattedReleaseDate || '—'}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Customer Delivery Date</div>
                          <div style={{ fontWeight: 800, color: preInfo.hasSelectedDate ? '#16a34a' : '#d97706', marginTop: 2 }}>
                            {preInfo.hasSelectedDate ? preInfo.formattedSelectedDate : 'Awaiting selection'}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Payment Status</div>
                          <div style={{ fontWeight: 800, color: sel.status === 'pending_payment' ? '#d97706' : '#16a34a', marginTop: 2 }}>
                            {sel.status === 'pending_payment' ? 'Awaiting Payment' : 'Paid'}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Fulfilment Status</div>
                          <div style={{ fontWeight: 800, color: 'var(--text)', marginTop: 2, textTransform: 'capitalize' }}>
                            {sel.status}
                          </div>
                        </div>
                      </div>

                      {canManageOrder && (
                        <div style={{ marginBottom: 14 }}>
                          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
                            Update Pre-Order Operational Stage
                          </label>
                          <CustomSelect
                            value={sel.preorder_status || preInfo.stageKey}
                            onChange={async (e) => {
                              const nextPreStatus = e.target.value;
                              let statusUpdate = undefined;
                              if (nextPreStatus === 'processing') statusUpdate = 'processing';
                              else if (nextPreStatus === 'dispatched') statusUpdate = 'shipped';
                              else if (nextPreStatus === 'delivered') statusUpdate = 'delivered';
                              const updates = { preorder_status: nextPreStatus, updated_at: new Date().toISOString() };
                              if (statusUpdate) {
                                Object.assign(updates, buildHarmonizedStatusPayload(statusUpdate));
                              }
                              const { error } = await supabase.from('orders').update(updates).eq('id', sel.id);
                              if (error && updates.status) {
                                await supabase.from('orders').update({ status: updates.status, updated_at: updates.updated_at }).eq('id', sel.id);
                              }
                              setOrders(prev => prev.map(o => o.id === sel.id ? { ...o, ...updates } : o));
                              setAllPreorders(prev => prev.map(o => o.id === sel.id ? { ...o, ...updates } : o));
                              showToast('Pre-Order Stage Updated', `Updated to ${nextPreStatus.replace(/_/g, ' ')}`, 'success');
                            }}
                            options={PREORDER_STATUS_OPTIONS}
                          />
                        </div>
                      )}

                      {historyList.length > 0 && (
                        <div style={{ borderTop: '1px dashed rgba(59,130,246,0.25)', paddingTop: 10 }}>
                          <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: '#1d4ed8', marginBottom: 6 }}>
                            Delivery Date Audit History ({historyList.length})
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 140, overflowY: 'auto' }}>
                            {historyList.map((h, idx) => (
                              <div key={idx} style={{ fontSize: '0.76rem', background: '#fff', border: '1px solid var(--border-subtle)', borderRadius: 6, padding: '6px 10px' }}>
                                <div style={{ fontWeight: 700, color: 'var(--text)' }}>
                                  {h.previous_date ? `${h.previous_date} → ` : ''}{h.new_date}
                                </div>
                                <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                                  By {h.actor || 'customer'} • {h.timestamp ? new Date(h.timestamp).toLocaleString() : ''}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* ── Dispatch-Capacity Surcharge Snapshot ── */}
                {(() => {
                  const isDed = Boolean(sel.requires_dedicated_dispatch || /\[Dedicated Dispatch/i.test(sel.notes || ''));
                  if (!isDed) return null;
                  const baseFee = sel.base_delivery_fee ? Number(sel.base_delivery_fee) : Math.round((Number(sel.delivery_fee) || 0) / 2);
                  return (
                    <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: 16, marginBottom: 20 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <h4 style={{ fontSize: '0.82rem', textTransform: 'uppercase', letterSpacing: 0.5, color: '#92400e', margin: 0, fontWeight: 800 }}>
                          Dedicated Dispatch Surcharge (2×)
                        </h4>
                        <span className="status-badge pending">2 Dispatch Boxes</span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: '#78350f', lineHeight: 1.45, marginBottom: 10 }}>
                        Order exceeds the single-rider dispatch box capacity (5 packs) and requires 2 dispatch boxes / a dedicated dispatch arrangement.
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: '0.82rem', background: '#fff', padding: '10px 12px', borderRadius: 8, border: '1px solid #fde68a' }}>
                        <div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Base Zone Delivery Fee</div>
                          <div style={{ fontWeight: 700 }}>{fmt(baseFee)}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Dedicated Dispatch Fee (2×)</div>
                          <div style={{ fontWeight: 800, color: 'var(--red)' }}>{fmt(sel.delivery_fee || 0)}</div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* ── Delivery Schedule ── */}
                <div style={{ background: '#fff', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 20, marginBottom: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.02)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <h4 style={{ fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)', margin: 0 }}>Delivery Schedule</h4>
                    {(sel.delivery_status === 'Rescheduled' || sel.delivery_status === 'Scheduled' || sel.scheduled_delivery_date || sel.notes?.includes('[Rescheduled]') || sel.notes?.includes('[Scheduled Delivery')) && (
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '3px 9px', borderRadius: 20, background: '#fef3c7', color: '#92400e' }}>
                        {sel.delivery_status === 'Scheduled' || (!sel.delivery_rescheduled_by && sel.scheduled_delivery_date) ? 'Scheduled Delivery' : 'Rescheduled'}
                      </span>
                    )}
                  </div>

                  <div style={{ fontSize: '0.9rem', color: '#111', marginBottom: 14 }}>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 4 }}>Current Delivery Date</div>
                    <div style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--text)' }}>
                      {sel.scheduled_delivery_date
                        ? new Date(`${sel.scheduled_delivery_date}T00:00:00`).toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
                        : new Date(sel.created_at).toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
                      }
                    </div>
                    {sel.delivery_rescheduled_by && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
                        Rescheduled by {sel.delivery_rescheduled_by} on {new Date(sel.delivery_rescheduled_at).toLocaleDateString()}
                      </div>
                    )}
                  </div>

                  {canManageOrder && (
                    !showReschedulePicker ? (
                      <button
                        onClick={() => { setShowReschedulePicker(true); setRescheduleDate(sel.scheduled_delivery_date || ''); setRescheduleErr(''); }}
                        style={{ padding: '8px 14px', borderRadius: 8, background: 'var(--card-bg2)', border: '1px solid var(--border-subtle)', color: 'var(--text)', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        <Clock size={14} /> Reschedule Delivery Date
                      </button>
                    ) : (
                      <div style={{ marginTop: 10 }}>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 6, color: 'var(--text)' }}>Select New Delivery Date:</label>
                        <DashCalendar
                          value={rescheduleDate}
                          onChange={val => { setRescheduleDate(typeof val === 'string' ? val : val?.start || ''); setRescheduleErr(''); }}
                          placeholder="Select new delivery date"
                          wrapperStyle={{ width: '100%' }}
                        />
                        {rescheduleErr && <div style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: 6, marginBottom: 8 }}>{rescheduleErr}</div>}
                        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                          <button
                            onClick={() => handleSaveReschedule(sel)}
                            disabled={rescheduling}
                            style={{ flex: 1, padding: '8px 12px', borderRadius: 8, background: 'var(--red)', color: '#fff', border: 'none', fontWeight: 800, fontSize: '0.82rem', cursor: rescheduling ? 'not-allowed' : 'pointer', opacity: rescheduling ? 0.6 : 1 }}
                          >
                            {rescheduling ? 'Saving...' : 'Save New Delivery Date'}
                          </button>
                          <button
                            onClick={() => { setShowReschedulePicker(false); setRescheduleErr(''); }}
                            disabled={rescheduling}
                            style={{ padding: '8px 12px', borderRadius: 8, background: '#fff', border: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )
                  )}
                </div>

              </div>
              <div className="dash-drawer-footer">
                <div style={{ width: 150, flexShrink: 0 }}>
                  <CustomSelect
                    value={sel.status}
                    onChange={e => {
                      if (e.target.value === 'cancelled') {
                        setCancelPrompt({
                          ids: [sel.id],
                          onConfirm: async (reason) => {
                            await updateStatusWithReason([sel.id], 'cancelled', reason);
                          }
                        });
                      } else {
                        updateStatus(sel.id, e.target.value);
                      }
                    }}
                    options={statuses.filter(s => s !== 'all' && s !== 'pending_payment' && s !== 'rescheduled' && (canCancelOrder || s !== 'cancelled')).map(s => ({ value: s, label: s }))}
                    disabled={!canManageOrder}
                  />
                </div>
                <button onClick={() => generateInvoice(sel)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--white)', border: '1px solid var(--border-subtle)', padding: '8px 16px', borderRadius: 8, fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem' }}>
                  <FileText size={15} /> Invoice
                </button>
                {canDeleteOrder && (
                  <button onClick={() => { setExpandedId(null); deleteOrder(sel.id); }} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fee2e2', color: '#991b1b', border: 'none', padding: '8px 16px', borderRadius: 8, fontWeight: 700, cursor: 'pointer', marginLeft: 'auto', fontSize: '0.85rem' }}>
                    <Trash2 size={15} /> Delete
                  </button>
                )}
              </div>
            </>
          );
        })()}
      </div>

      {/* ── New Manual Order Drawer ── */}
      <div
        className="dash-drawer checkout-drawer-premium"
        style={{
          transform: showNewOrder ? 'translateX(0)' : 'translateX(100%)',
          position: 'fixed', top: 0, right: 0, bottom: 0, width: '100%', maxWidth: 480,
          background: 'var(--card-bg)', zIndex: 10000,
          display: 'flex', flexDirection: 'column',
          transition: 'transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
          boxShadow: showNewOrder ? '-12px 0 48px rgba(0,0,0,0.1)' : 'none'
        }}
      >
        <div className="dash-drawer-header" style={{ padding: '24px 28px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--white)' }}>
          <h2 style={{ margin: 0, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Plus size={20} /> New Manual Order
          </h2>
          <button onClick={() => setShowNewOrder(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={24} /></button>
        </div>

        <div className="dash-drawer-content" style={{ flex: 1, overflowY: 'auto', padding: '24px 28px' }}>

          {/* Customer */}
          <h3 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>Customer</h3>
          <div className="form-row" style={{ marginBottom: 0 }}>
            <div className="form-group"><label>Name *</label><input value={newOrder.name} onChange={setField('name')} placeholder="Full name" style={{ padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', fontSize: '0.9rem', width: '100%', boxSizing: 'border-box' }} /></div>
            <div className="form-group"><label>Phone *</label><input value={newOrder.phone} onChange={setField('phone')} placeholder="+234 000 000 0000" style={{ padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', fontSize: '0.9rem', width: '100%', boxSizing: 'border-box' }} /></div>
          </div>
          <div className="form-row" style={{ marginBottom: 0 }}>
            <div className="form-group"><label>Email</label><input type="email" value={newOrder.email} onChange={setField('email')} placeholder="customer@email.com" style={{ padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', fontSize: '0.9rem', width: '100%', boxSizing: 'border-box' }} /></div>
            <div className="form-group"><label>Delivery Address</label><input value={newOrder.address} onChange={setField('address')} placeholder="Street / Pickup" style={{ padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', fontSize: '0.9rem', width: '100%', boxSizing: 'border-box' }} /></div>
          </div>

          {/* Order Details */}
          <h3 style={{ margin: '20px 0 12px 0', fontSize: '0.95rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, paddingTop: 20, borderTop: '1px solid var(--border-subtle)' }}>Order Details</h3>
          <div className="form-row" style={{ marginBottom: 0 }}>
            <div className="form-group">
              <label>Channel</label>
              <CustomSelect value={newOrder.channel} onChange={setField('channel')} options={CHANNELS.map(c => ({ value: c, label: c }))} />
            </div>
            <div className="form-group">
              <label>Payment Method</label>
              <CustomSelect value={newOrder.payment} onChange={setField('payment')} options={PAYMENT_METHODS.map(p => ({ value: p, label: p.replace(/_/g, ' ') }))} />
            </div>
          </div>
          <div className="form-row" style={{ marginBottom: 0 }}>
            <div className="form-group">
              <label>Order Date</label>
              <DashCalendar value={newOrder.orderDate} onChange={setField('orderDate')} placeholder="Select date" wrapperStyle={{ width: '100%' }} />
            </div>
            <div className="form-group">
              <label>Order Time</label>
              <input type="time" value={newOrder.orderTime} onChange={setField('orderTime')} style={{ padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', fontSize: '0.9rem', width: '100%', boxSizing: 'border-box' }} />
            </div>
          </div>
          {areas.length > 0 && (
            <div className="form-row" style={{ marginBottom: 0 }}>
              <div className="form-group">
                <label>Delivery Zone</label>
                <CustomSelect value={newOrder.zoneId} onChange={e => pickZone(e.target.value)} options={[{ value: '', label: '— Pickup / Free —' }, ...areas.map(a => ({ value: a.id, label: `${a.name} — ${fmt(a.price)}` }))]} />
              </div>
              <div className="form-group">
                <label>Delivery Fee</label>
                <input type="number" min="0" value={newOrder.deliveryFee} onChange={e => setNewOrder(f => ({ ...f, deliveryFee: e.target.value, zoneId: '' }))} placeholder="₦ 0" style={{ padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', fontSize: '0.9rem', width: '100%', boxSizing: 'border-box' }} />
              </div>
            </div>
          )}
          {storeList.length > 0 && (
            <div className="form-group">
              <label>Store</label>
              <CustomSelect value={newOrder.store} onChange={setField('store')} options={storeList.map(s => ({ value: s.id, label: s.name }))} />
            </div>
          )}

          {/* Items */}
          <h3 style={{ margin: '20px 0 12px 0', fontSize: '0.95rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, paddingTop: 20, borderTop: '1px solid var(--border-subtle)' }}>Items</h3>
          <div style={{ background: 'var(--black2)', padding: '12px 16px', borderRadius: 10, border: '1px solid var(--border-subtle)', marginBottom: 4 }}>
            {newOrder.items.map((item, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16, paddingBottom: 16, borderBottom: i < newOrder.items.length - 1 ? '1px dashed var(--border-subtle)' : 'none' }}>
                
                {/* Product Select */}
                {products.length > 0 && (
                  <div style={{ width: '100%' }}>
                    <CustomSelect
                      value={item.product}
                      onChange={e => e.target.value ? pickProduct(i, e.target.value) : updateItemField(i, 'product', '')}
                      options={[{ value: '', label: '— Custom Product —' }, ...products.map(p => ({
                        value: p.id,
                        label: p.is_active === false ? `${p.name} (Hidden / Out of Stock)` : p.name
                      }))]}
                    />
                  </div>
                )}
                
                {/* Item Name */}
                <div style={{ width: '100%' }}>
                  <input value={item.name} onChange={e => updateItemField(i, 'name', e.target.value)} placeholder="Item Name" style={{ width: '100%', boxSizing: 'border-box', padding: '10px 14px', fontSize: '0.9rem', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--white)', color: 'var(--text)' }} />
                </div>

                {/* Qty, Price, Delete */}
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: '1px solid var(--border-subtle)', borderRadius: 8, overflow: 'hidden', background: 'var(--white)', padding: '2px 4px', height: 42 }}>
                    <button type="button" onClick={() => updateItemField(i, 'qty', Math.max(1, Number(item.qty) - 1))} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 12px', fontSize: '1.2rem', fontWeight: 700, color: 'var(--text)', height: '100%' }}>−</button>
                    <span style={{ fontWeight: 800, fontSize: '0.9rem', minWidth: 24, textAlign: 'center' }}>{item.qty}</span>
                    <button type="button" onClick={() => updateItemField(i, 'qty', Number(item.qty) + 1)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 12px', fontSize: '1.2rem', fontWeight: 700, color: 'var(--text)', height: '100%' }}>+</button>
                  </div>
                  <input type="number" value={item.price} onChange={e => updateItemField(i, 'price', e.target.value)} placeholder="Price" style={{ flex: 1, height: 42, boxSizing: 'border-box', padding: '0 14px', fontSize: '0.9rem', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--white)', color: 'var(--text)' }} />
                  <button type="button" onClick={() => removeItemRow(i)} style={{ height: 42, width: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--white)', border: '1px solid var(--border-subtle)', borderRadius: 8, color: newOrder.items.length > 1 ? '#991b1b' : 'var(--border-subtle)', cursor: newOrder.items.length > 1 ? 'pointer' : 'default', flexShrink: 0 }} disabled={newOrder.items.length === 1}><Trash2 size={16} /></button>
                </div>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
              <button type="button" onClick={addItemRow} style={{ background: 'var(--card-bg)', border: '1px solid var(--border-subtle)', borderRadius: 6, padding: '5px 12px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}><Plus size={13} /> Add Item</button>
              <span style={{ fontWeight: 800, color: 'var(--red)', fontSize: '0.9rem' }}>Subtotal: {fmt(itemsSubtotal)}</span>
            </div>
          </div>

          {/* Notes */}
          <div className="form-group" style={{ marginTop: 16 }}>
            <label>Notes (optional)</label>
            <textarea value={newOrder.notes} onChange={setField('notes')} placeholder="Any extra details..." style={{ minHeight: 72, padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', fontSize: '0.9rem', width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' }} />
          </div>

        </div>

        <div className="dash-drawer-footer" style={{ padding: '20px 28px', borderTop: '1px solid var(--border-subtle)', background: 'var(--white)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Subtotal</span>
            <span style={{ fontWeight: 600 }}>{fmt(itemsSubtotal)}</span>
          </div>
          {Number(newOrder.deliveryFee) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Delivery</span>
              <span style={{ fontWeight: 600 }}>{fmt(newOrder.deliveryFee)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, paddingTop: 10, borderTop: '1px dashed var(--border-subtle)' }}>
            <span style={{ fontWeight: 800, fontSize: '1.1rem' }}>Total</span>
            <span style={{ fontWeight: 900, fontSize: '1.3rem', color: 'var(--red)' }}>{fmt(newOrderTotal)}</span>
          </div>
          <button
            className="btn-primary"
            onClick={handleSaveNewOrder}
            disabled={savingNew || !newOrder.name.trim() || !newOrder.phone.trim() || newOrderTotal === 0}
            style={{ width: '100%', padding: '14px', fontSize: '1rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8 }}
          >
            {savingNew ? <Loader2 size={18} className="spin" /> : <><CheckCircle size={18} /> Save Order</>}
          </button>
        </div>
      </div>
      {showNewOrder && <div className="dash-drawer-overlay open" onClick={() => setShowNewOrder(false)}></div>}

      {/* ── Bulk Orders Drawer ── */}
      <div
        className="dash-drawer checkout-drawer-premium"
        style={{
          transform: showBulkOrder ? 'translateX(0)' : 'translateX(100%)',
          position: 'fixed', top: 0, right: 0, bottom: 0, width: '100%', maxWidth: 720,
          background: 'var(--card-bg)', zIndex: 10000,
          display: 'flex', flexDirection: 'column',
          transition: 'transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
          boxShadow: showBulkOrder ? '-12px 0 48px rgba(0,0,0,0.1)' : 'none'
        }}
      >
        <div className="dash-drawer-header" style={{ padding: '24px 28px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--white)' }}>
          <div>
            <h2 style={{ margin: '0 0 4px 0', fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Plus size={20} /> Bulk Add Orders
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>Speedily record multiple different offline orders.</p>
          </div>
          <button onClick={() => setShowBulkOrder(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={24} /></button>
        </div>

        <div className="dash-drawer-content" style={{ flex: 1, overflowY: 'auto', padding: '24px 28px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {bulkOrders.map((bo, oIdx) => {
              const subtotal = bo.items.reduce((s, i) => s + (Number(i.qty) * Number(i.price) || 0), 0);
              const total = subtotal;
              return (
                <div key={oIdx} style={{ background: 'var(--black2)', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 20, position: 'relative' }}>
                  {bulkOrders.length > 1 && (
                    <button onClick={() => removeBulkOrder(oIdx)} style={{ position: 'absolute', top: 12, right: 12, background: '#fee2e2', border: 'none', color: '#991b1b', width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                      <Trash2 size={14} />
                    </button>
                  )}
                  <h4 style={{ margin: '0 0 16px 0', fontSize: '0.95rem' }}>Order #{oIdx + 1}</h4>
                  
                  <div className="form-row" style={{ marginBottom: 12 }}>
                    <div className="form-group"><input value={bo.name} onChange={e => updateBulkOrder(oIdx, 'name', e.target.value)} placeholder="Customer Name *" style={{ padding: '10px 14px' }} /></div>
                    <div className="form-group"><input value={bo.phone} onChange={e => updateBulkOrder(oIdx, 'phone', e.target.value)} placeholder="Phone *" style={{ padding: '10px 14px' }} /></div>
                    <div className="form-group">
                      <CustomSelect
                        value={bo.channel}
                        onChange={e => updateBulkOrder(oIdx, 'channel', e.target.value)}
                        options={CHANNELS.map(c => ({ value: c, label: c }))}
                      />
                    </div>
                  </div>

                  <div className="form-row" style={{ marginBottom: 12 }}>
                    <div className="form-group">
                      <CustomSelect
                        value={bo.payment}
                        onChange={e => updateBulkOrder(oIdx, 'payment', e.target.value)}
                        options={PAYMENT_METHODS.map(p => ({ value: p, label: p.replace(/_/g, ' ') }))}
                      />
                    </div>
                    <div className="form-group"><input value={bo.address} onChange={e => updateBulkOrder(oIdx, 'address', e.target.value)} placeholder="Delivery Address / Pickup" style={{ padding: '10px 14px' }} /></div>
                    {areas.length > 0 && (
                      <div className="form-group">
                        <CustomSelect
                          value={bo.zoneId}
                          onChange={e => pickBulkZone(oIdx, e.target.value)}
                          options={[
                            { value: '', label: '— No delivery fee —' },
                            ...areas.map(a => ({ value: a.id, label: `${a.name} — ${fmt(a.price)}` }))
                          ]}
                        />
                      </div>
                    )}
                  </div>

                  <div style={{ background: 'var(--black)', padding: '12px 16px', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <label style={{ display: 'block', fontWeight: 700, fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>Items</label>
                    {bo.items.map((item, iIdx) => (
                      <div key={iIdx} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12, paddingBottom: 12, borderBottom: iIdx < bo.items.length - 1 ? '1px dashed var(--border-subtle)' : 'none' }}>
                        <div style={{ flex: '1 1 100%', display: 'flex', gap: 8 }}>
                          {products.length > 0 ? (
                            <div style={{ flex: 1 }}>
                              <CustomSelect
                                value={item.product}
                                onChange={e => e.target.value ? pickBulkProduct(oIdx, iIdx, e.target.value) : updateBulkItemField(oIdx, iIdx, 'product', '')}
                                options={[
                                  { value: '', label: '— Custom Product —' },
                                  ...products.map(p => ({
                                    value: p.id,
                                    label: p.is_active === false ? `${p.name} (Hidden / Out of Stock)` : p.name
                                  }))
                                ]}
                              />
                            </div>
                          ) : <div />}
                          <input value={item.name} onChange={e => updateBulkItemField(oIdx, iIdx, 'name', e.target.value)} placeholder="Item Name" style={{ flex: 1, padding: '8px 10px', fontSize: '0.85rem', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--white)' }} />
                        </div>
                        <div style={{ flex: '1 1 100%', display: 'flex', gap: 8, alignItems: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: '1px solid var(--border-subtle)', borderRadius: 6, overflow: 'hidden', background: 'var(--white)', padding: '2px 4px', height: 38 }}>
                            <button type="button" onClick={() => updateBulkItemField(oIdx, iIdx, 'qty', Math.max(1, Number(item.qty) - 1))} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 10px', fontSize: '1rem', fontWeight: 700, color: 'var(--text)' }}>−</button>
                            <span style={{ minWidth: 20, textAlign: 'center', fontWeight: 800, fontSize: '0.85rem' }}>{item.qty}</span>
                            <button type="button" onClick={() => updateBulkItemField(oIdx, iIdx, 'qty', Number(item.qty) + 1)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 10px', fontSize: '1rem', fontWeight: 700, color: 'var(--text)' }}>+</button>
                          </div>
                          <input type="number" value={item.price} onChange={e => updateBulkItemField(oIdx, iIdx, 'price', e.target.value)} placeholder="Price" style={{ flex: 1, padding: '8px 10px', height: 38, fontSize: '0.85rem', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--white)' }} />
                          <button type="button" onClick={() => removeBulkItemRow(oIdx, iIdx)} style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', padding: 4 }}><Trash2 size={16}/></button>
                        </div>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                      <button type="button" onClick={() => addBulkItemRow(oIdx)} style={{ background: 'var(--white)', border: '1px solid var(--border-subtle)', borderRadius: 6, padding: '6px 12px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}><Plus size={14} /> Add Item</button>
                      <div style={{ fontWeight: 800, color: 'var(--red)', fontSize: '0.95rem' }}>Total: {fmt(total)}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="dash-drawer-footer" style={{ padding: '20px 28px', borderTop: '1px solid var(--border-subtle)', background: 'var(--white)', display: 'flex', gap: 12 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={addBulkOrder}
            style={{ flex: 1, padding: '13px', display: 'flex', justifyContent: 'center', gap: 6, alignItems: 'center', fontWeight: 700 }}
          >
            <Plus size={16} /> New Empty Order
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleSaveBulkOrders}
            disabled={savingBulk || !bulkOrders.some(bo => bo.name.trim() && bo.phone.trim() && bo.items.some(i => i.name.trim() && Number(i.price) > 0))}
            style={{ flex: 1.5, padding: '13px', display: 'flex', justifyContent: 'center', gap: 6, alignItems: 'center', fontWeight: 700 }}
          >
            {savingBulk ? <Loader2 size={16} className="spin" /> : <><CheckCircle size={16} /> Save Valid Orders ({bulkOrders.filter(bo => bo.name.trim() && bo.phone.trim() && bo.items.some(i => i.name.trim() && Number(i.price) > 0)).length})</>}
          </button>
        </div>
      </div>
      {showBulkOrder && <div className="dash-drawer-overlay open" onClick={() => setShowBulkOrder(false)}></div>}

      {/* Floating Bulk Actions Bar (Active Orders) */}
      <BulkActionBar 
        selectedCount={selectedIds.length} 
        onDeselectAll={() => setSelectedIds([])}
        actions={[
          ...['pending', 'processing', 'shipped', 'delivered', ...(canCancelOrder ? ['cancelled'] : [])].map(st => ({
            type: 'status',
            label: st,
            onClick: () => {
              if (st === 'cancelled') {
                setCancelPrompt({
                  ids: [...selectedIds],
                  onConfirm: async (reason) => {
                    await updateStatusWithReason([...selectedIds], 'cancelled', reason);
                  }
                });
              } else {
                handleBulkStatusUpdate(st);
              }
            }
          })),
          ...(canDeleteOrder ? [{ type: 'delete', label: 'Delete', onClick: handleBulkDelete }] : [])
        ]}
      />

      <style>{`
        @keyframes pulseGlow {
          0% { box-shadow: 0 0 0 0 rgba(192, 32, 31, 0.4); }
          70% { box-shadow: 0 0 0 10px rgba(192, 32, 31, 0); }
          100% { box-shadow: 0 0 0 0 rgba(192, 32, 31, 0); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>

      {cancelPrompt && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.4)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
          animation: 'fadeIn 0.25s ease-out'
        }}>
          <div style={{
            background: 'var(--white)',
            border: '1px solid var(--border-subtle)',
            boxShadow: '0 20px 50px rgba(0,0,0,0.12)',
            borderRadius: 20,
            padding: '32px 28px',
            width: '100%',
            maxWidth: 440,
            transform: 'scale(1)',
            transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
            position: 'relative'
          }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: 20 }}>
              <div style={{
                background: 'rgba(192, 32, 31, 0.08)',
                color: 'var(--red)',
                width: 56,
                height: 56,
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
                border: '1px solid rgba(192, 32, 31, 0.22)',
                animation: 'pulseGlow 2s infinite'
              }}>
                <AlertTriangle size={28} />
              </div>
              <h3 style={{
                margin: 0,
                fontSize: '1.35rem',
                fontWeight: 900,
                color: 'var(--text)',
                fontFamily: "'Mona Sans', sans-serif",
                letterSpacing: -0.3
              }}>
                Cancel Order Audit
              </h3>
              <p style={{
                margin: '8px 0 0 0',
                fontSize: '0.86rem',
                color: 'var(--text-muted)',
                lineHeight: 1.4,
                fontFamily: "'DM Sans', sans-serif"
              }}>
                Please state the reason for cancelling order {cancelPrompt.ids.length === 1 ? `#${cancelPrompt.ids[0]}` : `(${cancelPrompt.ids.length} selected)`}. This is required for audit logs.
              </p>
            </div>

            <div style={{ marginBottom: 24 }}>
              <textarea
                placeholder="Type reason here (e.g. Out of stock, Customer request, duplicate order)..."
                onChange={(e) => setCancelPrompt(prev => ({ ...prev, reason: e.target.value }))}
                value={cancelPrompt.reason || ''}
                style={{
                  width: '100%',
                  height: 110,
                  background: 'var(--black)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: 14,
                  fontSize: '0.9rem',
                  color: 'var(--text)',
                  fontFamily: "'DM Sans', sans-serif",
                  outline: 'none',
                  resize: 'none',
                  boxSizing: 'border-box',
                  transition: 'all 0.25s',
                  boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.02)'
                }}
                onFocus={(e) => {
                  e.target.style.border = '1px solid var(--red)';
                  e.target.style.background = 'var(--white)';
                  e.target.style.boxShadow = '0 0 0 3px rgba(192,32,31,0.1), inset 0 1px 3px rgba(0,0,0,0.02)';
                }}
                onBlur={(e) => {
                  e.target.style.border = '1px solid var(--border-subtle)';
                  e.target.style.background = 'var(--black)';
                  e.target.style.boxShadow = 'inset 0 1px 3px rgba(0,0,0,0.02)';
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setCancelPrompt(null)}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--white)',
                  color: 'var(--text-muted)',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  fontFamily: "'DM Sans', sans-serif",
                  transition: 'all 0.2s'
                }}
                onMouseEnter={(e) => { e.target.style.background = 'var(--black2)'; e.target.style.color = 'var(--text)'; }}
                onMouseLeave={(e) => { e.target.style.background = 'var(--white)'; e.target.style.color = 'var(--text-muted)'; }}
              >
                Go Back
              </button>
              <button
                onClick={() => {
                  if (cancelPrompt.reason?.trim()) {
                    cancelPrompt.onConfirm(cancelPrompt.reason.trim());
                    setCancelPrompt(null);
                  }
                }}
                disabled={!cancelPrompt.reason?.trim()}
                style={{
                  flex: 1.5,
                  padding: '12px',
                  borderRadius: 12,
                  border: 'none',
                  background: cancelPrompt.reason?.trim() ? 'var(--red)' : 'var(--black3)',
                  color: cancelPrompt.reason?.trim() ? '#fff' : 'var(--gray-light)',
                  fontWeight: 800,
                  fontSize: '0.85rem',
                  cursor: cancelPrompt.reason?.trim() ? 'pointer' : 'not-allowed',
                  fontFamily: "'DM Sans', sans-serif",
                  transition: 'all 0.25s',
                  boxShadow: cancelPrompt.reason?.trim() ? '0 4px 12px rgba(192,32,31,0.2)' : 'none'
                }}
              >
                Log Cancellation
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal 
        isOpen={!!confirmAction} 
        onClose={() => setConfirmAction(null)} 
        {...confirmAction} 
      />
    </div>
  );
}
