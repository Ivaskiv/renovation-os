create role authenticated; create role anon;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated, anon;
create table public.tenant_members(tenant_id uuid, user_id uuid, role text);
grant select on public.tenant_members to authenticated;
create table public.projects(id uuid primary key, tenant_id uuid not null, name text not null, customer_name text, state text not null default 'DRAFT', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.projects enable row level security;
grant select on public.projects to authenticated;
create policy owner_read on public.projects for select to authenticated using(exists(select 1 from public.tenant_members m where m.tenant_id=projects.tenant_id and m.user_id=auth.uid() and m.role='OWNER'));
create table public.project_source_imports(project_id uuid, payload text);
create table public.project_working_estimates(project_id uuid, document text);
insert into public.tenant_members values ('11111111-1111-1111-1111-111111111111','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','OWNER'),('22222222-2222-2222-2222-222222222222','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','OWNER'),('11111111-1111-1111-1111-111111111111','cccccccc-cccc-cccc-cccc-cccccccccccc','MEMBER');
insert into public.projects(id,tenant_id,name,customer_name,created_at) values ('10000000-0000-0000-0000-000000000000','11111111-1111-1111-1111-111111111111','Fanda','Customer','2020-01-01'),('20000000-0000-0000-0000-000000000000','22222222-2222-2222-2222-222222222222','Other',null,'2020-01-01');
insert into public.project_source_imports values ('10000000-0000-0000-0000-000000000000','Fanda source');
insert into public.project_working_estimates values ('10000000-0000-0000-0000-000000000000','Fanda estimate');
create extension dblink;
create function public.test_brief_race(value text, delay_seconds integer) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true);
  perform set_config('role','authenticated',true);
  perform public.save_project_brief('11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000000',2,jsonb_build_object('customer_contact',null,'project_address','address','project_type','flat','work_description',value,'measurements',jsonb_build_object('area',25),'customer_budget',123.45,'customer_budget_currency','EUR','material_purchasing_responsibility','customer','delivery_responsibility','contractor','requested_start_date','2027-01-01','requested_end_date',null));
  perform pg_sleep(delay_seconds);
  return value;
end $$;
