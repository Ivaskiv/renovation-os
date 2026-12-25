-- Developer panel: a platform admin reviews company activation requests with a button instead of SQL.
-- Approving provisions the tenant with the requester as OWNER (provision_tenant_owner, idempotent per request).
-- Admins are added by a data step outside migrations (no hard-coded user ids here).

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins a where a.user_id = (select auth.uid()))
$$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.list_company_activation_requests()
returns table (id uuid, company_name text, requester_email text, status text, created_at timestamptz, reviewed_at timestamptz, tenant_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return query
    select r.id, r.company_name, u.email::text, r.status, r.created_at, r.reviewed_at, p.tenant_id
      from public.company_activation_requests r
      join auth.users u on u.id = r.requester_user_id
      left join public.tenant_provision_requests p on p.request_id = r.id
     order by (r.status = 'PENDING') desc, r.created_at desc
     limit 500;
end $$;
revoke all on function public.list_company_activation_requests() from public, anon;
grant execute on function public.list_company_activation_requests() to authenticated;

create or replace function public.review_company_activation_request(p_request_id uuid, p_approve boolean)
returns table (id uuid, status text, tenant_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.company_activation_requests%rowtype;
  v_tenant uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_request_id is null or p_approve is null then
    raise exception 'Invalid review' using errcode = '22023';
  end if;
  select * into v_request from public.company_activation_requests r where r.id = p_request_id for update;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'PENDING' then
    -- Already decided: return the decision unchanged (a double click is harmless).
    return query select v_request.id, v_request.status, (select p.tenant_id from public.tenant_provision_requests p where p.request_id = v_request.id);
    return;
  end if;
  if p_approve then
    if exists (select 1 from public.tenant_members m where m.user_id = v_request.requester_user_id) then
      raise exception 'Requester already belongs to a company' using errcode = '23505';
    end if;
    v_tenant := public.provision_tenant_owner(v_request.requester_user_id, v_request.company_name, v_request.id);
  end if;
  update public.company_activation_requests r
     set status = case when p_approve then 'APPROVED' else 'REJECTED' end, reviewed_at = now()
   where r.id = v_request.id;
  return query select v_request.id, case when p_approve then 'APPROVED' else 'REJECTED' end, v_tenant;
end $$;
revoke all on function public.review_company_activation_request(uuid, boolean) from public, anon;
grant execute on function public.review_company_activation_request(uuid, boolean) to authenticated;
