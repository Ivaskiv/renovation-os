-- ASSISTANT-01: Рулетка's questions — 6 a minute and 120 a day per user. Clients cannot read or change counters.
create table public.ai_assistant_rate_limits (
  user_id uuid primary key,
  request_times timestamptz[] not null default '{}',
  day date not null default (pg_catalog.now() at time zone 'Europe/Prague')::date,
  day_count integer not null default 0 check (day_count >= 0),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint ai_assistant_rate_limits_max_entries check (pg_catalog.cardinality(request_times) <= 6)
);
alter table public.ai_assistant_rate_limits enable row level security;
revoke all on public.ai_assistant_rate_limits from public, anon, authenticated;

create function public.consume_ai_assistant_limit()
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); r public.ai_assistant_rate_limits%rowtype; v_now timestamptz; v_today date; v_times timestamptz[];
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  insert into public.ai_assistant_rate_limits (user_id) values (v_user) on conflict (user_id) do nothing;
  select * into r from public.ai_assistant_rate_limits where user_id = v_user for update;
  v_now := pg_catalog.clock_timestamp(); v_today := (v_now at time zone 'Europe/Prague')::date;
  if r.day <> v_today then r.day := v_today; r.day_count := 0; end if;
  select coalesce(pg_catalog.array_agg(t order by t), '{}'::timestamptz[]) into v_times from pg_catalog.unnest(r.request_times) t where t > v_now - interval '60 seconds';
  if r.day_count >= 120 then
    allowed := false; retry_after_seconds := greatest(60, pg_catalog.ceil(extract(epoch from ((v_today + 1)::timestamp at time zone 'Europe/Prague' - v_now)))::integer);
  elsif pg_catalog.cardinality(v_times) >= 6 then
    allowed := false; retry_after_seconds := greatest(1, pg_catalog.ceil(extract(epoch from (v_times[1] + interval '60 seconds' - v_now)))::integer);
  else
    v_times := pg_catalog.array_append(v_times, v_now); r.day_count := r.day_count + 1; allowed := true; retry_after_seconds := 0;
  end if;
  update public.ai_assistant_rate_limits set request_times = v_times, day = r.day, day_count = r.day_count, updated_at = v_now where user_id = v_user;
  return next;
end $$;
revoke all on function public.consume_ai_assistant_limit() from public, anon, authenticated;
grant execute on function public.consume_ai_assistant_limit() to authenticated;
