-- Names are unique within a tenant after case and whitespace normalization.
create unique index tenant_specializations_name_cs_normalized on public.tenant_specializations (tenant_id, lower(btrim(regexp_replace(name_cs, '[[:space:]]+', ' ', 'g'))));
create unique index tenant_specializations_name_uk_normalized on public.tenant_specializations (tenant_id, lower(btrim(regexp_replace(name_uk, '[[:space:]]+', ' ', 'g'))));

create function public.create_tenant_specialization_draft(p_tenant_id uuid, p_name_uk text, p_name_cs text)
returns public.tenant_specializations
language plpgsql security invoker set search_path = '' as $$
declare v_row public.tenant_specializations;
begin
  if auth.uid() is null or not exists (select 1 from public.tenant_members m where m.tenant_id = p_tenant_id and m.user_id = auth.uid() and m.role = 'OWNER') then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  p_name_uk := btrim(regexp_replace(p_name_uk, '[[:space:]]+', ' ', 'g'));
  p_name_cs := btrim(regexp_replace(p_name_cs, '[[:space:]]+', ' ', 'g'));
  if p_name_uk is null or p_name_cs is null or char_length(p_name_uk) not between 1 and 160 or char_length(p_name_cs) not between 1 and 160 then
    raise exception 'Invalid specialization names' using errcode = '22023';
  end if;
  insert into public.tenant_specializations (tenant_id, code, name_uk, name_cs, source_status)
    values (p_tenant_id, 'custom_' || replace(gen_random_uuid()::text, '-', ''), p_name_uk, p_name_cs, 'Ручне створення') returning * into v_row;
  return v_row;
end $$;
revoke all on function public.create_tenant_specialization_draft(uuid,text,text) from public, anon, authenticated;
grant execute on function public.create_tenant_specialization_draft(uuid,text,text) to authenticated;
