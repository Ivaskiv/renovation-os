create table public.tenant_dna_terms (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  ua text not null check (length(ua) between 1 and 200 and length(btrim(ua)) > 0),
  cs text not null default '' check (length(cs) <= 200),
  source text not null check (source in ('owner', 'ai')),
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index tenant_dna_terms_identity on public.tenant_dna_terms (tenant_id, lower(ua));
alter table public.tenant_dna_terms enable row level security;
revoke all on public.tenant_dna_terms from public, anon, authenticated;
grant select, insert, update, delete on public.tenant_dna_terms to authenticated;
create policy tenant_dna_terms_owner on public.tenant_dna_terms
  for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = tenant_dna_terms.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = tenant_dna_terms.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));

create function public.touch_tenant_dna_term() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger tenant_dna_terms_updated before update on public.tenant_dna_terms
  for each row execute function public.touch_tenant_dna_term();
revoke all on function public.touch_tenant_dna_term() from public, anon;

-- A scan inserts empty terms; provider results can only replace unverified AI terms.
-- The conflict condition is evaluated under the row lock, including concurrent owner edits.
create function public.merge_tenant_dna_terms(p_tenant_id uuid, p_terms jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER') then
    raise exception 'owner required' using errcode = '42501';
  end if;
  if p_terms is null or jsonb_typeof(p_terms) <> 'object' then
    raise exception 'invalid terms' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_each(p_terms)) > 50 or exists (
    select 1 from jsonb_each(p_terms) e where jsonb_typeof(e.value) <> 'string'
      or length(btrim(e.key)) not between 1 and 200 or length(btrim(e.value #>> '{}')) > 200
  ) then raise exception 'invalid terms' using errcode = '22023'; end if;
  insert into public.tenant_dna_terms as d (tenant_id, ua, cs, source, verified)
    select distinct on (lower(btrim(e.key))) p_tenant_id, btrim(e.key), btrim(e.value), 'ai', false
    from jsonb_each_text(p_terms) e order by lower(btrim(e.key)), e.key
  on conflict (tenant_id, lower(ua)) do update set cs = excluded.cs, source = 'ai', verified = false
    where not d.verified and d.source = 'ai' and excluded.cs <> '';
end $$;
revoke all on function public.merge_tenant_dna_terms(uuid, jsonb) from public, anon;
grant execute on function public.merge_tenant_dna_terms(uuid, jsonb) to authenticated;
