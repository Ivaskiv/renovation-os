-- Run only in an isolated fixture database, after the category migration.
begin;
do $$
declare a uuid := '20000000-0000-0000-0000-000000000001'; b uuid := '20000000-0000-0000-0000-000000000002';
  u uuid := '10000000-0000-0000-0000-000000000001'; v uuid := '10000000-0000-0000-0000-000000000002'; first_id uuid; duplicate_id uuid;
begin
  insert into auth.users values (u),(v);
  insert into public.tenants values (a),(b);
  insert into public.tenant_members values (a,u,'OWNER'),(b,v,'OWNER');
  insert into public.estimate_category_dictionary(tenant_id,name) values (null,'Shared'),(b,'Private B');
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('role','authenticated',true);
  if (select count(*) from public.estimate_category_dictionary) <> 1 then raise exception 'shared/private visibility'; end if;
  select id into first_id from public.create_estimate_category(a,'  Nová   práce  ');
  select id into duplicate_id from public.create_estimate_category(a,'nová práce');
  if first_id is distinct from duplicate_id or (select count(*) from public.estimate_category_dictionary where tenant_id=a) <> 1 then raise exception 'duplicate identity'; end if;
  select id into duplicate_id from public.create_estimate_category(a,' shared ');
  if not exists(select 1 from public.estimate_category_dictionary where id=duplicate_id and tenant_id is null) then raise exception 'shared duplicate'; end if;
  begin perform * from public.create_estimate_category(b,'Forbidden'); raise exception 'cross tenant write'; exception when insufficient_privilege then null; end;
  begin insert into public.estimate_category_dictionary(tenant_id,name) values(a,'Direct'); raise exception 'direct write'; exception when insufficient_privilege then null; end;
  perform set_config('role','none',true);
  begin insert into public.estimate_category_dictionary(tenant_id,name) values(a,' NOVÁ PRÁCE '); raise exception 'index duplicate'; exception when unique_violation then null; end;
  perform set_config('request.jwt.claim.sub',v::text,true);
  perform set_config('role','authenticated',true);
  if exists(select 1 from public.estimate_category_dictionary where tenant_id=a) or (select count(*) from public.estimate_category_dictionary) <> 2 then raise exception 'cross tenant read'; end if;
  perform * from public.create_estimate_category(b,'Nová práce');
  perform set_config('role','anon',true);
  begin perform * from public.create_estimate_category(a,'Anon'); raise exception 'anon allowed'; exception when insufficient_privilege then null; end;
end $$;
rollback;
