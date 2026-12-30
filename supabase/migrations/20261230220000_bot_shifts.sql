-- SHIFT-01: «▶️ Почати зміну» / «⏹ Завершити зміну» in the bot. The end of a shift writes the hours into crew_worklogs
-- (the same table the timesheet and payroll read, source 'telegram'). Rules:
--  * the object = today's assignment; none today → the worker picks one of his objects of the next 7 days; none → refuse.
--  * one open shift per worker; pressing «start» again just says it is running (Telegram may also deliver twice).
--  * hours = time between the taps, rounded to 15 min, at least 15 min, never above the worker's daily limit.
--  * hours the owner typed or imported for that day are not overwritten (the owner's word wins); the schedule's 8 h are replaced.
--  * a shift left open is closed the next time the worker taps a button, or by the daily job: the real time, at most the daily limit (max 8 h),
--    and marked 'auto' so the owner can see it.
--  * a checked/paid payroll month refuses (the existing guard) — the worker is told to ask the owner.
create table if not exists public.crew_shifts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  member_id uuid not null,
  project_id uuid not null references public.projects(id) on delete cascade,
  work_date date not null,
  started_at timestamptz not null default pg_catalog.now(),
  ended_at timestamptz,
  hours numeric(4,2),
  closed_by text check (closed_by in ('worker', 'auto')),
  result text,
  foreign key (tenant_id, member_id) references public.crew_members (tenant_id, id) on delete cascade
);
create unique index if not exists crew_shifts_one_open on public.crew_shifts (member_id) where ended_at is null;
create index if not exists crew_shifts_tenant_day on public.crew_shifts (tenant_id, work_date);
alter table public.crew_shifts enable row level security;
create policy crew_shifts_owner_read on public.crew_shifts for select to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = crew_shifts.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'));

