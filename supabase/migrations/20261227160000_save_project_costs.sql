-- Owner costs stay editable after the estimate is sent, approved or the work has started.
-- save_project_costs writes the working estimate only when the customer part is unchanged:
-- the contract price, the tax mode and each work line (name, quantity, unit, price, group), in order.
-- Everything else in the document is the owner's own cost data (materials, transport, labour, other, per-work costs).

create or replace function public.estimate_customer_part(d jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'contractPrice', coalesce(d->>'contractPrice', ''),
    'taxMode', coalesce(d->>'taxMode', ''),
    'work', coalesce((select pg_catalog.jsonb_agg(pg_catalog.concat_ws(pg_catalog.chr(1),
        coalesce(r->>'description', ''), coalesce(r->>'quantity', ''), coalesce(r->>'unit', ''), coalesce(r->>'rate', ''), coalesce(r->>'category', '')) order by o)
      from pg_catalog.jsonb_array_elements(coalesce(d #> '{rows,work}', '[]'::jsonb)) with ordinality as t(r, o)), '[]'::jsonb))
$$;
revoke all on function public.estimate_customer_part(jsonb) from public, anon, authenticated;

create or replace function public.save_project_costs(
  p_tenant_id uuid, p_project_id uuid, p_expected_revision integer, p_document jsonb, p_expected_version integer
) returns table (revision integer, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_version integer;
  v_old jsonb;
  v_revision integer;
  v_updated_at timestamptz;
begin
  if v_user is null or not exists (
    select 1 from public.tenant_members m join public.projects p on p.tenant_id = m.tenant_id
    where m.tenant_id = p_tenant_id and p.id = p_project_id and m.user_id = v_user and m.role = 'OWNER'
  ) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_expected_version is null or p_expected_revision is null or p_expected_revision < 1
     or p_document is null or pg_catalog.jsonb_typeof(p_document) <> 'object' then
    raise exception 'Invalid working estimate' using errcode = '22023';
  end if;
  -- Same project-row lock and order as save_project_working_estimate and set_project_lifecycle.
  select p.estimate_version into v_version from public.projects p
    where p.tenant_id = p_tenant_id and p.id = p_project_id for update;
  if not found then raise exception 'Not authorized' using errcode = '42501'; end if;
  if v_version is distinct from p_expected_version then
    raise exception 'Estimate version conflict' using errcode = '40001';
  end if;
  select w.document into v_old from public.project_working_estimates w
    where w.tenant_id = p_tenant_id and w.project_id = p_project_id and w.revision = p_expected_revision;
  if not found then raise exception 'Working estimate revision conflict' using errcode = '40001'; end if;
  if public.estimate_customer_part(v_old) is distinct from public.estimate_customer_part(p_document) then
    raise exception 'customer_part_frozen' using errcode = '55000';
  end if;
  update public.project_working_estimates as w
    set document = p_document, revision = w.revision + 1, updated_at = pg_catalog.now(), updated_by = v_user
    where w.tenant_id = p_tenant_id and w.project_id = p_project_id and w.revision = p_expected_revision
    returning w.revision, w.updated_at into v_revision, v_updated_at;
  if v_revision is null then raise exception 'Working estimate revision conflict' using errcode = '40001'; end if;
  return query select v_revision, v_updated_at;
end $$;
revoke all on function public.save_project_costs(uuid, uuid, integer, jsonb, integer) from public, anon;
grant execute on function public.save_project_costs(uuid, uuid, integer, jsonb, integer) to authenticated;
