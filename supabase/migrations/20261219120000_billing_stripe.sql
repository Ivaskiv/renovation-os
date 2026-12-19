-- BILLING-01: paid plans through Stripe.
-- State machine (owned by the webhook, never by the client):
--   tenant_subscriptions.status mirrors the Stripe subscription: incomplete → active ⇄ past_due → canceled | unpaid
--   effective plan = developer grant (free, all plans) › Stripe subscription in active | trialing | past_due › none
-- Developer test payment: checkout (15 Kč, Stripe minimum for CZK) → paid → automatic refund → refunded | refund_failed.
-- A redirect back from Stripe proves nothing: only a signed webhook changes these tables (service role only).

create table if not exists public.tenant_subscriptions (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  plan_code text check (plan_code is null or plan_code in ('START', 'PRO', 'BUSINESS')),
  status text not null default 'none'
    check (status in ('none', 'incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused')),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  last_event_at bigint not null default 0, -- Stripe event.created of the last applied event: older events never overwrite newer state
  updated_at timestamptz not null default pg_catalog.now()
);
alter table public.tenant_subscriptions enable row level security;
revoke all on public.tenant_subscriptions from public, anon, authenticated;
grant select on public.tenant_subscriptions to authenticated;
create policy tenant_subscriptions_owner_read on public.tenant_subscriptions for select to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = tenant_subscriptions.tenant_id
    and m.user_id = auth.uid() and m.role = 'OWNER'));

create table if not exists public.billing_test_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null,
  plan_code text not null check (plan_code in ('START', 'PRO', 'BUSINESS')),
  amount_cents integer not null check (amount_cents > 0),
  checkout_session_id text not null unique,
  payment_intent_id text,
  refund_id text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'refunded', 'refund_failed', 'expired')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);
create index if not exists billing_test_payments_tenant on public.billing_test_payments (tenant_id, created_at desc);
alter table public.billing_test_payments enable row level security;
revoke all on public.billing_test_payments from public, anon, authenticated;
grant select on public.billing_test_payments to authenticated;
create policy billing_test_payments_owner_read on public.billing_test_payments for select to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = billing_test_payments.tenant_id
    and m.user_id = auth.uid() and m.role = 'OWNER'));

-- Processed Stripe events: one row per event id (idempotency; Stripe retries and may send duplicates).
create table if not exists public.billing_events (
  stripe_event_id text primary key,
  type text not null,
  tenant_id uuid references public.tenants(id) on delete set null,
  received_at timestamptz not null default pg_catalog.now()
);
alter table public.billing_events enable row level security;
revoke all on public.billing_events from public, anon, authenticated;

-- Plan limits: active objects = projects in work. NULL = no limit (fair use).
create or replace function public.plan_active_limit(p_plan text) returns integer
language sql immutable set search_path = '' as $$
  select case p_plan when 'START' then 1 when 'PRO' then 10 else null end
$$;

-- Effective plan for a member of the tenant. plpgsql: developer tables live outside the repo migrations.
create or replace function public.tenant_effective_plan(p_tenant_id uuid)
returns table (plan_code text, source text, status text, current_period_end timestamptz, cancel_at_period_end boolean, active_projects integer, active_limit integer)
language plpgsql stable security definer set search_path = '' as $$
declare v_plan text; v_source text; v_status text; v_end timestamptz; v_cancel boolean := false; v_active integer;
begin
  if not exists (select 1 from public.tenant_members m where m.tenant_id = p_tenant_id and m.user_id = auth.uid()) then
    raise exception 'Not a member' using errcode = '42501';
  end if;
  select d.plan_code into v_plan from public.tenant_developer_subscriptions d
    join public.developer_plan_authorizations a on a.tenant_id = d.tenant_id and a.user_id = d.user_id and a.revoked_at is null
    where d.tenant_id = p_tenant_id limit 1;
  if v_plan is not null then v_source := 'DEVELOPER_GRANT'; v_status := 'active';
  else
    select s.plan_code, s.status, s.current_period_end, s.cancel_at_period_end into v_plan, v_status, v_end, v_cancel
      from public.tenant_subscriptions s where s.tenant_id = p_tenant_id and s.status in ('active', 'trialing', 'past_due');
    if v_plan is not null then v_source := 'STRIPE'; end if;
  end if;
  select count(*)::integer into v_active from public.projects p where p.tenant_id = p_tenant_id and p.work_status = 'in_progress';
  return query select v_plan, v_source, v_status, v_end, coalesce(v_cancel, false), v_active, public.plan_active_limit(v_plan);
end $$;
revoke all on function public.tenant_effective_plan(uuid) from public, anon;
grant execute on function public.tenant_effective_plan(uuid) to authenticated;

-- Superadmin = developer with an active authorization for this tenant (same rule as activate_developer_plan).
create or replace function public.billing_is_developer(p_tenant_id uuid, p_user_id uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (select 1 from public.developer_plan_authorizations a
    join public.tenant_members m on m.tenant_id = a.tenant_id and m.user_id = a.user_id and m.role = 'OWNER'
    where a.tenant_id = p_tenant_id and a.user_id = p_user_id and a.revoked_at is null);
end $$;
revoke all on function public.billing_is_developer(uuid, uuid) from public, anon, authenticated;
grant execute on function public.billing_is_developer(uuid, uuid) to service_role;

-- Applies one subscription snapshot from a webhook; ignores events older than the last applied one.
create or replace function public.billing_apply_subscription(p_tenant_id uuid, p_customer text, p_subscription text, p_plan text,
  p_status text, p_period_end timestamptz, p_cancel boolean, p_event_at bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_rows integer;
begin
  insert into public.tenant_subscriptions as s (tenant_id, stripe_customer_id, stripe_subscription_id, plan_code, status, current_period_end, cancel_at_period_end, last_event_at, updated_at)
  values (p_tenant_id, p_customer, p_subscription, p_plan, p_status, p_period_end, coalesce(p_cancel, false), p_event_at, pg_catalog.now())
  on conflict (tenant_id) do update set stripe_customer_id = coalesce(excluded.stripe_customer_id, s.stripe_customer_id),
    stripe_subscription_id = excluded.stripe_subscription_id, plan_code = excluded.plan_code, status = excluded.status,
    current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end,
    last_event_at = excluded.last_event_at, updated_at = pg_catalog.now()
  where s.last_event_at <= excluded.last_event_at;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    insert into public.project_events (tenant_id, kind, payload) values (p_tenant_id, 'billing.subscription',
      pg_catalog.jsonb_build_object('plan', p_plan, 'status', p_status, 'period_end', p_period_end));
  end if;
  return v_rows > 0;
end $$;
revoke all on function public.billing_apply_subscription(uuid, text, text, text, text, timestamptz, boolean, bigint) from public, anon, authenticated;
grant execute on function public.billing_apply_subscription(uuid, text, text, text, text, timestamptz, boolean, bigint) to service_role;
