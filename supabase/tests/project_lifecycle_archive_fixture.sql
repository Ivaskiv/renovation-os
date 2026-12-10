create role authenticated; create role anon;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create table public.tenant_members(tenant_id uuid, user_id uuid, role text);
grant usage on schema auth to authenticated;
create table public.projects(id uuid primary key, tenant_id uuid not null, state text not null default 'DRAFT', updated_at timestamptz default now(), constraint projects_state_check check(state in ('DRAFT','ACTIVE','COMPLETED')));
create table public.project_source_imports(project_id uuid references public.projects(id) on delete cascade, payload text);
create table public.project_working_estimates(project_id uuid references public.projects(id) on delete cascade, document text);
alter table public.projects enable row level security;
grant select on public.projects to authenticated;
create policy owner_read on public.projects for select to authenticated using(exists(select 1 from public.tenant_members m where m.tenant_id=projects.tenant_id and m.user_id=auth.uid() and m.role='OWNER'));
grant select on public.tenant_members to authenticated;
insert into public.tenant_members values ('11111111-1111-1111-1111-111111111111','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','OWNER'), ('22222222-2222-2222-2222-222222222222','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','OWNER'), ('11111111-1111-1111-1111-111111111111','cccccccc-cccc-cccc-cccc-cccccccccccc','MEMBER');
insert into public.projects(id,tenant_id) values ('10000000-0000-0000-0000-000000000000','11111111-1111-1111-1111-111111111111');
insert into public.project_source_imports values ('10000000-0000-0000-0000-000000000000','source');
insert into public.project_working_estimates values ('10000000-0000-0000-0000-000000000000','estimate');

-- Synthetic lifecycle states exercise the archive RPC independently of Cloud's current DRAFT-only constraint.
insert into public.projects(id,tenant_id,state) values ('30000000-0000-0000-0000-000000000000','11111111-1111-1111-1111-111111111111','ACTIVE'), ('40000000-0000-0000-0000-000000000000','11111111-1111-1111-1111-111111111111','COMPLETED');
