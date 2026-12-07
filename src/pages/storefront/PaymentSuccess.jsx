import React, { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bell, CheckCircle, Loader2, Clock } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { usePwaInstall } from '../../context/PwaInstallContext';
import { useToast } from '../../context/ToastContext';
import { publicSupabase } from '../../lib/supabase';
import { trackPurchase } from '../../lib/analytics';
import { DELIVERY_PIN_ENABLED } from '../../lib/orderDisplay';
import { saveLastOrderForTracking } from '../../lib/checkoutUtils';
import { readCustomerProfile, writeCustomerProfile } from '../../lib/onboardingProfile';
import {
  getPushSupportState,
  showLocalOrderNotification,
  subscribeDeviceToPush,
  syncExistingPushSubscription,
} from '../../lib/pushNotifications';

const SUPABASE_URL      = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Exponential backoff polling schedule (2s -> 4s -> 8s -> 15s) plus scoped per-order listener.
// Webhook is the authoritative payment source of truth; client never broadcasts to ops channel.
const BACKOFF_MS = [2000, 4000, 8000, 15000];
const FIRST_PHASE_MS = 28000;
const MAX_WAIT_MS = 60000;

export default function PaymentSuccess() {
  const [params] = useSearchParams();
  const reference = params.get('reference') || params.get('trxref') || '';
  const { clearCart, removeItem, markConverted } = useCart();
  const { customer } = useCustomerAuth();
  const { isIos, isStandalone } = usePwaInstall();
  const { showToast } = useToast();
  const [state, setState] = useState(reference ? 'checking' : 'noref');
  const [orderId, setOrderId] = useState(null);
  const [deliveryPin, setDeliveryPin] = useState(null);
  const [orderContact, setOrderContact] = useState({ phone: '', email: '' });
  const [pushStatus, setPushStatus] = useState(() => getPushSupportState({ isIos, isStandalone }));
  const [pushBusy, setPushBusy] = useState(false);
  const clearedRef = useRef(false);

  useEffect(() => {
    if (!reference) return;
    let stopped = false;
    let verifyFired = false;
    let attempt = 0;
    let timerId = null;
    let scopedChannel = null;
    const startedAt = Date.now();

    const confirmPaid = (id, orderData = {}) => {
      if (stopped) return;
      setOrderId(id);
      setDeliveryPin(orderData?.delivery_pin || null);
      setOrderContact({
        phone: orderData?.customer_phone || '',
        email: orderData?.customer_email || '',
      });
      setState('paid');

      saveLastOrderForTracking({
        orderId: id,
        contact: orderData?.customer_phone || orderData?.customer_email || '',
        phone: orderData?.customer_phone || '',
        email: orderData?.customer_email || '',
        total: orderData?.total || 0,
      });

      if (orderData?.customer_phone || orderData?.customer_email) {
        const existingProfile = readCustomerProfile();
        if (!existingProfile?.phone || !existingProfile?.email) {
          const nameParts = String(orderData?.customer_name || '').trim().split(/\s+/);
          writeCustomerProfile({
            ...(existingProfile || {}),
            phone: existingProfile?.phone || orderData?.customer_phone || '',
            email: existingProfile?.email || orderData?.customer_email || '',
            firstName: existingProfile?.firstName || nameParts[0] || '',
            lastName: existingProfile?.lastName || nameParts.slice(1).join(' ') || '',
          });
        }
      }

      syncExistingPushSubscription({
        customerPhone: orderData?.customer_phone,
        customerEmail: orderData?.customer_email,
        customer,
      });

      showLocalOrderNotification({
        title: `Order ${id} confirmed!`,
        body: 'Payment received — our kitchen has started preparing your order.',
        orderId: id,
        url: `/orders/${encodeURIComponent(id)}`,
      });

      if (!clearedRef.current) {
        clearedRef.current = true;
        if (markConverted) markConverted(id);

        let pendingAmount;
        let pendingItems;
        let pendingCustomer;
        let pendingOrderItems;
        let pendingSingleItemId = null;
        try {
          const pendingStr = sessionStorage.getItem('pending_paystack_order');
          if (pendingStr) {
            const parsed = JSON.parse(pendingStr);
            if (!parsed.orderId || String(parsed.orderId) === String(id)) {
              pendingAmount = parsed.amount;
              pendingItems = parsed.numItems;
              pendingCustomer = parsed.customer;
              pendingOrderItems = Array.isArray(parsed.items) ? parsed.items : undefined;
              pendingSingleItemId = parsed.singleItemId ?? null;
            }
          }
          sessionStorage.removeItem('pending_paystack_order');
          sessionStorage.removeItem('smokeyhut_checkout_idempotency');
        } catch {
          /* ignore storage errors */
        }

        if (pendingSingleItemId) {
          removeItem(pendingSingleItemId);
        } else {
          clearCart();
        }

        if (!pendingCustomer) {
          try {
            const backup = localStorage.getItem(`pending_snap_customer_${id}`);
            if (backup) {
              pendingCustomer = JSON.parse(backup);
              localStorage.removeItem(`pending_snap_customer_${id}`);
            }
          } catch {
            /* ignore storage errors */
          }
        }

        if (!pendingOrderItems) {
          try {
            const backupItems = localStorage.getItem(`pending_order_items_${id}`);
            if (backupItems) {
              const parsedItems = JSON.parse(backupItems);
              if (Array.isArray(parsedItems)) pendingOrderItems = parsedItems;
              localStorage.removeItem(`pending_order_items_${id}`);
            }
          } catch {
            /* ignore storage errors */
          }
        } else {
          try {
            localStorage.removeItem(`pending_order_items_${id}`);
          } catch {}
        }

        const finalItems = pendingOrderItems || (Array.isArray(orderData?.order_items) ? orderData.order_items : []);
        const finalAmount = pendingAmount ?? (orderData?.total != null ? Number(orderData.total) : undefined);
        let finalCustomer = pendingCustomer;
        if (!finalCustomer && (orderData?.customer_email || orderData?.customer_phone || orderData?.customer_name)) {
          const nameParts = (orderData.customer_name || '').trim().split(/\s+/);
          finalCustomer = {
            email: orderData.customer_email || '',
            phone: orderData.customer_phone || '',
            firstName: nameParts[0] || '',
            lastName: nameParts.slice(1).join(' ') || '',
          };
        }

        trackPurchase({
          orderId: id,
          total: finalAmount,
          itemsCount: pendingItems,
          items: finalItems,
          currency: 'NGN',
          customer: finalCustomer,
        });
      }
    };

    const ensureScopedListener = (id) => {
      if (!id || scopedChannel) return;
      scopedChannel = publicSupabase
        .channel(`customer:order:${id}`)
        .on('broadcast', { event: 'payment_confirmed' }, () => {
          tick();
        })
        .subscribe();
    };

    const tick = async () => {
      if (stopped) return;
      const { data } = await publicSupabase.rpc('get_payment_status', { p_ref: reference });
      if (stopped) return;

      if (data?.order_id) {
        ensureScopedListener(data.order_id);
      }

      if (data?.paid) {
        confirmPaid(data.order_id, data);
        return;
      }

      const elapsed = Date.now() - startedAt;
      if (elapsed > FIRST_PHASE_MS && !verifyFired) {
        verifyFired = true;
        try {
          await fetch(`${SUPABASE_URL}/functions/v1/verify-payment`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
              apikey: SUPABASE_ANON_KEY,
            },
            body: JSON.stringify({ reference }),
          });
        } catch {
          // backup verify failed silently; backoff poll continues
        }
      }

      if (elapsed > MAX_WAIT_MS) {
        setState('processing');
        return;
      }

      const delay = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
      attempt += 1;
      timerId = setTimeout(tick, delay);
    };

    tick();

    return () => {
      stopped = true;
      if (timerId) clearTimeout(timerId);
      if (scopedChannel) publicSupabase.removeChannel(scopedChannel);
    };
  }, [reference]); // eslint-disable-line react-hooks/exhaustive-deps

  const box = { minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 20 };

  if (state === 'noref') {
    return (
      <div style={box}><div>
        <h2 style={{ fontWeight: 900 }}>Missing payment reference</h2>
        <p style={{ color: '#888', margin: '10px 0 20px' }}>If you completed a payment, you&apos;ll receive a confirmation email shortly.</p>
        <Link to="/menu" className="btn-primary">Back to Menu</Link>
      </div></div>
    );
  }

  if (state === 'paid') {
    const handleEnableAlerts = async () => {
      if (pushBusy) return;
      setPushBusy(true);
      try {
        const res = await subscribeDeviceToPush({
          customerPhone: orderContact.phone,
          customerEmail: orderContact.email,
          customer,
        });
        if (res.ok) {
          setPushStatus('granted');
          showToast('Alerts enabled', 'We will notify your device as your order moves.', 'success');
          if (orderId) {
            showLocalOrderNotification({
              title: `Order ${orderId} confirmed!`,
              body: 'Live alerts enabled — we will notify you as your order moves.',
              orderId,
              url: `/orders/${encodeURIComponent(orderId)}`,
            });
          }
        } else {
          setPushStatus(getPushSupportState({ isIos, isStandalone }));
          showToast('Alerts not enabled', 'You can turn on alerts anytime from the Home bell icon.', 'info');
        }
      } finally {
        setPushBusy(false);
      }
    };

    return (
      <div style={box}><div>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}><CheckCircle size={64} color="#16a34a" /></div>
        <h2 style={{ fontWeight: 900 }}>Payment confirmed!</h2>
        <p style={{ color: '#555', margin: '10px 0 4px' }}>Your order <strong style={{ color: '#c0201f' }}>{orderId}</strong> is being prepared.</p>
        <p style={{ color: '#888', fontSize: '0.85rem', marginBottom: 20 }}>
          A confirmation email is on its way. Track live preparation and rider progress anytime from your Orders screen.
        </p>
        {DELIVERY_PIN_ENABLED && deliveryPin && (
          <div
            data-testid="delivery-pin-card"
            style={{
              margin: '0 auto 20px',
              padding: '14px 16px',
              borderRadius: 14,
              background: '#fff7ed',
              border: '1px solid #fed7aa',
              maxWidth: 380,
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#9a3412' }}>
              Delivery Confirmation PIN
            </div>
            <div style={{ fontSize: '2rem', fontWeight: 900, letterSpacing: '0.22em', color: '#c0201f', margin: '4px 0' }}>
              {deliveryPin}
            </div>
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#7c2d12', lineHeight: 1.4 }}>
              Share this 4-digit PIN with your rider only when your order arrives.
            </p>
          </div>
        )}
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link to="/menu" className="btn-secondary">Back to Menu</Link>
          {orderId && (
            <Link to={`/orders?order=${encodeURIComponent(orderId)}`} className="btn-primary" style={{ textDecoration: 'none' }}>
              Track Order Live →
            </Link>
          )}
        </div>
        {(pushStatus === 'default' || pushStatus === 'ios_install_required') && (
          <div style={{
            marginTop: 22,
            padding: '14px 16px',
            borderRadius: 14,
            background: '#fafaf9',
            border: '1px solid #e7e5e4',
            maxWidth: 380,
            marginLeft: 'auto',
            marginRight: 'auto',
            textAlign: 'left',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <Bell size={18} color="#c0201f" />
              <strong style={{ fontSize: '0.92rem', color: '#1c1917' }}>
                Get real-time rider &amp; delivery alerts
              </strong>
            </div>
            {pushStatus === 'ios_install_required' ? (
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#57534e', lineHeight: 1.45 }}>
                On iPhone, tap <strong>Share → Add to Home Screen</strong> and open Smokeyhut from your Home Screen to receive live push notifications.
              </p>
            ) : (
              <button
                type="button"
                disabled={pushBusy}
                onClick={handleEnableAlerts}
                style={{
                  marginTop: 4,
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#1c1917',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                {pushBusy ? 'Enabling alerts...' : 'Enable Device Push Alerts'}
              </button>
            )}
          </div>
        )}
      </div></div>
    );
  }

  if (state === 'processing') {
    return (
      <div style={box}><div>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}><Clock size={64} color="#f59e0b" /></div>
        <h2 style={{ fontWeight: 900 }}>Payment is processing…</h2>
        <p style={{ color: '#555', margin: '10px 0 20px', maxWidth: 420 }}>
          We&apos;re confirming your payment with Paystack. Do not pay twice — keep reference <strong>{reference}</strong>.
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link to="/orders" className="btn-primary">Track Order</Link>
          <Link to="/menu" className="btn-secondary">Back to Menu</Link>
        </div>
      </div></div>
    );
  }

  return (
    <div style={box}><div>
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}><Loader2 size={48} className="spin" color="#c0201f" /></div>
      <h2 style={{ fontWeight: 900 }}>Confirming your payment…</h2>
      <p style={{ color: '#888', marginTop: 8 }}>This usually takes just a few seconds.</p>
    </div></div>
  );
}
