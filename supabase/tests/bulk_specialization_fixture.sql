-- Isolated PostgreSQL only; never run on a live database.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create table auth.users(id uuid primary key);
create table public.tenants(id uuid primary key);
create table public.tenant_members(tenant_id uuid, user_id uuid, role text);
grant select on public.tenant_members to authenticated;
