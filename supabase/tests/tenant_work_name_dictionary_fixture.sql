-- ISOLATED EMPTY POSTGRES DATABASE ONLY. Never run this bootstrap against Supabase Cloud.
do $$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; end $$;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table public.tenants (id uuid primary key);
create table public.tenant_members (tenant_id uuid references public.tenants, user_id uuid references auth.users, role text not null, primary key(tenant_id,user_id));
alter table public.tenant_members enable row level security;
grant select on public.tenant_members to authenticated;
create policy member_self on public.tenant_members for select to authenticated using (user_id = (select auth.uid()));

create table public.project_source_imports (tenant_id uuid primary key, source_payload jsonb not null);
create table public.project_working_estimates (tenant_id uuid primary key, document jsonb not null, revision int not null);
