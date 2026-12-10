-- Disposable isolated database only; requires the synthetic fixture and dblink.
\set ON_ERROR_STOP on
do $$ begin
  if not exists(select 1 from public.projects where id='10000000-0000-0000-0000-000000000000' and name='Fanda' and state='DRAFT' and brief_revision=0 and customer_budget is null and measurements is null and requested_start_date is null and requested_end_date is null) then raise exception 'preexisting row changed by migration'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false);
do $$
declare result jsonb; p public.projects%rowtype; after_rejection public.projects%rowtype; k text;
  brief jsonb := '{"customer_contact":"mail","project_address":"address","project_type":"flat","work_description":"work","measurements":{"area":25},"customer_budget":123.45,"customer_budget_currency":"EUR","material_purchasing_responsibility":"customer","delivery_responsibility":"contractor","requested_start_date":"2026-11-25","requested_end_date":"2026-11-26"}';
begin
  result := public.save_project_brief('11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000000',0,
    brief);
  select * into p from public.projects where id='10000000-0000-0000-0000-000000000000';
  if result->>'brief_revision' <> '1' or result->>'customer_contact' <> 'mail' or p.customer_budget <> 123.45 or p.measurements <> '{"area":25}'::jsonb or p.requested_start_date is distinct from '2026-11-25'::date or p.requested_end_date is distinct from '2026-11-26'::date or p.delivery_responsibility <> 'contractor' or p.material_purchasing_responsibility <> 'customer' then raise exception 'save/readback failed'; end if;
  if p.name <> 'Fanda' or p.customer_name <> 'Customer' or p.state <> 'DRAFT' or p.tenant_id <> '11111111-1111-1111-1111-111111111111' or p.created_at <> '2020-01-01'::timestamptz then raise exception 'unrelated project field changed'; end if;
  for k in select jsonb_object_keys(brief) loop
    begin perform public.save_project_brief(p.tenant_id,p.id,1,brief - k); raise exception 'omitted key accepted: %', k; exception when invalid_parameter_value then null; end;
    select * into after_rejection from public.projects where id=p.id;
    if after_rejection is distinct from p then raise exception 'omitted key changed row: %', k; end if;
  end loop;
  result := public.save_project_brief(p.tenant_id,p.id,1,brief || '{"customer_contact":null,"requested_start_date":null,"requested_end_date":null}'::jsonb);
  if result is distinct from ((to_jsonb(p) - 'name' - 'customer_name' - 'state' - 'created_at' - 'updated_at') || '{"customer_contact":null,"requested_start_date":null,"requested_end_date":null,"brief_revision":2}'::jsonb) then raise exception 'explicit null changed another brief field'; end if;
  begin perform public.save_project_brief(p.tenant_id,p.id,0,brief); raise exception 'stale accepted'; exception when serialization_failure then null; end;
  begin perform public.save_project_brief('22222222-2222-2222-2222-222222222222','20000000-0000-0000-0000-000000000000',0,'{}'); raise exception 'cross tenant accepted'; exception when insufficient_privilege then null; end;
  begin perform public.save_project_brief(p.tenant_id,'20000000-0000-0000-0000-000000000000',0,'{}'); raise exception 'wrong pair accepted'; exception when insufficient_privilege then null; end;
  begin update public.projects set name='forged' where id=p.id; raise exception 'direct update accepted'; exception when insufficient_privilege then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,'[]'); raise exception 'invalid brief accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,brief || '{"measurements":[]}'); raise exception 'invalid measurements accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,brief || '{"customer_budget":-1}'); raise exception 'negative accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,brief || '{"customer_budget":1.234}'); raise exception 'precision accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,brief || '{"customer_budget":10000000000000000}'); raise exception 'overflow accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,brief || '{"id":"forged"}'); raise exception 'identity accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,brief || '{"requested_start_date":"2027-02-30"}'); raise exception 'invalid date accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,brief || '{"requested_start_date":"2026-1-25"}'); raise exception 'invalid start format accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,brief || '{"requested_end_date":"2026/11/26"}'); raise exception 'invalid end format accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,brief || '{"requested_end_date":"2026-02-30"}'); raise exception 'invalid end date accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.save_project_brief(p.tenant_id,p.id,2,brief || '{"requested_end_date":"2026-11-24"}'); raise exception 'inverted date range accepted'; exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claim.sub','cccccccc-cccc-cccc-cccc-cccccccccccc',false);
do $$ begin
  begin perform public.save_project_brief('11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000000',1,'{}'); raise exception 'non-owner accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','',false);
do $$ begin
  begin perform public.save_project_brief('11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000000',1,'{}'); raise exception 'missing identity accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
do $$ begin
  begin perform public.save_project_brief('11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000000',1,'{}'); raise exception 'anonymous accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if not exists(select 1 from public.project_source_imports where payload='Fanda source') or not exists(select 1 from public.project_working_estimates where document='Fanda estimate') then raise exception 'source or estimate changed'; end if;
end $$;

-- Two independent backends start from revision 2. The first keeps its row lock
-- while the second attempts the same CAS; exactly one update must commit.
select public.dblink_connect('brief_a','dbname=postgres');
select public.dblink_connect('brief_b','dbname=postgres');
select public.dblink_send_query('brief_a', $q$select public.test_brief_race('first', 1)$q$);
select pg_catalog.pg_sleep(0.2);
select public.dblink_send_query('brief_b', $q$select public.test_brief_race('second', 0)$q$);
select * from public.dblink_get_result('brief_a') as x(result text);
select * from public.dblink_get_result('brief_b', false) as x(result text);
do $$ begin
  if public.dblink_error_message('brief_b') not like '%revision conflict%' then raise exception 'second concurrent writer did not conflict: %', public.dblink_error_message('brief_b'); end if;
  if not exists(select 1 from public.projects where id='10000000-0000-0000-0000-000000000000' and brief_revision=3 and work_description='first') then raise exception 'concurrent update lost'; end if;
end $$;
select public.dblink_disconnect('brief_a'), public.dblink_disconnect('brief_b');
