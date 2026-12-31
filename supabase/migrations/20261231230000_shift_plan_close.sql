-- SHIFT-02: planned hours per day, automatic close at the planned end, and the owner may end a worker's shift.
--  * crew_assignments: planned_start/planned_end (default 07:00–15:30).
--  * every 15 min: an open shift whose planned end passed 15 min ago is closed AT the planned end (closed_by 'auto'), the worker is told.
--  * owner ends it from the app (owner_end_shift) or the bot (telegram_owner_end_shift): 'now' or HH:MM today, never before the start or in the future.
alter table public.crew_assignments add column if not exists planned_start time not null default '07:00',
  add column if not exists planned_end time not null default '15:30';
alter table public.crew_shifts drop constraint if exists crew_shifts_closed_by_check;
alter table public.crew_shifts add constraint crew_shifts_closed_by_check check (closed_by in ('worker', 'auto', 'owner'));

create or replace function public.crew_shift_close_at(p_shift uuid, p_end timestamptz, p_by text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.crew_shifts%rowtype; v_limit numeric; v_hours numeric; v_result text; c public.crew_members%rowtype; v_text text;
begin
  select * into s from public.crew_shifts where id = p_shift and ended_at is null for update;
  if s.id is null then return pg_catalog.jsonb_build_object('status', 'no_open'); end if;
  if p_end <= s.started_at or p_end > pg_catalog.now() + interval '1 minute' then return pg_catalog.jsonb_build_object('status', 'bad_time'); end if;
  select * into c from public.crew_members where id = s.member_id;
  v_limit := least(coalesce(c.daily_hours_limit, 24), 24);
  v_hours := least(v_limit, greatest(0.25, pg_catalog.round(extract(epoch from (p_end - s.started_at)) / 900) * 0.25));
  update public.crew_shifts set ended_at = p_end, hours = v_hours, closed_by = p_by where id = s.id;
  v_result := public.crew_shift_write(s.id);
  if c.telegram_chat_id is not null then
    v_text := case p_by when 'owner' then '⏹ Власник завершив вашу зміну о ' else '🕒 Зміну закрито автоматично о ' end
      || pg_catalog.to_char(p_end at time zone 'Europe/Prague', 'HH24:MI')
      || case when p_by = 'auto' then ' (кінець за планом)' else '' end
      || ' · «' || (select p.name from public.projects p where p.id = s.project_id) || '»: ' || pg_catalog.replace(v_hours::text, '.', ',') || ' год.'
      || case when p_by = 'auto' then pg_catalog.chr(10) || 'Працювали довше — напишіть власнику.' else '' end;
    insert into public.telegram_outbox (chat_id, text) values (c.telegram_chat_id, v_text);
  end if;
  return pg_catalog.jsonb_build_object('status', 'ended', 'name', c.name, 'hours', v_hours, 'result', v_result, 'ended', p_end);
end $$;

create or replace function public.crew_shifts_close_planned() returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select s.id, ((s.work_date + a.planned_end) at time zone 'Europe/Prague') as plan_end
    from public.crew_shifts s join public.crew_assignments a on a.member_id = s.member_id and a.work_date = s.work_date
    where s.ended_at is null and a.planned_end > a.planned_start
  loop
    if r.plan_end > (select started_at from public.crew_shifts where id = r.id) and pg_catalog.now() > r.plan_end + interval '15 minutes' then
      perform public.crew_shift_close_at(r.id, r.plan_end, 'auto'); n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- p_end: 'now' or 'HH:MM' (today, Prague)
create or replace function public.crew_end_time(p_end text) returns timestamptz
language sql stable set search_path = '' as $$
  select case when p_end is null or p_end = 'now' then pg_catalog.now()
    when p_end ~ '^([01]?\d|2[0-3]):[0-5]\d$' then (((pg_catalog.now() at time zone 'Europe/Prague')::date + p_end::time) at time zone 'Europe/Prague')
    else null end
$$;

create or replace function public.owner_end_shift(p_member uuid, p_end text default 'now') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.crew_shifts%rowtype; v_end timestamptz := public.crew_end_time(p_end);
begin
  select x.* into s from public.crew_shifts x where x.member_id = p_member and x.ended_at is null
    and exists (select 1 from public.tenant_members m where m.tenant_id = x.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER');
  if s.id is null then return pg_catalog.jsonb_build_object('status', 'no_open'); end if;
  if v_end is null then return pg_catalog.jsonb_build_object('status', 'bad_time'); end if;
  return public.crew_shift_close_at(s.id, v_end, 'owner');
end $$;

create or replace function public.owner_open_shifts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('member', s.member_id, 'name', c.name, 'project', p.name, 'started', s.started_at,
    'plan_end', (select (s.work_date + a.planned_end) at time zone 'Europe/Prague' from public.crew_assignments a where a.member_id = s.member_id and a.work_date = s.work_date)) order by s.started_at), '[]'::jsonb)
  from public.crew_shifts s join public.crew_members c on c.id = s.member_id join public.projects p on p.id = s.project_id
  where s.ended_at is null and exists (select 1 from public.tenant_members m where m.tenant_id = s.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER')
$$;

create or replace function public.telegram_owner_open_shifts(p_chat_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o jsonb := public.telegram_owner_of_chat(p_chat_id);
begin
  if o is null then return pg_catalog.jsonb_build_object('status', 'not_owner'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'shifts', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('member', s.member_id, 'name', c.name,
    'project', p.name, 'started', s.started_at) order by s.started_at)
    from public.crew_shifts s join public.crew_members c on c.id = s.member_id join public.projects p on p.id = s.project_id
    where s.ended_at is null and s.tenant_id = (o->>'tenant_id')::uuid), '[]'::jsonb));
end $$;

create or replace function public.telegram_owner_end_shift(p_chat_id bigint, p_member uuid, p_end text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb := public.telegram_owner_of_chat(p_chat_id); s public.crew_shifts%rowtype; v_end timestamptz := public.crew_end_time(p_end);
begin
  if o is null then return pg_catalog.jsonb_build_object('status', 'not_owner'); end if;
  select * into s from public.crew_shifts where member_id = p_member and ended_at is null and tenant_id = (o->>'tenant_id')::uuid;
  if s.id is null then return pg_catalog.jsonb_build_object('status', 'no_open'); end if;
  if v_end is null then return pg_catalog.jsonb_build_object('status', 'bad_time'); end if;
  return public.crew_shift_close_at(s.id, v_end, 'owner');
end $$;

revoke all on function public.crew_shift_close_at(uuid, timestamptz, text), public.crew_shifts_close_planned(), public.telegram_owner_open_shifts(bigint),
  public.telegram_owner_end_shift(bigint, uuid, text), public.owner_end_shift(uuid, text), public.owner_open_shifts() from public, anon, authenticated;
grant execute on function public.telegram_owner_open_shifts(bigint), public.telegram_owner_end_shift(bigint, uuid, text) to service_role;
grant execute on function public.owner_end_shift(uuid, text), public.owner_open_shifts() to authenticated;

select cron.unschedule('close-planned-shifts') where exists (select 1 from cron.job where jobname = 'close-planned-shifts');
select cron.schedule('close-planned-shifts', '*/15 * * * *', 'select public.crew_shifts_close_planned()');
