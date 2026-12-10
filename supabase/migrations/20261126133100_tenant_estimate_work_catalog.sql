-- User-entered work names are not verified translations. The existing shared
-- historical catalog and tenant_work_name_dictionary remain their owners.
create table public.tenant_estimate_work_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  creation_key uuid not null default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 256 and name !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now(),
  unique (tenant_id, creation_key)
);

alter table public.tenant_estimate_work_items enable row level security;
revoke all on public.tenant_estimate_work_items from public, anon, authenticated;
grant select, insert on public.tenant_estimate_work_items to authenticated;
create policy tenant_estimate_work_items_member_read on public.tenant_estimate_work_items
  for select to authenticated using (exists (
    select 1 from public.tenant_members m
    where m.tenant_id = tenant_estimate_work_items.tenant_id and m.user_id = (select auth.uid())
  ));
create policy tenant_estimate_work_items_owner_insert on public.tenant_estimate_work_items
  for insert to authenticated with check (exists (
    select 1 from public.tenant_members m
    where m.tenant_id = tenant_estimate_work_items.tenant_id
      and m.user_id = (select auth.uid()) and m.role = 'OWNER'
  ));

-- A key identifies one create request within a tenant, never a work name.
-- SECURITY INVOKER retains the table's RLS; only owners may create or retry.
create function public.create_tenant_estimate_work_item(p_tenant_id uuid, p_name text, p_creation_key uuid)
returns setof public.tenant_estimate_work_items
language plpgsql security invoker set search_path = '' as $$
declare
  v_item public.tenant_estimate_work_items%rowtype;
begin
  if p_creation_key is null then
    raise exception 'creation key required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER') then
    raise exception 'owner required' using errcode = '42501';
  end if;
  insert into public.tenant_estimate_work_items (tenant_id, name, creation_key)
    values (p_tenant_id, p_name, p_creation_key)
    on conflict (tenant_id, creation_key) do nothing;
  select * into strict v_item from public.tenant_estimate_work_items
    where tenant_id = p_tenant_id and creation_key = p_creation_key;
  if v_item.name is distinct from p_name then
    raise exception 'creation key already used with different name' using errcode = '22023';
  end if;
  return next v_item;
end $$;
revoke all on function public.create_tenant_estimate_work_item(uuid, text, uuid) from public, anon;
grant execute on function public.create_tenant_estimate_work_item(uuid, text, uuid) to authenticated;
