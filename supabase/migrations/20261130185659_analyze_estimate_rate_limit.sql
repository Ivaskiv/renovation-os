-- One rolling window per authenticated user. Clients cannot read or change counters.
create table public.ai_estimate_rate_limits (
  user_id uuid primary key,
  request_times timestamptz[] not null default '{}',
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint ai_estimate_rate_limits_max_entries check (pg_catalog.cardinality(request_times) <= 5)
);
create index ai_estimate_rate_limits_updated_at_idx on public.ai_estimate_rate_limits (updated_at);
alter table public.ai_estimate_rate_limits enable row level security;
revoke all on public.ai_estimate_rate_limits from public, anon, authenticated;

create function public.consume_ai_estimate_limit()
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_times timestamptz[];
  v_now timestamptz;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  insert into public.ai_estimate_rate_limits (user_id) values (v_user)
    on conflict (user_id) do nothing;
  select r.request_times into v_times from public.ai_estimate_rate_limits r
    where r.user_id = v_user for update;
  -- Measure time after acquiring the row lock, so concurrent requests serialize correctly.
  v_now := pg_catalog.clock_timestamp();
  select coalesce(pg_catalog.array_agg(t order by t), '{}'::timestamptz[]) into v_times
    from pg_catalog.unnest(v_times) as t where t > v_now - interval '60 seconds';
  if pg_catalog.cardinality(v_times) >= 5 then
    allowed := false;
    retry_after_seconds := greatest(1, pg_catalog.ceil(extract(epoch from (v_times[1] + interval '60 seconds' - v_now)))::integer);
  else
    v_times := pg_catalog.array_append(v_times, v_now);
    allowed := true;
    retry_after_seconds := 0;
  end if;
  update public.ai_estimate_rate_limits set request_times = v_times, updated_at = v_now where user_id = v_user;
  -- Opportunistic bounded-retention cleanup; no scheduler or paid service is required.
  if pg_catalog.random() < 0.01 then
    delete from public.ai_estimate_rate_limits where updated_at < v_now - interval '1 day';
  end if;
  return next;
end;
$$;
revoke all on function public.consume_ai_estimate_limit() from public, anon, authenticated;
grant execute on function public.consume_ai_estimate_limit() to authenticated;
