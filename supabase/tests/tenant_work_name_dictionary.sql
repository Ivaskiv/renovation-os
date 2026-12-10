-- Run against an isolated test database after applying the dictionary migration.
begin;
do $$
declare
  owner_id uuid := '10000000-0000-0000-0000-000000000001';
  admin_id uuid := '10000000-0000-0000-0000-000000000002';
  reader_id uuid := '10000000-0000-0000-0000-000000000003';
  outsider_id uuid := '10000000-0000-0000-0000-000000000004';
  tenant_a uuid := '20000000-0000-0000-0000-000000000001';
  tenant_b uuid := '20000000-0000-0000-0000-000000000002';
  entry_id uuid; r integer; symbol text;
begin
  insert into auth.users(id) values (owner_id), (admin_id), (reader_id), (outsider_id);
  insert into public.tenants(id) values (tenant_a), (tenant_b);
  insert into public.tenant_members(tenant_id,user_id,role) values
    (tenant_a,owner_id,'OWNER'),(tenant_a,admin_id,'ADMIN'),(tenant_a,reader_id,'MEMBER'),(tenant_b,outsider_id,'OWNER');
  insert into public.project_source_imports values (tenant_a, '{"original":true}');
  insert into public.project_working_estimates values (tenant_a, '{"original":true}', 4);
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('role','authenticated',true);
  select id, revision into entry_id,r from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','Переклад','interier','m2');
  if r <> 1 or not exists(select 1 from public.tenant_work_name_dictionary where id=entry_id and verified_by=owner_id) then raise exception 'owner confirmation/read failed'; end if;
  begin
    perform * from public.confirm_tenant_work_name(tenant_a,null,0,' prace zdi ','інше',' INTERIER ','m²');
    raise exception 'duplicate identity accepted';
  exception when unique_violation then null; end;
  -- Explicit aliases are the only conversions; case and unknown values are preserved.
  foreach symbol in array array['m','m²','m³','kg','t','L','h','min','ks','kpl','bal'] loop
    if public.dictionary_unit_identity(symbol) collate "C" <> symbol collate "C" then
      raise exception 'unit changed: %', symbol;
    end if;
  end loop;
  if not exists(select 1 from public.tenant_work_name_dictionary where id=entry_id and unit='m2') then
    raise exception 'original unit was not preserved';
  end if;
  if public.dictionary_unit_identity('m2') <> 'm²' or public.dictionary_unit_identity('m3') <> 'm³'
     or public.dictionary_unit_identity('Pa') collate "C" = public.dictionary_unit_identity('pA') collate "C"
     or public.dictionary_unit_identity('unknown.X') collate "C" <> 'unknown.X' collate "C" then
    raise exception 'unit identity normalization failed';
  end if;
  perform * from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','x','interier','Pa');
  perform * from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','x','interier','pA');
  perform * from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','x','interier','m');
  perform * from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','x','interier','ks');
  perform * from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','x','interier','kpl');
  perform * from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','x','interier','m3');
  perform * from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','x','different context','m²');
  perform * from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','x','interier','unknown.X');
  perform * from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','x','interier','unknown.x');
  begin
    perform * from public.confirm_tenant_work_name(tenant_a,null,0,'Prace  zdi','x','interier','m³');
    raise exception 'volume alias duplicate accepted';
  exception when unique_violation then null; end;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  begin
    perform * from public.confirm_tenant_work_name(tenant_a,entry_id,1,'Prace  zdi','unauthorized admin','interier','m2');
    raise exception 'admin write accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  select revision into r from public.confirm_tenant_work_name(tenant_a,entry_id,1,'Prace  zdi','Виправлено','interier','m²');
  if r <> 2 then raise exception 'owner update failed'; end if;
  begin
    perform * from public.confirm_tenant_work_name(tenant_a,entry_id,1,'Prace  zdi','stale','interier','m2');
    raise exception 'stale update accepted';
  exception when serialization_failure then null; end;
  if not exists(select 1 from public.tenant_work_name_dictionary where id=entry_id and revision=2 and translation_uk='Виправлено' and verified_by=owner_id) then raise exception 'stale update overwrote content'; end if;
  perform set_config('request.jwt.claim.sub',reader_id::text,true);
  if not exists(select 1 from public.tenant_work_name_dictionary where id=entry_id) then raise exception 'member read denied'; end if;
  begin
    perform * from public.confirm_tenant_work_name(tenant_a,entry_id,2,'Prace  zdi','unauthorized','interier','m2');
    raise exception 'member write accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',outsider_id::text,true);
  if exists(select 1 from public.tenant_work_name_dictionary where tenant_id=tenant_a) then raise exception 'cross tenant read'; end if;
  begin
    perform * from public.confirm_tenant_work_name(tenant_a,entry_id,2,'Prace  zdi','cross tenant','interier','m2');
    raise exception 'cross tenant write accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.tenant_work_name_dictionary(tenant_id,source_cs,translation_uk,verified_by) values (tenant_b,'x','y',outsider_id);
    raise exception 'direct write accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('role','none',true);
  if not exists(select 1 from public.project_source_imports where tenant_id=tenant_a and source_payload='{"original":true}'::jsonb) or not exists(select 1 from public.project_working_estimates where tenant_id=tenant_a and document='{"original":true}'::jsonb and revision=4) then raise exception 'source or estimate changed'; end if;
  perform set_config('role','anon',true);
  begin
    perform * from public.confirm_tenant_work_name(tenant_a,null,0,'x','y','','');
    raise exception 'anonymous write accepted';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
