-- CREW-01: real crew members and day assignments (replaces demo data).
-- Rule: one person works on at most one object per day (unique member + day). The owner of the tenant
-- manages both tables directly under RLS; tenant consistency is enforced by a trigger.

create table if not exists public.crew_members (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null check (pg_catalog.length(pg_catalog.btrim(name)) between 1 and 120),
  trade text check (trade is null or pg_catalog.length(trade) <= 80),
  phone text check (phone is null or pg_catalog.length(phone) <= 40),
  active boolean not null default true,
  created_at timestamptz not null default pg_catalog.now(),
  unique (tenant_id, id)
);
create index if not exists crew_members_tenant on public.crew_members (tenant_id, active, name);

create table if not exists public.crew_assignments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  member_id uuid not null,
  project_id uuid not null references public.projects(id) on delete cascade,
  work_date date not null,
  note text check (note is null or pg_catalog.length(note) <= 200),
  created_at timestamptz not null default pg_catalog.now(),
  foreign key (tenant_id, member_id) references public.crew_members (tenant_id, id) on delete cascade,
  unique (member_id, work_date)
);
create index if not exists crew_assignments_tenant_date on public.crew_assignments (tenant_id, work_date);
create index if not exists crew_assignments_project on public.crew_assignments (project_id, work_date);

create or replace function public.crew_assignment_same_tenant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.projects p where p.id = new.project_id and p.tenant_id = new.tenant_id) then
    raise exception 'Project unavailable' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.crew_assignment_same_tenant() from public, anon, authenticated;
drop trigger if exists crew_assignments_same_tenant on public.crew_assignments;
create trigger crew_assignments_same_tenant before insert or update on public.crew_assignments
  for each row execute function public.crew_assignment_same_tenant();

alter table public.crew_members enable row level security;
alter table public.crew_assignments enable row level security;
revoke all on public.crew_members, public.crew_assignments from public, anon, authenticated;
grant select, insert, update, delete on public.crew_members, public.crew_assignments to authenticated;

create policy crew_members_owner on public.crew_members for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = crew_members.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = crew_members.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'));
create policy crew_assignments_owner on public.crew_assignments for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = crew_assignments.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = crew_assignments.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'));
