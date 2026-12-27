-- P11b: hours actually worked (worklogs) and the monthly payroll state. Owner-only, like the schedule.
-- Hours come from the schedule (8 h a day, owner corrects); later the worker confirms them in Telegram.
-- The rate is copied into each worklog when it is written, so a rate change mid-month counts from that day.
-- A checked or paid month is locked: its worklogs cannot change until the owner reopens it (new version).

alter table public.crew_members add column if not exists tax_declaration boolean not null default false;
alter table public.crew_members drop constraint if exists crew_members_engagement_kind;
alter table public.crew_members add constraint crew_members_engagement_kind check (engagement is null or engagement in ('osvc', 'dpp', 'hpp', 'fuska'));

create table if not exists public.crew_worklogs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  member_id uuid not null,
  project_id uuid not null references public.projects(id) on delete cascade,
  work_date date not null,
  hours numeric(4,2) not null check (hours > 0 and hours <= 24),
  rate_cents integer check (rate_cents is null or rate_cents between 0 and 1000000),
  source text not null default 'owner' check (source in ('plan', 'owner', 'telegram')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  foreign key (tenant_id, member_id) references public.crew_members (tenant_id, id) on delete cascade,
  unique (member_id, project_id, work_date)
);
create index if not exists crew_worklogs_month on public.crew_worklogs (tenant_id, work_date);

create table if not exists public.payroll_months (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  status text not null default 'draft' check (status in ('draft', 'checked', 'paid')),
  version integer not null default 1 check (version >= 1),
  snapshot jsonb,
  checked_at timestamptz,
  paid_at timestamptz,
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (tenant_id, month)
);

-- Same tenant for the project, the rate from the member when not given, the daily limit, and the month lock.
create or replace function public.crew_worklog_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare v_row public.crew_worklogs; v_month date; v_limit smallint; v_total numeric;
begin
  v_row := case when tg_op = 'DELETE' then old else new end;
  for v_month in select distinct pg_catalog.date_trunc('month', d)::date from (values (v_row.work_date), (case when tg_op = 'UPDATE' then old.work_date end)) as x(d) where d is not null loop
    if exists (select 1 from public.payroll_months pm where pm.tenant_id = v_row.tenant_id and pm.month = v_month and pm.status <> 'draft') then
      raise exception 'payroll_month_locked' using errcode = '55000';
    end if;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  if not exists (select 1 from public.projects p where p.id = new.project_id and p.tenant_id = new.tenant_id) then
    raise exception 'Project of another company' using errcode = '23514';
  end if;
  if new.rate_cents is null then
    select c.hourly_rate_cents into new.rate_cents from public.crew_members c where c.id = new.member_id and c.tenant_id = new.tenant_id;
  end if;
  select c.daily_hours_limit into v_limit from public.crew_members c where c.id = new.member_id and c.tenant_id = new.tenant_id;
  select coalesce(sum(w.hours), 0) into v_total from public.crew_worklogs w
    where w.member_id = new.member_id and w.work_date = new.work_date and w.id <> new.id;
  if v_total + new.hours > coalesce(v_limit, 24) then
    raise exception 'daily_hours_limit' using errcode = '23514';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end $$;
revoke all on function public.crew_worklog_guard() from public, anon;
drop trigger if exists crew_worklog_guard on public.crew_worklogs;
create trigger crew_worklog_guard before insert or update or delete on public.crew_worklogs
  for each row execute function public.crew_worklog_guard();

-- Month transitions: draft → checked → paid; reopening (back to draft) raises the version. Paid is final unless reopened.
create or replace function public.payroll_month_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'paid' then raise exception 'payroll_bad_transition' using errcode = '23514'; end if;
    if new.status = 'checked' and new.snapshot is null then raise exception 'snapshot_required' using errcode = '23514'; end if;
    new.version := 1; new.checked_at := case when new.status = 'checked' then pg_catalog.now() end; new.paid_at := null;
  elsif new.status is distinct from old.status then
    if not ((old.status = 'draft' and new.status = 'checked') or (old.status = 'checked' and new.status in ('paid', 'draft'))
      or (old.status = 'paid' and new.status = 'draft')) then
      raise exception 'payroll_bad_transition' using errcode = '23514';
    end if;
    if new.status = 'checked' and new.snapshot is null then raise exception 'snapshot_required' using errcode = '23514'; end if;
    if new.status = 'draft' then new.version := old.version + 1; new.checked_at := null; new.paid_at := null; end if;
    if new.status = 'checked' then new.checked_at := pg_catalog.now(); end if;
    if new.status = 'paid' then new.paid_at := pg_catalog.now(); end if;
  elsif old.status <> 'draft' and new.snapshot is distinct from old.snapshot then
    raise exception 'payroll_month_locked' using errcode = '55000';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end $$;
revoke all on function public.payroll_month_guard() from public, anon;
drop trigger if exists payroll_month_guard on public.payroll_months;
create trigger payroll_month_guard before insert or update on public.payroll_months
  for each row execute function public.payroll_month_guard();

alter table public.crew_worklogs enable row level security;
alter table public.payroll_months enable row level security;
revoke all on public.crew_worklogs, public.payroll_months from public, anon, authenticated;
grant select, insert, update, delete on public.crew_worklogs to authenticated;
grant select, insert, update on public.payroll_months to authenticated;
drop policy if exists crew_worklogs_owner on public.crew_worklogs;
create policy crew_worklogs_owner on public.crew_worklogs for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = crew_worklogs.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = crew_worklogs.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));
drop policy if exists payroll_months_owner on public.payroll_months;
create policy payroll_months_owner on public.payroll_months for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = payroll_months.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = payroll_months.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));
