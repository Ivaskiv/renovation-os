set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
insert into public.tenant_specializations(tenant_id,code,name_cs,name_uk,source_status) values ('20000000-0000-0000-0000-000000000001','zednik','Zedník','Муляр','Проєкт, затвердити');
insert into public.tenant_specializations(tenant_id,code,name_cs,name_uk,source_status) values ('20000000-0000-0000-0000-000000000001','zednik','Zedník','Муляр','Проєкт, затвердити') on conflict (tenant_id,code) do nothing;
do $$ begin
  if (select count(*) from public.tenant_specializations) <> 1 or (select status from public.tenant_specializations where code='zednik') <> 'DRAFT' then raise exception 'draft import failed'; end if;
  begin
    insert into public.tenant_specializations(tenant_id,code,name_cs,name_uk,source_status,status,approved_by,approved_at) values ('20000000-0000-0000-0000-000000000001','bad','a','b','draft','APPROVED',auth.uid(),now());
    raise exception 'direct approved insert succeeded';
  exception when insufficient_privilege then null; end;
  begin
    update public.tenant_specializations set status='APPROVED' where code='zednik';
    raise exception 'direct update succeeded';
  exception when insufficient_privilege then null; end;
end $$;
select public.approve_tenant_specialization('20000000-0000-0000-0000-000000000001','zednik');
insert into public.tenant_specializations(tenant_id,code,name_cs,name_uk,source_status) values ('20000000-0000-0000-0000-000000000001','zednik','Changed','Змінено','draft') on conflict (tenant_id,code) do nothing;
do $$ begin
  if not exists (select 1 from public.tenant_specializations where code='zednik' and status='APPROVED' and approved_by=auth.uid() and approved_at is not null and name_cs='Zedník') then raise exception 'approval failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$ begin
  if exists (select 1 from public.tenant_specializations where code='zednik') then raise exception 'cross-tenant read'; end if;
  begin perform public.approve_tenant_specialization('20000000-0000-0000-0000-000000000001','zednik'); raise exception 'cross-tenant approval'; exception when insufficient_privilege then null; end;
  begin insert into public.tenant_specializations(tenant_id,code,name_cs,name_uk,source_status) values ('20000000-0000-0000-0000-000000000001','cross','a','b','draft'); raise exception 'cross-tenant import'; exception when insufficient_privilege then null; end;
end $$;
reset role;
