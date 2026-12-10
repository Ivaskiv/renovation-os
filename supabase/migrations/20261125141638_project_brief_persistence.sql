-- Brief values are independent of estimate quantities, prices and source imports.
alter table public.projects
  add column customer_contact text,
  add column project_address text,
  add column project_type text,
  add column work_description text,
  add column measurements jsonb,
  add column customer_budget numeric(18,2),
  add column customer_budget_currency text,
  add column material_purchasing_responsibility text,
  add column delivery_responsibility text,
  add column requested_start_date date,
  add column requested_end_date date,
  add column brief_revision bigint not null default 0 check (brief_revision >= 0);

-- Full replacement of brief fields; explicit null clears a field.
-- Definer is required because authenticated has no direct project UPDATE grant.
create function public.save_project_brief(
  p_tenant_id uuid, p_project_id uuid, p_expected_revision bigint, p_brief jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_key text;
  v_value jsonb;
  v_budget numeric;
  v_start date;
  v_end date;
  v_saved jsonb;
begin
  if v_user is null or not exists (
    select 1 from public.tenant_members m join public.projects p on p.tenant_id = m.tenant_id
    where m.tenant_id = p_tenant_id and p.id = p_project_id
      and m.user_id = v_user and m.role = 'OWNER'
  ) then
    raise exception 'Project unavailable' using errcode = '42501';
  end if;
  if p_expected_revision is null or p_expected_revision < 0
     or p_brief is null or pg_catalog.jsonb_typeof(p_brief) <> 'object' then
    raise exception 'Invalid project brief' using errcode = '22023';
  end if;
  for v_key, v_value in select * from pg_catalog.jsonb_each(p_brief) loop
    if v_key not in ('customer_contact', 'project_address', 'project_type', 'work_description',
      'measurements', 'customer_budget', 'customer_budget_currency',
      'material_purchasing_responsibility', 'delivery_responsibility',
      'requested_start_date', 'requested_end_date') then
      raise exception 'Unknown project brief field: %', v_key using errcode = '22023';
    end if;
    if v_value <> 'null'::jsonb then
      if v_key = 'measurements' then
        if pg_catalog.jsonb_typeof(v_value) <> 'object' then
          raise exception 'Measurements must be an object' using errcode = '22023';
        end if;
      elsif v_key = 'customer_budget' then
        if pg_catalog.jsonb_typeof(v_value) <> 'number' then
          raise exception 'Invalid customer budget' using errcode = '22023';
        end if;
        v_budget := (v_value #>> '{}')::numeric;
        if v_budget < 0 or v_budget >= 10000000000000000 or v_budget <> pg_catalog.trunc(v_budget, 2) then
          raise exception 'Invalid customer budget' using errcode = '22023';
        end if;
      elsif pg_catalog.jsonb_typeof(v_value) <> 'string' or pg_catalog.length(v_value #>> '{}') > 10000 then
        raise exception 'Invalid project brief field: %', v_key using errcode = '22023';
      end if;
    end if;
  end loop;
  if not (p_brief ?& array['customer_contact', 'project_address', 'project_type', 'work_description',
    'measurements', 'customer_budget', 'customer_budget_currency',
    'material_purchasing_responsibility', 'delivery_responsibility',
    'requested_start_date', 'requested_end_date']) then
    raise exception 'Missing project brief field' using errcode = '22023';
  end if;
  if p_brief->>'customer_budget_currency' is not null
     and p_brief->>'customer_budget_currency' !~ '^[A-Z]{3}$' then
    raise exception 'Invalid budget currency' using errcode = '22023';
  end if;
  begin
    if p_brief->>'requested_start_date' is not null then
      if p_brief->>'requested_start_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid date'; end if;
      v_start := (p_brief->>'requested_start_date')::date;
    end if;
    if p_brief->>'requested_end_date' is not null then
      if p_brief->>'requested_end_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid date'; end if;
      v_end := (p_brief->>'requested_end_date')::date;
    end if;
  exception when others then
    raise exception 'Invalid requested date' using errcode = '22023';
  end;
  if v_start is not null and v_end is not null and v_end < v_start then
    raise exception 'Invalid requested date range' using errcode = '22023';
  end if;

  update public.projects p set
    customer_contact = p_brief->>'customer_contact', project_address = p_brief->>'project_address',
    project_type = p_brief->>'project_type', work_description = p_brief->>'work_description',
    measurements = nullif(p_brief->'measurements', 'null'::jsonb), customer_budget = v_budget,
    customer_budget_currency = p_brief->>'customer_budget_currency',
    material_purchasing_responsibility = p_brief->>'material_purchasing_responsibility',
    delivery_responsibility = p_brief->>'delivery_responsibility',
    requested_start_date = v_start, requested_end_date = v_end,
    brief_revision = p.brief_revision + 1, updated_at = pg_catalog.now()
  where p.id = p_project_id and p.tenant_id = p_tenant_id and p.brief_revision = p_expected_revision
    and exists (select 1 from public.tenant_members m where m.tenant_id = p.tenant_id
      and m.user_id = v_user and m.role = 'OWNER')
  returning pg_catalog.jsonb_build_object(
    'id', p.id, 'tenant_id', p.tenant_id, 'brief_revision', p.brief_revision,
    'customer_contact', p.customer_contact, 'project_address', p.project_address,
    'project_type', p.project_type, 'work_description', p.work_description,
    'measurements', p.measurements, 'customer_budget', p.customer_budget,
    'customer_budget_currency', p.customer_budget_currency,
    'material_purchasing_responsibility', p.material_purchasing_responsibility,
    'delivery_responsibility', p.delivery_responsibility,
    'requested_start_date', p.requested_start_date, 'requested_end_date', p.requested_end_date
  ) into v_saved;
  if v_saved is null then
    raise exception 'Project brief revision conflict' using errcode = '40001';
  end if;
  return v_saved;
end $$;
revoke all on function public.save_project_brief(uuid, uuid, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.save_project_brief(uuid, uuid, bigint, jsonb) to authenticated;
