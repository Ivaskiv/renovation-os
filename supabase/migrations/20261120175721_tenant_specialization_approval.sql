-- Owner-reviewed, tenant-scoped specializations. Import only creates drafts.
create table public.tenant_specializations (
  tenant_id uuid not null references public.tenants(id),
  code text not null check (code ~ '^[a-z0-9_]{1,64}$'),
  name_cs text not null check (char_length(btrim(name_cs)) between 1 and 160),
  name_uk text not null check (char_length(btrim(name_uk)) between 1 and 160),
  source_status text not null check (char_length(btrim(source_status)) between 1 and 160),
  status text not null default 'DRAFT' check (status in ('DRAFT','APPROVED')),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  primary key (tenant_id, code),
  check ((status = 'DRAFT' and approved_by is null and approved_at is null) or (status = 'APPROVED' and approved_by is not null and approved_at is not null))
);
alter table public.tenant_specializations enable row level security;
revoke all on public.tenant_specializations from public, anon, authenticated;
grant select, insert on public.tenant_specializations to authenticated;
create policy specialization_owner_read on public.tenant_specializations for select to authenticated using (
  exists (select 1 from public.tenant_members m where m.tenant_id = tenant_specializations.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER')
);
create policy specialization_owner_draft on public.tenant_specializations for insert to authenticated with check (
  status = 'DRAFT' and approved_by is null and approved_at is null and
  exists (select 1 from public.tenant_members m where m.tenant_id = tenant_specializations.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER')
);
-- This function is the sole approval transition. It verifies actual membership server-side.
create function public.approve_tenant_specialization(p_tenant_id uuid, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.tenant_members m where m.tenant_id = p_tenant_id and m.user_id = auth.uid() and m.role = 'OWNER') then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  update public.tenant_specializations set status = 'APPROVED', approved_by = auth.uid(), approved_at = pg_catalog.now()
    where tenant_id = p_tenant_id and code = p_code and status = 'DRAFT';
  if not found then raise exception 'Draft not found' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.approve_tenant_specialization(uuid,text) from public, anon, authenticated;
grant execute on function public.approve_tenant_specialization(uuid,text) to authenticated;
