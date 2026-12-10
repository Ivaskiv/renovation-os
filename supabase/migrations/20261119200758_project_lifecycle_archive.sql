-- Archive-only contract. Existing state, SELECT and DRAFT DELETE policies remain unchanged.
-- Test on the canonical PostgreSQL with a safe transactional fixture before deployment.
alter table public.projects add column archived_at timestamptz;
alter table public.projects add column archive_revision integer not null default 0 check (archive_revision >= 0);

-- Definer is required because authenticated users have no direct UPDATE grant.
create function public.change_project_lifecycle(p_project_id uuid, p_action text, p_expected_revision integer)
returns table (id uuid, state text, archived_at timestamptz, archive_revision integer)
language plpgsql security definer set search_path = '' as $$
declare
  project public.projects%rowtype;
  desired_archived boolean;
begin
  if auth.uid() is null then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_project_id is null or p_action is null or p_action not in ('archive', 'restore') or p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Invalid archive request' using errcode = '22023';
  end if;
  select p.* into project from public.projects p
  where p.id = p_project_id and exists (
    select 1 from public.tenant_members m
    where m.tenant_id = p.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'
  ) for update;
  if not found then raise exception 'Project unavailable' using errcode = '42501'; end if;
  desired_archived := p_action = 'archive';
  if (project.archived_at is not null) = desired_archived then
    return query select p.id, p.state, p.archived_at, p.archive_revision from public.projects p where p.id = project.id;
    return;
  end if;
  if project.archive_revision <> p_expected_revision then
    raise exception 'Archive revision conflict' using errcode = '40001';
  end if;
  update public.projects p set archived_at = case when desired_archived then pg_catalog.now() else null end,
    archive_revision = p.archive_revision + 1, updated_at = pg_catalog.now() where p.id = project.id;
  return query select p.id, p.state, p.archived_at, p.archive_revision from public.projects p where p.id = project.id;
end;
$$;
revoke all on function public.change_project_lifecycle(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.change_project_lifecycle(uuid, text, integer) to authenticated;
