-- Category dictionary uses the work dictionary's NFC, whitespace and case identity.
-- NULL tenant denotes an approved shared entry; no shared labels are seeded here.
create table public.estimate_category_dictionary (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants(id),
  name text not null check (char_length(btrim(name)) between 1 and 256 and name !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now()
);
create unique index estimate_category_shared_identity on public.estimate_category_dictionary
  (lower(btrim(regexp_replace(normalize(name, NFC), '[[:space:]]+', ' ', 'g')))) where tenant_id is null;
create unique index estimate_category_tenant_identity on public.estimate_category_dictionary
  (tenant_id, lower(btrim(regexp_replace(normalize(name, NFC), '[[:space:]]+', ' ', 'g')))) where tenant_id is not null;
alter table public.estimate_category_dictionary enable row level security;
revoke all on public.estimate_category_dictionary from public, anon, authenticated;
grant select on public.estimate_category_dictionary to authenticated;
create policy estimate_category_read on public.estimate_category_dictionary for select to authenticated
  using (tenant_id is null or exists (select 1 from public.tenant_members m
    where m.tenant_id = estimate_category_dictionary.tenant_id and m.user_id = (select auth.uid())));

-- Like estimate writes, category creation is restricted to the tenant owner.
create function public.create_estimate_category(p_tenant_id uuid, p_name text)
returns table (id uuid, name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_identity text;
  v_row public.estimate_category_dictionary%rowtype;
begin
  if auth.uid() is null or not exists (select 1 from public.tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = auth.uid() and m.role = 'OWNER') then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_name is null or p_name ~ '[[:cntrl:]]' then
    raise exception 'Invalid category' using errcode = '22023';
  end if;
  v_name := btrim(regexp_replace(normalize(p_name, NFC), '[[:space:]]+', ' ', 'g'));
  if char_length(v_name) not between 1 and 256 then
    raise exception 'Invalid category' using errcode = '22023';
  end if;
  v_identity := lower(v_name);
  select d.* into v_row from public.estimate_category_dictionary d
    where (d.tenant_id is null or d.tenant_id = p_tenant_id)
      and lower(btrim(regexp_replace(normalize(d.name, NFC), '[[:space:]]+', ' ', 'g'))) = v_identity
    order by d.tenant_id nulls first limit 1;
  if v_row.id is null then
    insert into public.estimate_category_dictionary (tenant_id, name) values (p_tenant_id, v_name)
      on conflict do nothing returning * into v_row;
    if v_row.id is null then
      select d.* into v_row from public.estimate_category_dictionary d
        where d.tenant_id = p_tenant_id
          and lower(btrim(regexp_replace(normalize(d.name, NFC), '[[:space:]]+', ' ', 'g'))) = v_identity;
    end if;
  end if;
  return query select v_row.id, v_row.name;
end $$;
revoke all on function public.create_estimate_category(uuid, text) from public, anon, authenticated;
grant execute on function public.create_estimate_category(uuid, text) to authenticated;
