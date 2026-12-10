-- Isolated empty PostgreSQL database only, after tenant_work_name_dictionary_fixture.sql
-- and the tenant_estimate_work_catalog migration. Everything below is rolled back.
begin;
-- Supabase grants access to auth helpers; the isolated fixture does not.
grant usage on schema auth to authenticated;
do $$
declare
  owner_a uuid := '10000000-0000-0000-0000-000000000001';
  member_a uuid := '10000000-0000-0000-0000-000000000002';
  owner_b uuid := '10000000-0000-0000-0000-000000000003';
  tenant_a uuid := '20000000-0000-0000-0000-000000000001';
  tenant_b uuid := '20000000-0000-0000-0000-000000000002';
  item_id uuid;
  retry_id uuid;
  second_id uuid;
begin
  insert into auth.users(id) values (owner_a), (member_a), (owner_b);
  insert into public.tenants(id) values (tenant_a), (tenant_b);
  insert into public.tenant_members(tenant_id,user_id,role) values
    (tenant_a,owner_a,'OWNER'),(tenant_a,member_a,'MEMBER'),(tenant_b,owner_b,'OWNER');
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  perform set_config('role','authenticated',true);
  select id into item_id from public.create_tenant_estimate_work_item(tenant_a,' Prace  zdi ','30000000-0000-0000-0000-000000000001');
  select id into retry_id from public.create_tenant_estimate_work_item(tenant_a,' Prace  zdi ','30000000-0000-0000-0000-000000000001');
  if item_id <> retry_id then raise exception 'retry returned a different id'; end if;
  select id into second_id from public.create_tenant_estimate_work_item(tenant_a,' Prace  zdi ','30000000-0000-0000-0000-000000000002');
  if item_id = second_id or (select count(*) from public.tenant_estimate_work_items where tenant_id=tenant_a) <> 2 then raise exception 'same name records collapsed'; end if;
  if not exists (select 1 from public.tenant_estimate_work_items where id=item_id and tenant_id=tenant_a) then raise exception 'owner read failed'; end if;
  begin
    perform public.create_tenant_estimate_work_item(tenant_a,'different payload','30000000-0000-0000-0000-000000000001');
    raise exception 'key reused for different payload';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.create_tenant_estimate_work_item(tenant_b,'cross tenant','30000000-0000-0000-0000-000000000003');
    raise exception 'cross tenant function accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.tenant_estimate_work_items(tenant_id,name) values (tenant_b,'cross tenant');
    raise exception 'cross tenant insert accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',member_a::text,true);
  begin
    perform public.create_tenant_estimate_work_item(tenant_a,' Prace  zdi ','30000000-0000-0000-0000-000000000001');
    raise exception 'member retry accepted';
  exception when insufficient_privilege then null; end;
  if not exists (select 1 from public.tenant_estimate_work_items where id=item_id) then raise exception 'member read failed'; end if;
  begin
    insert into public.tenant_estimate_work_items(tenant_id,name) values (tenant_a,'member');
    raise exception 'member insert accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',owner_b::text,true);
  if exists (select 1 from public.tenant_estimate_work_items where id=item_id) then raise exception 'cross tenant read'; end if;
  insert into public.tenant_estimate_work_items(tenant_id,name) values (tenant_b,'prace zdi');
  begin
    update public.tenant_estimate_work_items set name='changed' where tenant_id=tenant_b;
    raise exception 'update accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('role','anon',true);
  begin
    perform * from public.tenant_estimate_work_items;
    raise exception 'anonymous read accepted';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
