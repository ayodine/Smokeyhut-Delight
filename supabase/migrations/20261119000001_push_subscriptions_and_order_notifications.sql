-- Real-time customer device Web Push subscriptions & order lifecycle notification trigger.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  customer_phone text,
  customer_email text,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  platform text,
  is_active boolean not null default true,
  last_error text,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_phone
  on public.push_subscriptions (customer_phone)
  where is_active = true and customer_phone is not null;

create index if not exists idx_push_subscriptions_email
  on public.push_subscriptions (lower(customer_email))
  where is_active = true and customer_email is not null;

create index if not exists idx_push_subscriptions_user
  on public.push_subscriptions (user_id)
  where is_active = true and user_id is not null;

alter table public.push_subscriptions enable row level security;

-- Strict RLS: no public SELECT/INSERT/UPDATE/DELETE. All client writes go through
-- the SECURITY DEFINER upsert_push_subscription RPC, and Edge Functions use service_role.
revoke all on table public.push_subscriptions from anon, authenticated;
grant all on table public.push_subscriptions to service_role;

create or replace function public.normalize_ng_phone(raw_phone text)
returns text
language plpgsql
immutable
as $$
declare
  digits text;
begin
  digits := regexp_replace(coalesce(raw_phone, ''), '\D', '', 'g');
  if digits = '' then
    return null;
  end if;
  if left(digits, 3) = '234' and length(digits) >= 13 then
    digits := '0' || substr(digits, 4, 10);
  elsif length(digits) = 10 and left(digits, 1) in ('7', '8', '9') then
    digits := '0' || digits;
  end if;
  return digits;
end;
$$;

create or replace function public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_customer_phone text default null,
  p_customer_email text default null,
  p_user_agent text default null,
  p_platform text default null,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_endpoint text := nullif(trim(coalesce(p_endpoint, '')), '');
  v_p256dh text := nullif(trim(coalesce(p_p256dh, '')), '');
  v_auth text := nullif(trim(coalesce(p_auth, '')), '');
  v_phone text := public.normalize_ng_phone(p_customer_phone);
  v_email text := nullif(lower(trim(coalesce(p_customer_email, ''))), '');
  v_user_id uuid := auth.uid();
  v_id uuid;
begin
  if v_endpoint is null then
    raise exception 'Push endpoint is required.';
  end if;

  if p_is_active and (v_p256dh is null or v_auth is null) then
    raise exception 'Push subscription keys (p256dh, auth) are required.';
  end if;

  insert into public.push_subscriptions (
    user_id,
    customer_phone,
    customer_email,
    endpoint,
    p256dh,
    auth,
    user_agent,
    platform,
    is_active,
    last_error,
    updated_at
  )
  values (
    v_user_id,
    v_phone,
    v_email,
    v_endpoint,
    coalesce(v_p256dh, ''),
    coalesce(v_auth, ''),
    nullif(trim(coalesce(p_user_agent, '')), ''),
    nullif(trim(coalesce(p_platform, '')), ''),
    coalesce(p_is_active, true),
    null,
    now()
  )
  on conflict (endpoint) do update set
    user_id = coalesce(excluded.user_id, public.push_subscriptions.user_id),
    customer_phone = coalesce(excluded.customer_phone, public.push_subscriptions.customer_phone),
    customer_email = coalesce(excluded.customer_email, public.push_subscriptions.customer_email),
    p256dh = case when excluded.p256dh <> '' then excluded.p256dh else public.push_subscriptions.p256dh end,
    auth = case when excluded.auth <> '' then excluded.auth else public.push_subscriptions.auth end,
    user_agent = coalesce(excluded.user_agent, public.push_subscriptions.user_agent),
    platform = coalesce(excluded.platform, public.push_subscriptions.platform),
    is_active = excluded.is_active,
    last_error = null,
    updated_at = now()
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'is_active', coalesce(p_is_active, true)
  );
end;
$$;

grant execute on function public.upsert_push_subscription(text, text, text, text, text, text, text, boolean)
  to anon, authenticated, service_role;

-- ── Order Lifecycle Customer Push Trigger ────────────────────────────────────
-- Requires Vault secret NOTIFY_HOOK_SECRET (optional if edge function has no secret set)
-- and pg_net extension (already enabled in 20260707_partner_order_push.sql).
create extension if not exists pg_net;

create or replace function public.notify_customer_order_push()
returns trigger
language plpgsql
security definer
set search_path = public, net, vault
as $$
declare
  fn_url      text := 'https://itpnfalqjjicesqcjzix.functions.supabase.co/notify';
  hook_secret text;
begin
  begin
    select decrypted_secret into hook_secret
      from vault.decrypted_secrets
      where name = 'NOTIFY_HOOK_SECRET'
      limit 1;
  exception when others then
    hook_secret := null;
  end;

  perform net.http_post(
    url     := fn_url,
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'x-hook-secret', coalesce(hook_secret, '')
    ),
    body    := jsonb_build_object(
      'type', 'order_status_push',
      'table', 'orders',
      'record', jsonb_build_object(
        'id', NEW.id,
        'user_id', NEW.user_id,
        'customer_phone', NEW.customer_phone,
        'customer_email', NEW.customer_email,
        'status', NEW.status,
        'paid_at', NEW.paid_at,
        'packaging_status', NEW.packaging_status,
        'delivery_status', NEW.delivery_status,
        'rider_name', NEW.rider_name,
        'delivered_at', NEW.delivered_at,
        'scheduled_delivery_date', NEW.scheduled_delivery_date
      ),
      'old_record', jsonb_build_object(
        'status', OLD.status,
        'paid_at', OLD.paid_at,
        'packaging_status', OLD.packaging_status,
        'delivery_status', OLD.delivery_status,
        'rider_name', OLD.rider_name,
        'delivered_at', OLD.delivered_at,
        'scheduled_delivery_date', OLD.scheduled_delivery_date
      )
    )
  );

  return NEW;
end;
$$;

drop trigger if exists trg_customer_order_push on public.orders;
create trigger trg_customer_order_push
  after update on public.orders
  for each row
  when (
    OLD.status is distinct from NEW.status
    or OLD.paid_at is distinct from NEW.paid_at
    or OLD.packaging_status is distinct from NEW.packaging_status
    or OLD.delivery_status is distinct from NEW.delivery_status
    or OLD.rider_name is distinct from NEW.rider_name
    or OLD.delivered_at is distinct from NEW.delivered_at
    or OLD.scheduled_delivery_date is distinct from NEW.scheduled_delivery_date
  )
  execute function public.notify_customer_order_push();
