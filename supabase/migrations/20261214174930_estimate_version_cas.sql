-- Serialize estimate writes with lifecycle transitions; only a draft or a rejected estimate is editable.
create or replace function public.save_project_working_estimate(
  p_tenant_id uuid, p_project_id uuid, p_expected_revision integer, p_document jsonb, p_expected_version integer
) returns table (revision integer, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_estimate_status text;
  v_estimate_version integer;
  v_revision integer;
  v_updated_at timestamptz;
begin
  if v_user is null or not exists (
    select 1 from public.tenant_members m
    join public.projects p on p.tenant_id = m.tenant_id
    where m.tenant_id = p_tenant_id and p.id = p_project_id
      and m.user_id = v_user and m.role = 'OWNER'
  ) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_expected_version is null or p_expected_version < 1
     or p_expected_revision is null or p_expected_revision < 0
     or p_document is null or jsonb_typeof(p_document) <> 'object' then
    raise exception 'Invalid working estimate' using errcode = '22023';
  end if;

  -- Share the project-row lock and lock order with set_project_lifecycle.
  select p.estimate_status, p.estimate_version into v_estimate_status, v_estimate_version
    from public.projects p
    where p.tenant_id = p_tenant_id and p.id = p_project_id
    for update;
  if not found then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  -- A rejected estimate stays editable: the next send creates v+1 (set_project_lifecycle).
  if v_estimate_status is null or v_estimate_status not in ('draft', 'rejected') then
    raise exception 'Working estimate is read-only' using errcode = '55000';
  end if;

  if v_estimate_version is distinct from p_expected_version then
    raise exception 'Estimate version conflict' using errcode = '40001';
  end if;

  if p_expected_revision = 0 then
    insert into public.project_working_estimates as w
      (tenant_id, project_id, revision, document, updated_by)
    values (p_tenant_id, p_project_id, 1, p_document, v_user)
    on conflict (tenant_id, project_id) do nothing
    returning w.revision, w.updated_at into v_revision, v_updated_at;
  else
    update public.project_working_estimates as w
      set document = p_document, revision = w.revision + 1,
          updated_at = now(), updated_by = v_user
      where w.tenant_id = p_tenant_id and w.project_id = p_project_id
        and w.revision = p_expected_revision
      returning w.revision, w.updated_at into v_revision, v_updated_at;
  end if;
  if v_revision is null then
    raise exception 'Working estimate revision conflict' using errcode = '40001';
  end if;
  return query select v_revision, v_updated_at;
end $$;

-- The former signature cannot safely fence saves; require callers to supply the version.
-- The 4-argument signature stays callable until the new front end (5 arguments) is live on Vercel;
-- it already refuses non-draft estimates (previous migration). A follow-up migration revokes it.
revoke all on function public.save_project_working_estimate(uuid, uuid, integer, jsonb, integer) from public, anon, authenticated;
grant execute on function public.save_project_working_estimate(uuid, uuid, integer, jsonb, integer) to authenticated;
