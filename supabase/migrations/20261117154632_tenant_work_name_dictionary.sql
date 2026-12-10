-- Tenant dictionary supplements the existing source catalog; it never changes imports or estimates.
-- Identity: NFC Unicode, trimmed/collapsed POSIX whitespace, case-folded using database locale;
-- accents and punctuation remain significant. Unit identity is case-sensitive.
-- Only the Czech estimating spellings m2 and m3 map to SI m² and m³.
-- Unknown units are preserved verbatim; this function does not classify them.
create function public.dictionary_unit_identity(p_unit text) returns text
language sql immutable strict parallel safe set search_path = '' as $$
  select case p_unit collate "C" when 'm2' then 'm²' when 'm3' then 'm³' else p_unit end
$$;
revoke all on function public.dictionary_unit_identity(text) from public, anon;
grant execute on function public.dictionary_unit_identity(text) to authenticated;
create table public.tenant_work_name_dictionary (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  source_cs text not null check (char_length(btrim(source_cs)) between 1 and 256),
  translation_uk text not null check (char_length(btrim(translation_uk)) between 1 and 512),
  work_context text not null default '' check (char_length(work_context) <= 128),
  unit text not null default '' check (char_length(unit) <= 64),
  verification_status text not null default 'VERIFIED' check (verification_status = 'VERIFIED'),
  verified_by uuid not null references auth.users(id),
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (source_cs !~ '[[:cntrl:]]' and translation_uk !~ '[[:cntrl:]]' and work_context !~ '[[:cntrl:]]' and unit !~ '[[:cntrl:]]')
);

create unique index tenant_work_name_dictionary_identity on public.tenant_work_name_dictionary (
  tenant_id,
  lower(btrim(regexp_replace(normalize(source_cs, NFC), '[[:space:]]+', ' ', 'g'))),
  lower(btrim(regexp_replace(normalize(work_context, NFC), '[[:space:]]+', ' ', 'g'))),
  (public.dictionary_unit_identity(unit) collate "C")
);

alter table public.tenant_work_name_dictionary enable row level security;
revoke all on public.tenant_work_name_dictionary from public, anon, authenticated;
grant select on public.tenant_work_name_dictionary to authenticated;
create policy tenant_work_name_dictionary_member_read on public.tenant_work_name_dictionary
  for select to authenticated using (exists (
    select 1 from public.tenant_members m
    where m.tenant_id = tenant_work_name_dictionary.tenant_id and m.user_id = (select auth.uid())
  ));

-- Creation uses a null ID and revision 0. Updating explicitly confirms a new translation
-- for an immutable identity and must supply its current revision. No upsert overwrites.
create function public.confirm_tenant_work_name(
  p_tenant_id uuid, p_id uuid, p_expected_revision integer,
  p_source_cs text, p_translation_uk text, p_work_context text, p_unit text
) returns table (id uuid, revision integer, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_row public.tenant_work_name_dictionary%rowtype;
begin
  if v_user is null or not exists (
    select 1 from public.tenant_members m where m.tenant_id = p_tenant_id
      and m.user_id = v_user and m.role = 'OWNER'
  ) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_source_cs is null
     or p_translation_uk is null or p_work_context is null or p_unit is null
     or char_length(btrim(p_source_cs)) not between 1 and 256
     or char_length(btrim(p_translation_uk)) not between 1 and 512
     or char_length(p_work_context) > 128 or char_length(p_unit) > 64
     or p_source_cs ~ '[[:cntrl:]]' or p_translation_uk ~ '[[:cntrl:]]'
     or p_work_context ~ '[[:cntrl:]]' or p_unit ~ '[[:cntrl:]]' then
    raise exception 'Invalid work translation' using errcode = '22023';
  end if;
  if p_id is null and p_expected_revision = 0 then
    insert into public.tenant_work_name_dictionary (tenant_id, source_cs, translation_uk, work_context, unit, verified_by)
    values (p_tenant_id, btrim(p_source_cs), btrim(p_translation_uk), btrim(p_work_context), p_unit, v_user)
    returning * into v_row;
  elsif p_id is not null and p_expected_revision > 0 then
    update public.tenant_work_name_dictionary d
    set translation_uk = btrim(p_translation_uk), verified_by = v_user,
        revision = d.revision + 1, updated_at = now()
    where d.id = p_id and d.tenant_id = p_tenant_id and d.revision = p_expected_revision
      and d.source_cs = p_source_cs and d.work_context = p_work_context
      and public.dictionary_unit_identity(d.unit) collate "C" = public.dictionary_unit_identity(p_unit) collate "C"
    returning d.* into v_row;
    if v_row.id is null then raise exception 'Dictionary revision or identity conflict' using errcode = '40001'; end if;
  else
    raise exception 'Invalid dictionary identity or revision' using errcode = '22023';
  end if;
  return query select v_row.id, v_row.revision, v_row.updated_at;
end $$;
revoke all on function public.confirm_tenant_work_name(uuid, uuid, integer, text, text, text, text) from public, anon, authenticated;
grant execute on function public.confirm_tenant_work_name(uuid, uuid, integer, text, text, text, text) to authenticated;
