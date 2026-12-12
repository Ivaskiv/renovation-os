-- Object name and customer become editable by the tenant owner (removes the read-only lock on the object screen).
-- One narrow function instead of a broad UPDATE grant: only these two columns, only for an OWNER of the tenant.
create function public.save_project_identity(
  p_tenant_id uuid, p_project_id uuid, p_name text, p_customer_name text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_name text := pg_catalog.btrim(coalesce(p_name, ''));
  v_customer text := nullif(pg_catalog.btrim(coalesce(p_customer_name, '')), '');
  v_saved jsonb;
begin
  if v_user is null or not exists (
    select 1 from public.tenant_members m join public.projects p on p.tenant_id = m.tenant_id
    where m.tenant_id = p_tenant_id and p.id = p_project_id
      and m.user_id = v_user and m.role = 'OWNER'
  ) then
    raise exception 'Project unavailable' using errcode = '42501';
  end if;
  if v_name = '' or pg_catalog.length(v_name) > 200
     or (v_customer is not null and pg_catalog.length(v_customer) > 200) then
    raise exception 'Invalid project identity' using errcode = '22023';
  end if;

  update public.projects p set name = v_name, customer_name = v_customer, updated_at = pg_catalog.now()
  where p.id = p_project_id and p.tenant_id = p_tenant_id
    and exists (select 1 from public.tenant_members m where m.tenant_id = p.tenant_id
      and m.user_id = v_user and m.role = 'OWNER')
  returning pg_catalog.jsonb_build_object('id', p.id, 'tenant_id', p.tenant_id, 'name', p.name, 'customer_name', p.customer_name)
  into v_saved;
  if v_saved is null then
    raise exception 'Project unavailable' using errcode = '42501';
  end if;
  return v_saved;
end $$;
revoke all on function public.save_project_identity(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.save_project_identity(uuid, uuid, text, text) to authenticated;
