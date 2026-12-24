-- Captures tables that so far lived only in the live database (developer plan grants, company activation,
-- tenant provisioning), so a clean database can be rebuilt from the repository.
-- Idempotent: on the live database every statement is a no-op or recreates an identical policy/grant.

create table if not exists public.company_activation_requests (
  id uuid primary key default gen_random_uuid(),
  requester_user_id uuid not null unique references auth.users(id) on delete cascade,
  company_name text not null check (length(btrim(company_name)) between 1 and 160),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
alter table public.company_activation_requests enable row level security;
drop policy if exists activation_request_insert_own on public.company_activation_requests;
create policy activation_request_insert_own on public.company_activation_requests for insert to authenticated
  with check (requester_user_id = (select auth.uid()) and status = 'PENDING' and reviewed_at is null
    and not exists (select 1 from public.tenant_members m where m.user_id = (select auth.uid())));
drop policy if exists activation_request_read_own on public.company_activation_requests;
create policy activation_request_read_own on public.company_activation_requests for select to authenticated
  using (requester_user_id = (select auth.uid()));
revoke all on public.company_activation_requests from anon, authenticated;
grant select (id, requester_user_id, company_name, status, created_at, reviewed_at) on public.company_activation_requests to authenticated;
grant insert (requester_user_id, company_name) on public.company_activation_requests to authenticated;

create table if not exists public.tenant_provision_requests (
  request_id uuid primary key,
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  tenant_name text not null check (length(btrim(tenant_name)) between 1 and 160),
  tenant_id uuid not null unique references public.tenants(id) on delete restrict,
  created_at timestamptz not null default now()
);
alter table public.tenant_provision_requests enable row level security;
revoke all on public.tenant_provision_requests from anon, authenticated;

create table if not exists public.developer_plan_authorizations (
  tenant_id uuid not null references public.tenants(id),
  user_id uuid not null references auth.users(id),
  approved_at timestamptz not null default now(),
  approved_by text not null,
  revoked_at timestamptz,
  primary key (tenant_id, user_id)
);
alter table public.developer_plan_authorizations enable row level security;
drop policy if exists developer_authorization_self_read on public.developer_plan_authorizations;
create policy developer_authorization_self_read on public.developer_plan_authorizations for select to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.tenant_members m
    where m.tenant_id = developer_plan_authorizations.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));
revoke all on public.developer_plan_authorizations from anon, authenticated;
grant select (tenant_id, user_id, revoked_at) on public.developer_plan_authorizations to authenticated;

create table if not exists public.tenant_developer_subscriptions (
  tenant_id uuid primary key references public.tenants(id),
  user_id uuid not null references auth.users(id),
  plan_code text not null check (plan_code in ('START', 'PRO', 'BUSINESS')),
  source text not null default 'DEVELOPER_GRANT' check (source = 'DEVELOPER_GRANT'),
  activated_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tenant_developer_subscriptions enable row level security;
drop policy if exists developer_subscriptions_owner_read on public.tenant_developer_subscriptions;
create policy developer_subscriptions_owner_read on public.tenant_developer_subscriptions for select to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.tenant_members tm
    where tm.tenant_id = tenant_developer_subscriptions.tenant_id and tm.user_id = (select auth.uid()) and tm.role = 'OWNER'));
revoke all on public.tenant_developer_subscriptions from anon, authenticated;
grant select (tenant_id, user_id, plan_code, source, activated_at, updated_at) on public.tenant_developer_subscriptions to authenticated;

create table if not exists public.developer_plan_audit (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants(id),
  user_id uuid not null references auth.users(id),
  plan_code text not null check (plan_code in ('START', 'PRO', 'BUSINESS')),
  action text not null check (action = 'ACTIVATED'),
  created_at timestamptz not null default now()
);
alter table public.developer_plan_audit enable row level security;
revoke all on public.developer_plan_audit from anon, authenticated;

create or replace function public.provision_tenant_owner(p_owner_user_id uuid, p_tenant_name text, p_request_id uuid)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_name text := btrim(p_tenant_name);
  v_previous public.tenant_provision_requests%rowtype;
  v_tenant_id uuid;
begin
  if p_owner_user_id is null or p_request_id is null or v_name is null or length(v_name) not between 1 and 160 then
    raise exception 'invalid tenant provisioning request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));
  select * into v_previous from public.tenant_provision_requests where request_id = p_request_id;
  if found then
    if v_previous.owner_user_id <> p_owner_user_id or v_previous.tenant_name <> v_name then
      raise exception 'request ID reused with different payload' using errcode = '23505';
    end if;
    return v_previous.tenant_id;
  end if;
  insert into public.tenants(name) values (v_name) returning id into v_tenant_id;
  insert into public.tenant_members(tenant_id, user_id, role) values (v_tenant_id, p_owner_user_id, 'OWNER');
  insert into public.tenant_provision_requests(request_id, owner_user_id, tenant_name, tenant_id)
    values (p_request_id, p_owner_user_id, v_name, v_tenant_id);
  return v_tenant_id;
end $$;
revoke all on function public.provision_tenant_owner(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.provision_tenant_owner(uuid, text, uuid) to service_role;

create or replace function public.activate_developer_plan(p_tenant_id uuid, p_plan_code text)
returns table (plan_code text, source text, tenant_id uuid) language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_updated integer;
begin
  if v_user is null or p_plan_code is null or p_plan_code not in ('START', 'PRO', 'BUSINESS') then
    raise exception 'Not authorized or invalid plan' using errcode = '42501';
  end if;
  perform 1 from public.developer_plan_authorizations a
    join public.tenant_members m on m.tenant_id = a.tenant_id and m.user_id = a.user_id and m.role = 'OWNER'
    where a.user_id = v_user and a.tenant_id = p_tenant_id and a.revoked_at is null
    for update of a;
  if not found then
    raise exception 'Developer plan unavailable' using errcode = '42501';
  end if;
  insert into public.tenant_developer_subscriptions as s (tenant_id, user_id, plan_code)
    values (p_tenant_id, v_user, p_plan_code)
    on conflict on constraint tenant_developer_subscriptions_pkey do update
    set plan_code = excluded.plan_code, user_id = excluded.user_id, updated_at = now()
    where s.plan_code is distinct from excluded.plan_code or s.user_id is distinct from excluded.user_id;
  get diagnostics v_updated = row_count;
  if v_updated > 0 then
    insert into public.developer_plan_audit (tenant_id, user_id, plan_code, action) values (p_tenant_id, v_user, p_plan_code, 'ACTIVATED');
  end if;
  return query select s.plan_code, s.source, s.tenant_id from public.tenant_developer_subscriptions s
    where s.tenant_id = p_tenant_id and s.user_id = v_user;
end $$;
revoke all on function public.activate_developer_plan(uuid, text) from public, anon;
grant execute on function public.activate_developer_plan(uuid, text) to authenticated, service_role;
