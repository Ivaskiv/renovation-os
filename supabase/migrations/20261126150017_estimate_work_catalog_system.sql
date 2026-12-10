-- Application-owned IDs; historical source references remain provenance only.
create table public.system_estimate_work_items (
  id uuid primary key,
  name text not null,
  unit text,
  context text,
  source text not null
);
alter table public.system_estimate_work_items enable row level security;
revoke all on public.system_estimate_work_items from public, anon, authenticated;
grant select on public.system_estimate_work_items to anon, authenticated;
create policy system_estimate_work_items_read on public.system_estimate_work_items for select to anon, authenticated using (true);
insert into public.system_estimate_work_items (id, name, unit, source) values
 ('73fa64ec-e421-44df-9931-6d084edc83a6','burani dlazby a okladu','hod.','byt Cakovice · B6/E6'),
 ('8c2d8a22-3c8d-4f7a-b1b0-6ad07f875ac8','uklid stavby','hod.','byt Cakovice · B8/E8'),
 ('5f143f6f-f66c-4e08-9486-e244b288d959','škrabani zdi','hod.','byt Cakovice · B22/E22'),
 ('5b3eb0fd-056a-4dc8-a756-635976cd26f1','perlinka a štuk','m²','byt Cakovice · B23/E23'),
 ('5a9d5043-4ce9-4e92-98fb-71d18383427d','sterkovani zdi','m²','byt Cakovice · B24/E24'),
 ('2f389674-20be-41fe-bf1c-55480a0efb9c','nivelacka chodba','m²','byt Cakovice · B25/E25'),
 ('ee4687ea-7949-463c-8627-20024dc06dd1','parapety montaz','ks','fasada Cakovice · B23/E23'),
 ('f11d4fff-6553-4a80-9733-3e6179445048','malovani bytu komplet vcetne z bilou barvou',null,'byt Cakovice · B10/E10');
-- Invoker security preserves tenant table RLS. The private branch has no anon grant.
create view public.estimate_work_catalog with (security_invoker = true) as
 select id, null::uuid as tenant_id, name, unit, context, source from public.system_estimate_work_items
 union all
 select id, tenant_id, name, null::text, null::text, null::text from public.tenant_estimate_work_items;
revoke all on public.estimate_work_catalog from public, anon, authenticated;
grant select on public.estimate_work_catalog to authenticated;

-- A caller with INSERT privileges cannot deliberately reuse a reserved system ID.
create function public.reject_system_work_item_id() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select 1 from public.system_estimate_work_items where id = new.id) then
    raise exception 'catalog id already reserved' using errcode = '23505';
  end if;
  return new;
end $$;
revoke all on function public.reject_system_work_item_id() from public, anon, authenticated;
create trigger tenant_estimate_work_item_system_id_guard before insert on public.tenant_estimate_work_items
for each row execute function public.reject_system_work_item_id();
