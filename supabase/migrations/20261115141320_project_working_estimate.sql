-- Separate editable working copy; imported source snapshots are never updated.
create table public.project_working_estimates (
  tenant_id uuid not null,
  project_id uuid not null,
  revision integer not null check (revision > 0),
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid not null references auth.users(id),
  primary key (tenant_id, project_id),
  foreign key (tenant_id, project_id) references public.projects(tenant_id, id) on delete cascade
);

alter table public.project_working_estimates enable row level security;
revoke all on table public.project_working_estimates from public, anon, authenticated;
grant select on table public.project_working_estimates to authenticated;
create policy project_working_estimates_owner_read on public.project_working_estimates
  for select to authenticated using (exists (
    select 1 from public.tenant_members m
    where m.tenant_id = project_working_estimates.tenant_id
      and m.user_id = (select auth.uid()) and m.role = 'OWNER'
  ));

-- expected_revision=0 creates; subsequent writes compare against the saved revision.
-- SQLSTATE 40001 is an explicit optimistic-concurrency conflict.
create function public.save_project_working_estimate(
  p_tenant_id uuid, p_project_id uuid, p_expected_revision integer, p_document jsonb
) returns table (revision integer, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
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
  if p_expected_revision is null or p_expected_revision < 0
     or p_document is null or jsonb_typeof(p_document) <> 'object' then
    raise exception 'Invalid working estimate' using errcode = '22023';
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
revoke all on function public.save_project_working_estimate(uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.save_project_working_estimate(uuid, uuid, integer, jsonb) to authenticated;
