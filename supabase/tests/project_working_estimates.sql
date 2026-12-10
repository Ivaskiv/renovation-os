-- Run only on an authorized test target; fixtures and writes are rolled back.
-- Requires at least one OWNER with an existing imported source snapshot.
begin;
do $$
declare
  v_user uuid;
  v_tenant uuid;
  v_other_tenant uuid := gen_random_uuid();
  v_project uuid := gen_random_uuid();
  v_other_project uuid := gen_random_uuid();
  v_source_project uuid;
  v_source_before jsonb;
  v_source_after jsonb;
  v_revision integer;
  v_document jsonb := '{"rows":[{"source_row":5,"quantity":"2","unit_price":"10"}],"columns":["extra"],"owner_costs":[],"metadata":{"source_sheet":"original"}}'::jsonb;
begin
  select m.user_id, m.tenant_id, s.project_id, s.source_payload
    into v_user, v_tenant, v_source_project, v_source_before
    from public.tenant_members m join public.project_source_imports s on s.tenant_id = m.tenant_id
    where m.role = 'OWNER' limit 1;
  if v_user is null then raise exception 'OWNER and source fixture required'; end if;
  insert into public.tenants (id, name) values (v_other_tenant, 'rollback test tenant');
  insert into public.projects (id, tenant_id, name) values
    (v_project, v_tenant, 'rollback estimate test'),
    (v_other_project, v_other_tenant, 'rollback other tenant project');
  insert into public.project_source_imports (tenant_id, project_id, source_kind, file_sha256, sheet_name, source_payload)
    values (v_tenant, v_project, 'LOCAL_XLSX', repeat('a', 64), v_project::text, v_source_before);
  insert into public.project_working_estimates (tenant_id, project_id, revision, document, updated_by)
    values (v_other_tenant, v_other_project, 1, '{"other":true}', v_user);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  perform set_config('role', 'authenticated', true);

  select revision into v_revision from public.save_project_working_estimate(v_tenant, v_project, 0, v_document);
  if v_revision <> 1 then raise exception 'initial revision'; end if;
  if not exists (select 1 from public.project_working_estimates where tenant_id = v_tenant and project_id = v_project and revision = 1 and document = v_document) then raise exception 'reload'; end if;
  select revision into v_revision from public.save_project_working_estimate(v_tenant, v_project, 1, jsonb_set(v_document, '{rows,0,quantity}', '"3"'));
  if v_revision <> 2 then raise exception 'update revision'; end if;
  begin
    perform * from public.save_project_working_estimate(v_tenant, v_project, 1, v_document);
    raise exception 'stale update accepted';
  exception when serialization_failure then null; end;
  begin
    perform * from public.save_project_working_estimate(v_tenant, v_project, 0, v_document);
    raise exception 'stale initial save accepted';
  exception when serialization_failure then null; end;
  if not exists (select 1 from public.project_working_estimates where tenant_id = v_tenant and project_id = v_project and revision = 2 and document #>> '{rows,0,quantity}' = '3') then raise exception 'stale write changed saved data'; end if;
  begin
    perform * from public.save_project_working_estimate(v_other_tenant, v_other_project, 0, v_document);
    raise exception 'cross tenant write accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.save_project_working_estimate(v_tenant, v_other_project, 0, v_document);
    raise exception 'forged project accepted';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.project_working_estimates where tenant_id = v_other_tenant) then raise exception 'cross tenant read'; end if;
  begin
    update public.project_working_estimates set document = '{}' where project_id = v_project;
    raise exception 'direct update accepted';
  exception when insufficient_privilege then null; end;

  perform set_config('role', 'none', true);
  select source_payload into v_source_after from public.project_source_imports where tenant_id = v_tenant and project_id = v_project;
  if v_source_before is distinct from v_source_after then raise exception 'source snapshot changed'; end if;
  select source_payload into v_source_after from public.project_source_imports where tenant_id = v_tenant and project_id = v_source_project;
  if v_source_before is distinct from v_source_after then raise exception 'original snapshot changed'; end if;
  perform set_config('role', 'anon', true);
  begin
    perform * from public.save_project_working_estimate(v_tenant, v_project, 2, v_document);
    raise exception 'anonymous write accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.project_working_estimates limit 1;
    raise exception 'anonymous read accepted';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
