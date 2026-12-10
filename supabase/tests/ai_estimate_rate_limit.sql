begin;
-- Run after the migration, inside a transaction that rolls back.
do $$
declare i integer; v_allowed boolean; v_retry integer; v_now timestamptz;
begin
  if pg_catalog.has_table_privilege('authenticated','public.ai_estimate_rate_limits','SELECT,INSERT,UPDATE,DELETE') or pg_catalog.has_table_privilege('anon','public.ai_estimate_rate_limits','SELECT,INSERT,UPDATE,DELETE') then raise exception 'counter table exposed'; end if;
  if pg_catalog.has_function_privilege('anon','public.consume_ai_estimate_limit()','EXECUTE') or not pg_catalog.has_function_privilege('authenticated','public.consume_ai_estimate_limit()','EXECUTE') then raise exception 'wrong RPC grants'; end if;
  perform pg_catalog.set_config('request.jwt.claim.sub','f0010000-0000-4000-8000-000000000001',true);
  for i in 1..5 loop
    select allowed, retry_after_seconds into v_allowed, v_retry from public.consume_ai_estimate_limit();
    if not v_allowed or v_retry <> 0 then raise exception 'request % should be allowed', i; end if;
  end loop;
  select allowed, retry_after_seconds into v_allowed, v_retry from public.consume_ai_estimate_limit();
  if v_allowed or v_retry < 1 or v_retry > 60 then raise exception 'sixth request should be denied'; end if;
  perform pg_catalog.set_config('request.jwt.claim.sub','f0010000-0000-4000-8000-000000000002',true);
  select allowed into v_allowed from public.consume_ai_estimate_limit();
  if not v_allowed then raise exception 'separate user should be allowed'; end if;
  v_now := pg_catalog.clock_timestamp();
  update public.ai_estimate_rate_limits set request_times=array[v_now - interval '61 seconds'] where user_id='f0010000-0000-4000-8000-000000000001';
  perform pg_catalog.set_config('request.jwt.claim.sub','f0010000-0000-4000-8000-000000000001',true);
  select allowed into v_allowed from public.consume_ai_estimate_limit();
  if not v_allowed then raise exception 'expired request should not count'; end if;
  perform pg_catalog.set_config('request.jwt.claim.sub','',true);
  begin perform public.consume_ai_estimate_limit(); raise exception 'missing authentication was accepted'; exception when insufficient_privilege then null; end;
end $$;

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub','f0010000-0000-4000-8000-000000000006',true);
do $$
declare v_allowed boolean;
begin
  begin perform 1 from public.ai_estimate_rate_limits; raise exception 'authenticated SELECT succeeded'; exception when insufficient_privilege then null; end;
  begin insert into public.ai_estimate_rate_limits(user_id) values ('f0010000-0000-4000-8000-000000000006'); raise exception 'authenticated INSERT succeeded'; exception when insufficient_privilege then null; end;
  begin update public.ai_estimate_rate_limits set request_times='{}'; raise exception 'authenticated UPDATE succeeded'; exception when insufficient_privilege then null; end;
  begin delete from public.ai_estimate_rate_limits; raise exception 'authenticated DELETE succeeded'; exception when insufficient_privilege then null; end;
  select allowed into v_allowed from public.consume_ai_estimate_limit();
  if not v_allowed then raise exception 'authenticated RPC should be allowed'; end if;
end $$;
reset role;
set local role anon;
do $$ begin begin perform public.consume_ai_estimate_limit(); raise exception 'anon RPC succeeded'; exception when insufficient_privilege then null; end; end $$;
reset role;
rollback;
