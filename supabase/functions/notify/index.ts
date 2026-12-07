import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { buildOrderPushPayload, normalizePhoneForPush } from "../_shared/webpush.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-hook-secret',
};

const RESEND_API_KEY     = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM_EMAIL         = Deno.env.get('FROM_EMAIL') ?? 'Smokeyhut Delight <orders@smokeyhutdelight.com>';
const SUPABASE_URL       = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const VAPID_PUBLIC_KEY   = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE_KEY  = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const VAPID_SUBJECT      = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:Smokeyhut04@gmail.com';
const NOTIFY_HOOK_SECRET = Deno.env.get('NOTIFY_HOOK_SECRET') ?? '';

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

// Statuses where customer is notified
const DELIVERY_STATUSES = new Set(['shipped']);

// Status copy for order progress emails
const STATUS_INFO: Record<string, { subject: string; heading: string; body: string }> = {
  pending: {
    subject: 'Order Received',
    heading: 'New order is pending',
    body: 'A new order has been placed and is waiting to be processed.',
  },
  processing: {
    subject: 'Order Processing',
    heading: 'Your order is being processed',
    body: 'We have received your order and our team is getting it ready for you.',
  },
  shipped: {
    subject: 'Order Shipped',
    heading: 'Your order is on the way!',
    body: 'Your order has been picked up by our delivery team and is heading to you.',
  },
  out_for_delivery: {
    subject: 'Out for Delivery',
    heading: 'Your rider is on the way',
    body: 'Your rider is heading to your address right now. Please be available to receive your order.',
  },
  arrived: {
    subject: 'Order Arrived',
    heading: 'Your order has arrived',
    body: 'Your order has arrived at your location. Enjoy your meal!',
  },
  delivered: {
    subject: 'Order Delivered',
    heading: 'Order delivered!',
    body: 'Your order has been delivered successfully. Thank you for choosing Smokeyhut Delight! We hope you enjoy every bite.',
  },
};

// ── Email ─────────────────────────────────────────────────────────────────────

function buildEmail(heading: string, body: string, orderId?: string, extra?: string): string {
  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:20px;background:#111;font-family:Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#1a1a1a;border-radius:12px;overflow:hidden">
    <div style="background:#c0201f;padding:24px 32px;text-align:center">
      <h1 style="margin:0;color:#fff;font-size:1.3rem;letter-spacing:0.03em">Smokeyhut Delight</h1>
    </div>
    <div style="padding:32px">
      <h2 style="color:#fff;margin-top:0;font-size:1.35rem">${heading}</h2>
      <p style="color:#bbb;line-height:1.8;margin-bottom:20px">${body}</p>
      ${orderId ? `<div style="background:#111;border-radius:8px;padding:14px 18px;margin-bottom:20px;font-size:0.9rem">
        <span style="color:#888">Order Reference: </span>
        <strong style="color:#fff;font-family:monospace">${orderId}</strong>
      </div>` : ''}
      ${extra ?? ''}
    </div>
    <div style="padding:16px 32px;background:#0d0d0d;text-align:center;font-size:0.75rem;color:#555">
      Smokeyhut Delight &middot; Lagos, Nigeria
    </div>
  </div>
</body>
</html>`;
}

async function sendEmail(to: string, subject: string, html: string, cc?: string[]): Promise<void> {
  if (!RESEND_API_KEY) return;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${RESEND_API_KEY}` },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to,
      ...(cc?.length ? { cc } : {}),
      subject: `${subject} — Smokeyhut Delight`,
      html,
    }),
  });
}

