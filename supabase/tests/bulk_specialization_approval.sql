-- Run in an isolated database after fixture + WORKERS-01A and WORKERS-01D migrations.
insert into auth.users values ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002'),('10000000-0000-0000-0000-000000000003');
insert into public.tenants values ('20000000-0000-0000-0000-000000000001'),('20000000-0000-0000-0000-000000000002');
insert into public.tenant_members values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','OWNER'),('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','OWNER'),('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','WORKER');
insert into public.tenant_specializations(tenant_id,code,name_cs,name_uk,source_status)
select '20000000-0000-0000-0000-000000000001','item_'||lpad(i::text,4,'0'),'CS '||i,'UA '||i,'draft' from generate_series(1,1022) i;
insert into public.tenant_specializations(tenant_id,code,name_cs,name_uk,source_status,status,approved_by,approved_at) values ('20000000-0000-0000-0000-000000000001','prior','Original CZ','Original UA','original source','APPROVED','10000000-0000-0000-0000-000000000002','2025-01-01T00:00:00Z');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$ declare a text[]; n integer; v_at timestamptz; begin
  select array_agg('item_'||lpad(i::text,4,'0')) into a from generate_series(1,20) i;
  a := a || 'prior'::text;
  n := public.approve_tenant_specializations('20000000-0000-0000-0000-000000000001',a);
  if not exists (select 1 from public.tenant_specializations where code='prior' and name_cs='Original CZ' and name_uk='Original UA' and source_status='original source' and approved_by='10000000-0000-0000-0000-000000000002' and approved_at='2025-01-01T00:00:00Z') then raise exception 'prior metadata changed'; end if;
  if n <> 20 then raise exception '20 approval: %',n; end if;
  select approved_at into v_at from public.tenant_specializations where code='item_0001';
  n := public.approve_tenant_specializations('20000000-0000-0000-0000-000000000001',a);
  if n <> 0 or not exists (select 1 from public.tenant_specializations where code='item_0001' and name_cs='CS 1' and name_uk='UA 1' and source_status='draft' and approved_by=auth.uid() and approved_at=v_at) then raise exception 'idempotency/metadata'; end if;
  n := public.approve_tenant_specializations('20000000-0000-0000-0000-000000000001',array['item_0021']);
  if n <> 1 or (select status from public.tenant_specializations where code='item_0022') <> 'DRAFT' then raise exception 'subset'; end if;
  begin perform public.approve_tenant_specializations('20000000-0000-0000-0000-000000000001',array['item_0022','does_not_exist']); raise exception 'unknown accepted'; exception when invalid_parameter_value then null; end;
  if (select status from public.tenant_specializations where code='item_0022') <> 'DRAFT' then raise exception 'partial update'; end if;
  begin perform public.approve_tenant_specializations('20000000-0000-0000-0000-000000000001',array['item_0022',null]); raise exception 'null accepted'; exception when invalid_parameter_value then null; end;
  select array_agg('item_'||lpad(i::text,4,'0')) into a from generate_series(23,1022) i;
  n := public.approve_tenant_specializations('20000000-0000-0000-0000-000000000001',a);
  if n <> 1000 then raise exception '1000 approval: %',n; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
do $$ begin
  begin perform public.approve_tenant_specializations('20000000-0000-0000-0000-000000000001',array['item_0022']); raise exception 'non-owner accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$ begin
  begin perform public.approve_tenant_specializations('20000000-0000-0000-0000-000000000001',array['item_0022']); raise exception 'cross tenant accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