-- Writes the hours of a closed shift; returns what happened ('saved' | 'owner_set' | 'locked' | 'limit').
create or replace function public.crew_shift_write(p_shift uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare s public.crew_shifts%rowtype; w public.crew_worklogs%rowtype; v_limit numeric; v_other numeric; v_hours numeric; v_result text;
begin
  select * into s from public.crew_shifts where id = p_shift for update;
  if s.id is null or s.ended_at is null or s.result is not null then return coalesce(s.result, 'none'); end if;
  select coalesce(c.daily_hours_limit, 24) into v_limit from public.crew_members c where c.id = s.member_id;
  select coalesce(sum(x.hours), 0) into v_other from public.crew_worklogs x where x.member_id = s.member_id and x.work_date = s.work_date and x.project_id is distinct from s.project_id;
  select * into w from public.crew_worklogs x where x.member_id = s.member_id and x.project_id = s.project_id and x.work_date = s.work_date for update;
  begin
    if w.id is not null and w.source in ('owner', 'import') then v_result := 'owner_set';
    else
      v_hours := least(v_limit - v_other, case when w.source = 'telegram' then w.hours else 0 end + s.hours);
      if v_hours <= 0 then v_result := 'limit';
      elsif w.id is null then
        insert into public.crew_worklogs (tenant_id, member_id, project_id, work_date, hours, source) values (s.tenant_id, s.member_id, s.project_id, s.work_date, v_hours, 'telegram');
        v_result := 'saved';
      else
        update public.crew_worklogs set hours = v_hours, source = 'telegram' where id = w.id;
        v_result := 'saved';
      end if;
    end if;
  exception when sqlstate '55000' then v_result := 'locked';
            when sqlstate '23514' then v_result := 'limit';
  end;
  update public.crew_shifts set result = v_result where id = s.id;
  return v_result;
end $$;

-- Closes a forgotten shift at the daily limit (max 8 h).
create or replace function public.crew_shift_autoclose(p_shift uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare s public.crew_shifts%rowtype; v_limit numeric;
begin
  select * into s from public.crew_shifts where id = p_shift and ended_at is null for update;
  if s.id is null then return 'none'; end if;
  select least(8, coalesce(c.daily_hours_limit, 8)) into v_limit from public.crew_members c where c.id = s.member_id;
  -- the time really passed, rounded to 15 min, but never above the limit (a shift started at 22:00 is not 8 h)
  update public.crew_shifts set ended_at = least(pg_catalog.now(), s.started_at + pg_catalog.make_interval(mins => (v_limit * 60)::int)),
    hours = least(v_limit, greatest(0.25, pg_catalog.round(extract(epoch from (pg_catalog.now() - s.started_at)) / 900) * 0.25)), closed_by = 'auto' where id = s.id;
  return public.crew_shift_write(s.id);
end $$;

create or replace function public.telegram_shift(p_chat_id bigint, p_action text, p_project uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.crew_members%rowtype; s public.crew_shifts%rowtype; v_now timestamptz := pg_catalog.now();
  v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date; v_choices jsonb; v_project uuid; v_name text;
  v_minutes numeric; v_hours numeric; v_result text; v_auto jsonb := null;
begin
  if p_action not in ('start', 'end') then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  select * into c from public.crew_members where telegram_chat_id = p_chat_id and active and not is_demo order by telegram_linked_at desc nulls last limit 1;
  if c.id is null then return pg_catalog.jsonb_build_object('status', 'not_linked'); end if;
  select * into s from public.crew_shifts where member_id = c.id and ended_at is null for update;
  -- forgotten shift from an earlier day or longer than 16 h → closed automatically first
  if s.id is not null and (s.work_date < v_today or s.started_at < v_now - interval '16 hours') then
    v_result := public.crew_shift_autoclose(s.id);
    v_auto := pg_catalog.jsonb_build_object('date', s.work_date, 'project', (select p.name from public.projects p where p.id = s.project_id),
      'hours', (select x.hours from public.crew_shifts x where x.id = s.id), 'result', v_result);
    s := null;
  end if;
  if p_action = 'end' then
    if s.id is null then return pg_catalog.jsonb_build_object('status', 'no_open', 'auto', v_auto); end if;
    v_minutes := extract(epoch from (v_now - s.started_at)) / 60;
    v_hours := greatest(0.25, pg_catalog.round(v_minutes / 15) * 0.25);
    v_hours := least(v_hours, coalesce(c.daily_hours_limit, 24), 24);
    update public.crew_shifts set ended_at = v_now, hours = v_hours, closed_by = 'worker' where id = s.id;
    v_result := public.crew_shift_write(s.id);
    return pg_catalog.jsonb_build_object('status', 'ended', 'project', (select p.name from public.projects p where p.id = s.project_id),
      'started', s.started_at, 'ended', v_now, 'hours', v_hours, 'result', v_result);
  end if;
  -- start
  if s.id is not null then
    return pg_catalog.jsonb_build_object('status', 'already', 'project', (select p.name from public.projects p where p.id = s.project_id), 'started', s.started_at);
  end if;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'name', x.name) order by x.today desc, x.first_day, x.name) into v_choices from (
    select p.id, p.name, bool_or(a.work_date = v_today) today, min(a.work_date) first_day from public.crew_assignments a join public.projects p on p.id = a.project_id
    where a.member_id = c.id and not p.is_demo and p.archived_at is null and a.work_date between v_today and v_today + 6 group by p.id, p.name) x;
  if v_choices is null then return pg_catalog.jsonb_build_object('status', 'no_projects', 'auto', v_auto); end if;
  if p_project is not null then
    if not exists (select 1 from pg_catalog.jsonb_array_elements(v_choices) e where (e->>'id')::uuid = p_project) then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
    v_project := p_project;
  elsif exists (select 1 from public.crew_assignments a where a.member_id = c.id and a.work_date = v_today) then
    select a.project_id into v_project from public.crew_assignments a join public.projects p on p.id = a.project_id
      where a.member_id = c.id and a.work_date = v_today and not p.is_demo order by p.name limit 1;
  elsif pg_catalog.jsonb_array_length(v_choices) = 1 then v_project := (v_choices->0->>'id')::uuid;
  else return pg_catalog.jsonb_build_object('status', 'choose', 'choices', v_choices, 'auto', v_auto);
  end if;
  begin
    insert into public.crew_shifts (tenant_id, member_id, project_id, work_date, started_at) values (c.tenant_id, c.id, v_project, v_today, v_now);
  exception when unique_violation then
    select * into s from public.crew_shifts where member_id = c.id and ended_at is null;
    return pg_catalog.jsonb_build_object('status', 'already', 'project', (select p.name from public.projects p where p.id = s.project_id), 'started', s.started_at);
  end;
  select p.name into v_name from public.projects p where p.id = v_project;
  return pg_catalog.jsonb_build_object('status', 'started', 'project', v_name, 'started', v_now, 'auto', v_auto);
end $$;
revoke all on function public.telegram_shift(bigint, text, uuid) from public, anon, authenticated;
revoke all on function public.crew_shift_write(uuid) from public, anon, authenticated;
revoke all on function public.crew_shift_autoclose(uuid) from public, anon, authenticated;
grant execute on function public.telegram_shift(bigint, text, uuid) to service_role;

-- Daily job: shifts left open since yesterday are closed at the daily limit (owner sees closed_by = 'auto').
create or replace function public.crew_shifts_close_forgotten() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; n int := 0;
begin
  for v_id in select id from public.crew_shifts where ended_at is null and started_at < pg_catalog.now() - interval '16 hours' loop
    perform public.crew_shift_autoclose(v_id); n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.crew_shifts_close_forgotten() from public, anon, authenticated;
select cron.schedule('close-forgotten-shifts', '30 2 * * *', 'select public.crew_shifts_close_forgotten()');
