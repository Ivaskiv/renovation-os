-- Existing tenant_specializations remains the sole source of truth.
create function public.approve_tenant_specializations(p_tenant_id uuid, p_codes text[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_expected integer;
  v_found integer;
  v_updated integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'
  ) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_codes is null or cardinality(p_codes) = 0 or array_ndims(p_codes) <> 1
     or exists (select 1 from unnest(p_codes) c where c is null or c !~ '^[a-z0-9_]{1,64}$') then
    raise exception 'Invalid specialization selection' using errcode = '22023';
  end if;
  select count(distinct c)::integer into v_expected from unnest(p_codes) c;
  -- Consistent lock order protects validation and concurrent approvals.
  perform 1 from public.tenant_specializations s
    where s.tenant_id = p_tenant_id and s.code = any(p_codes)
    order by s.code for update;
  select count(*)::integer into v_found from public.tenant_specializations s
    where s.tenant_id = p_tenant_id and s.code = any(p_codes);
  if v_found <> v_expected then
    raise exception 'Unknown specialization in selection' using errcode = '22023';
  end if;
  update public.tenant_specializations s
    set status = 'APPROVED', approved_by = auth.uid(), approved_at = pg_catalog.now()
    where s.tenant_id = p_tenant_id and s.code = any(p_codes) and s.status = 'DRAFT';
  get diagnostics v_updated = row_count;
  return v_updated;
end $$;
revoke all on function public.approve_tenant_specializations(uuid,text[]) from public, anon, authenticated;
grant execute on function public.approve_tenant_specializations(uuid,text[]) to authenticated;
