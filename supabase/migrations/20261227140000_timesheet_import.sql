-- P11d: timesheets imported from the owner's Excel. Hours may have no object yet (the sheet does not say where),
-- and the month's advances and bonuses ("АВАНС", "ЗП+") are stored as payouts. Owner-only; a checked month stays locked.

alter table public.crew_worklogs alter column project_id drop not null;
alter table public.crew_worklogs drop constraint if exists crew_worklogs_member_id_project_id_work_date_key;
create unique index if not exists crew_worklogs_one_per_day on public.crew_worklogs
  (member_id, coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), work_date);
alter table public.crew_worklogs drop constraint if exists crew_worklogs_source_check;
alter table public.crew_worklogs add constraint crew_worklogs_source_check check (source in ('plan', 'owner', 'telegram', 'import'));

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
  if new.project_id is not null and not exists (select 1 from public.projects p where p.id = new.project_id and p.tenant_id = new.tenant_id) then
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

create table if not exists public.crew_payouts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  member_id uuid not null,
  month date not null check (extract(day from month) = 1),
  kind text not null check (kind in ('advance', 'bonus')),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 100000000),
  paid_on date,
  source text not null default 'owner' check (source in ('owner', 'import')),
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default pg_catalog.now(),
  foreign key (tenant_id, member_id) references public.crew_members (tenant_id, id) on delete cascade
);
create index if not exists crew_payouts_month on public.crew_payouts (tenant_id, month);

create or replace function public.crew_payout_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare v_row public.crew_payouts;
begin
  v_row := case when tg_op = 'DELETE' then old else new end;
  if exists (select 1 from public.payroll_months pm where pm.tenant_id = v_row.tenant_id and pm.status <> 'draft'
    and pm.month in (v_row.month, case when tg_op = 'UPDATE' then old.month end)) then
    raise exception 'payroll_month_locked' using errcode = '55000';
  end if;
  return v_row;
end $$;
revoke all on function public.crew_payout_guard() from public, anon;
drop trigger if exists crew_payout_guard on public.crew_payouts;
create trigger crew_payout_guard before insert or update or delete on public.crew_payouts
  for each row execute function public.crew_payout_guard();

alter table public.crew_payouts enable row level security;
revoke all on public.crew_payouts from public, anon, authenticated;
grant select, insert, update, delete on public.crew_payouts to authenticated;
drop policy if exists crew_payouts_owner on public.crew_payouts;
create policy crew_payouts_owner on public.crew_payouts for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = crew_payouts.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = crew_payouts.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));