// ── Handler ───────────────────────────────────────────────────────────────────

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const payload = await req.json();

    // ── 0. Real-Time Customer Web Push (Order Lifecycle Trigger) ──
    if (payload.type === 'order_status_push' && payload.table === 'orders' && payload.record) {
      if (NOTIFY_HOOK_SECRET) {
        const providedSecret = req.headers.get('x-hook-secret') ?? '';
        if (providedSecret !== NOTIFY_HOOK_SECRET) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
        return new Response(JSON.stringify({ ok: false, skipped: 'push_not_configured' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const pushPayload = buildOrderPushPayload(payload.record, payload.old_record ?? {});
      if (!pushPayload) {
        return new Response(JSON.stringify({ ok: true, skipped: 'no_customer_facing_change' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
      const orFilters: string[] = [];

      if (payload.record.user_id) {
        orFilters.push(`user_id.eq.${payload.record.user_id}`);
      }
      const { normalized } = normalizePhoneForPush(payload.record.customer_phone);
      if (normalized) {
        orFilters.push(`customer_phone.eq.${normalized}`);
      }
      const cleanEmail = String(payload.record.customer_email ?? '').trim().toLowerCase();
      if (cleanEmail) {
        orFilters.push(`customer_email.ilike.${cleanEmail}`);
      }

      if (orFilters.length === 0) {
        return new Response(JSON.stringify({ ok: true, sent: 0 }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: subs, error: subErr } = await admin
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth')
        .eq('is_active', true)
        .or(orFilters.join(','));

      if (subErr || !subs?.length) {
        return new Response(JSON.stringify({ ok: true, sent: 0, error: subErr?.message ?? null }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      let sent = 0;
      let deactivated = 0;
      const bodyStr = JSON.stringify(pushPayload);

      await Promise.all(
        subs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              bodyStr
            );
            sent += 1;
            await admin
              .from('push_subscriptions')
              .update({ last_used_at: new Date().toISOString(), last_error: null })
              .eq('id', sub.id);
          } catch (err) {
            const statusCode = Number(err?.statusCode ?? err?.status ?? 0);
            const message = err instanceof Error ? err.message : String(err);
            if (statusCode === 404 || statusCode === 410) {
              deactivated += 1;
              await admin
                .from('push_subscriptions')
                .update({
                  is_active: false,
                  last_error: `Expired (${statusCode}): ${message}`,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', sub.id);
            } else {
              await admin
                .from('push_subscriptions')
                .update({ last_error: message, updated_at: new Date().toISOString() })
                .eq('id', sub.id);
            }
          }
        })
      );

      return new Response(JSON.stringify({ ok: true, sent, deactivated }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── 1. Database Webhook — order status changed ─────────────────
    if (payload.table === 'orders' && payload.type === 'UPDATE') {
      // EMAIL DISABLED — status-change emails are off. Re-enable by restoring sendEmail calls.
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── 2. Storefront — new order placed ──────────────────────────────
    if (payload.type === 'order_confirmed') {
      // EMAIL DISABLED — confirmation emails are off. Re-enable by restoring sendEmail call.
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── 3. Pre-order notifications (placed, date selected, rescheduled, release date changed) ──
    if (
      payload.type === 'preorder_placed' ||
      payload.type === 'preorder_date_selected' ||
      payload.type === 'preorder_date_rescheduled' ||
      payload.type === 'preorder_release_date_changed'
    ) {
      if (RESEND_API_KEY && payload.customer_email) {
        const orderId = payload.order_id;
        const releaseDate = payload.release_date ?? 'TBD';
        const deliveryDate = payload.scheduled_delivery_date ?? 'Pending customer selection';
        let subject = 'Pre-Order Update';
        let heading = 'Pre-Order Update';
        let body = '';
        if (payload.type === 'preorder_placed') {
          subject = 'Pre-Order Confirmed';
          heading = 'Your pre-order has been confirmed!';
          body = `Thank you for your pre-order! Processing begins on <strong>${releaseDate}</strong>. Delivery date: <strong>${deliveryDate}</strong>.`;
        } else if (payload.type === 'preorder_date_selected') {
          subject = 'Pre-Order Delivery Date Scheduled';
          heading = 'Delivery date scheduled';
          body = `Your pre-order delivery date has been scheduled for <strong>${deliveryDate}</strong> (Release date: ${releaseDate}).`;
        } else if (payload.type === 'preorder_date_rescheduled') {
          subject = 'Pre-Order Delivery Date Updated';
          heading = 'Delivery date rescheduled';
          body = `Your pre-order delivery date has been updated to <strong>${deliveryDate}</strong>.`;
        } else if (payload.type === 'preorder_release_date_changed') {
          subject = 'Pre-Order Release Date Update';
          heading = 'Important update about your pre-order release date';
          body = `The release/processing date for an item in your pre-order has been updated to <strong>${releaseDate}</strong>. Please review or reschedule your preferred delivery date if needed.`;
        }
        await sendEmail(payload.customer_email, subject, buildEmail(heading, body, orderId));
      }
      return new Response(JSON.stringify({ ok: true, type: payload.type }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
