begin;
insert into public.tenants(id) values ('20000000-0000-0000-0000-000000000001'), ('20000000-0000-0000-0000-000000000002');
insert into public.tenant_members(tenant_id,user_id,role) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','OWNER');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
do $$
declare v public.tenant_specializations;
begin
  v := public.create_tenant_specialization_draft('20000000-0000-0000-0000-000000000001','  Муляр  ','  Zedník  ');
  if v.status <> 'DRAFT' or v.code !~ '^custom_[a-f0-9]{32}$' or v.name_uk <> 'Муляр' or v.name_cs <> 'Zedník' or v.approved_at is not null then raise exception 'invalid draft'; end if;
  begin perform public.create_tenant_specialization_draft('20000000-0000-0000-0000-000000000001','муляр','Other'); raise exception 'duplicate accepted'; exception when unique_violation then null; end;
  begin perform public.create_tenant_specialization_draft('20000000-0000-0000-0000-000000000001','Other',' zedník '); raise exception 'duplicate accepted'; exception when unique_violation then null; end;
  begin perform public.create_tenant_specialization_draft('20000000-0000-0000-0000-000000000001','  ','Valid'); raise exception 'empty accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.create_tenant_specialization_draft('20000000-0000-0000-0000-000000000002','Valid','Valid'); raise exception 'cross tenant accepted'; exception when insufficient_privilege then null; end;
  if (select count(*) from public.tenant_specializations) <> 1 then raise exception 'unexpected rows'; end if;
end $$;
rollback;
