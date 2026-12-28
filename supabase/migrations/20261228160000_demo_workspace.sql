-- DEMO-01: a full demo company (object, crew, schedule, timesheet, invoices) to learn the whole platform.
-- Everything demo is marked is_demo and named «ДЕМО · …»; it is never counted: not in home figures, finances, payroll,
-- the planner, the tariff limit, the morning digest or the invoice numbering. The owner deletes it with one button.

alter table public.projects add column if not exists is_demo boolean not null default false;
alter table public.crew_members add column if not exists is_demo boolean not null default false;

-- Tariff limit: demo objects are free. Only where the billing migration is live (plan_active_limit exists).
do $outer$
begin
  if to_regprocedure('public.plan_active_limit(text)') is null then return; end if;
  execute $sql$create or replace function public.tenant_effective_plan(p_tenant_id uuid)
returns table (plan_code text, source text, status text, current_period_end timestamptz, cancel_at_period_end boolean, active_projects integer, active_limit integer)
language plpgsql stable security definer set search_path = '' as $$
declare v_plan text; v_source text; v_status text; v_end timestamptz; v_cancel boolean := false; v_active integer;
begin
  if not exists (select 1 from public.tenant_members m where m.tenant_id = p_tenant_id and m.user_id = auth.uid()) then
    raise exception 'Not a member' using errcode = '42501';
  end if;
  select d.plan_code into v_plan from public.tenant_developer_subscriptions d
    join public.developer_plan_authorizations a on a.tenant_id = d.tenant_id and a.user_id = d.user_id and a.revoked_at is null
    where d.tenant_id = p_tenant_id limit 1;
  if v_plan is not null then v_source := 'DEVELOPER_GRANT'; v_status := 'active';
  else
    select s.plan_code, s.status, s.current_period_end, s.cancel_at_period_end into v_plan, v_status, v_end, v_cancel
      from public.tenant_subscriptions s where s.tenant_id = p_tenant_id and s.status in ('active', 'trialing', 'past_due');
    if v_plan is not null then v_source := 'STRIPE'; end if;
  end if;
  select count(*)::integer into v_active from public.projects p where p.tenant_id = p_tenant_id and p.work_status = 'in_progress' and not p.is_demo;
  return query select v_plan, v_source, v_status, v_end, coalesce(v_cancel, false), v_active, public.plan_active_limit(v_plan);
end $$;$sql$;
  execute 'revoke all on function public.tenant_effective_plan(uuid) from public, anon';
  execute 'grant execute on function public.tenant_effective_plan(uuid) to authenticated';
end $outer$;

-- Demo invoices: own numbering.
create or replace function public.create_project_invoice(
  p_tenant_id uuid, p_project_id uuid, p_kind text, p_amount_cents bigint, p_title text, p_due_days integer,
  p_period_month date default null
) returns public.project_invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  p public.projects%rowtype;
  c public.tenant_company_profiles%rowtype;
  v_price bigint; v_invoiced bigint; v_amount bigint; v_year integer; v_seq integer;
  v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date;
  r public.project_invoices%rowtype;
begin
  if v_user is null or not exists (select 1 from public.tenant_members m where m.tenant_id = p_tenant_id
      and m.user_id = v_user and m.role = 'OWNER') then
    raise exception 'Project unavailable' using errcode = '42501';
  end if;
  select * into p from public.projects where id = p_project_id and tenant_id = p_tenant_id for update;
  if not found then raise exception 'Project unavailable' using errcode = '42501'; end if;
  if p.estimate_status <> 'approved' then raise exception 'not_approved' using errcode = '22023'; end if;
  if p_kind not in ('advance', 'progress', 'final') then raise exception 'invalid_kind' using errcode = '22023'; end if;
  if p_period_month is not null and (p_kind = 'advance' or p_period_month <> pg_catalog.date_trunc('month', p_period_month)::date
      or p_period_month > pg_catalog.date_trunc('month', v_today)::date) then
    raise exception 'invalid_period' using errcode = '22023';
  end if;
  if p_period_month is not null and exists (select 1 from public.project_invoices where project_id = p_project_id
      and status <> 'cancelled' and period_month = p_period_month) then
    raise exception 'period_invoiced' using errcode = '22023';
  end if;
  if p_due_days is null or p_due_days < 0 or p_due_days > 90 then raise exception 'invalid_due' using errcode = '22023'; end if;
  select * into c from public.tenant_company_profiles where tenant_id = p_tenant_id;
  if not found or coalesce(pg_catalog.btrim(c.legal_name), '') = '' or coalesce(pg_catalog.btrim(c.ico), '') = ''
     or (coalesce(pg_catalog.btrim(c.bank_account), '') = '' and coalesce(pg_catalog.btrim(c.iban), '') = '') then
    raise exception 'company_profile_incomplete' using errcode = '22023';
  end if;
  v_price := public.project_contract_cents(p_project_id);
  select coalesce(sum(amount_cents), 0) into v_invoiced from public.project_invoices
    where project_id = p_project_id and status <> 'cancelled';
  if exists (select 1 from public.project_invoices where project_id = p_project_id and status <> 'cancelled' and kind = 'final') then
    raise exception 'final_exists' using errcode = '22023';
  end if;
  v_amount := case when p_kind = 'final' then v_price - v_invoiced else p_amount_cents end;
  if v_amount is null or v_amount <= 0 or v_invoiced + v_amount > v_price then
    raise exception 'amount_exceeds_contract' using errcode = '22023';
  end if;

  /* ДЕМО: own numbering (year 0, «ДЕМО-0001»), so a demo never takes a number from the real invoice series. */
  v_year := case when p.is_demo then 0 else pg_catalog.date_part('year', v_today)::integer end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant_id::text || v_year::text, 0));
  select coalesce(max(seq), 0) + 1 into v_seq from public.project_invoices where tenant_id = p_tenant_id and year = v_year;

  insert into public.project_invoices (tenant_id, project_id, year, seq, number, kind, title, amount_cents,
    issued_on, due_on, variable_symbol, snapshot, period_month)
  values (p_tenant_id, p_project_id, v_year, v_seq, case when p.is_demo then 'ДЕМО-' else v_year::text || '-' end || pg_catalog.lpad(v_seq::text, 4, '0'), p_kind,
    coalesce(nullif(pg_catalog.btrim(p_title), ''), case p_kind when 'advance' then 'Záloha' when 'progress' then case when p_period_month is null then 'Průběžná faktura' else 'Průběžná faktura za ' || pg_catalog.to_char(p_period_month, 'MM/YYYY') end else 'Konečná faktura' end),
    v_amount, v_today, v_today + p_due_days, v_year::text || pg_catalog.lpad(v_seq::text, 4, '0'),
    pg_catalog.jsonb_build_object(
      'supplier', pg_catalog.jsonb_build_object('legal_name', c.legal_name, 'ico', c.ico, 'dic', c.dic, 'vat_status', c.vat_status,
        'street', c.street_address, 'city', c.city, 'postal_code', c.postal_code, 'country', c.country_code,
        'contact', c.contact_name, 'phone', c.phone, 'email', c.contact_email, 'bank_account', c.bank_account,
        'iban', c.iban, 'registry', c.registry_details),
      'customer', pg_catalog.jsonb_build_object('name', p.customer_name, 'contact', p.customer_contact, 'address', p.project_address),
      'project', pg_catalog.jsonb_build_object('name', p.name, 'address', p.project_address, 'estimate_version', p.estimate_version),
      'contract_cents', v_price, 'invoiced_before_cents', v_invoiced, 'period_month', p_period_month, 'demo', p.is_demo), p_period_month)
  returning * into r;
  insert into public.project_events (tenant_id, project_id, kind, payload, created_by)
  values (p_tenant_id, p_project_id, 'invoice.issued', pg_catalog.jsonb_build_object('name', p.name, 'number', r.number,
    'amount_cents', r.amount_cents, 'due_on', r.due_on), v_user);
  return r;
end $$;
revoke all on function public.create_project_invoice(uuid, uuid, text, bigint, text, integer, date) from public, anon, authenticated;
grant execute on function public.create_project_invoice(uuid, uuid, text, bigint, text, integer, date) to authenticated;

-- A closed payroll month must not block demo data (demo is never part of a payroll).
create or replace function public.crew_worklog_guard() returns trigger
language plpgsql set search_path to '' as $$
declare v_row public.crew_worklogs; v_month date; v_limit smallint; v_total numeric; v_demo boolean;
begin
  v_row := case when tg_op = 'DELETE' then old else new end;
  v_demo := exists (select 1 from public.crew_members c where c.id = v_row.member_id and c.is_demo)
    or exists (select 1 from public.projects p where p.id = v_row.project_id and p.is_demo);
  if not v_demo then
    for v_month in select distinct pg_catalog.date_trunc('month', d)::date from (values (v_row.work_date), (case when tg_op = 'UPDATE' then old.work_date end)) as x(d) where d is not null loop
      if exists (select 1 from public.payroll_months pm where pm.tenant_id = v_row.tenant_id and pm.month = v_month and pm.status <> 'draft') then
        raise exception 'payroll_month_locked' using errcode = '55000';
      end if;
    end loop;
  end if;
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

-- Create the demo from a payload built by the app (src/domain/demoWorkspace.ts). Days are offsets from today.
-- Idempotent: if a demo object exists, returns it. Names always start with «ДЕМО · ».
create or replace function public.create_demo_workspace(p_tenant_id uuid, p_payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid(); v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date;
  v_project uuid; v_members uuid[] := '{}'; v_id uuid; m jsonb; a jsonb; w jsonb; i jsonb; v_seq integer := 0;
  pr jsonb := p_payload->'project'; v_strip text := '^ДЕМО\s*·?\s*';
begin
  if v_user is null or not exists (select 1 from public.tenant_members t where t.tenant_id = p_tenant_id and t.user_id = v_user and t.role = 'OWNER') then
    raise exception 'Tenant unavailable' using errcode = '42501';
  end if;
  select id into v_project from public.projects where tenant_id = p_tenant_id and is_demo order by created_at limit 1;
  if v_project is not null then return v_project; end if;
  if pg_catalog.jsonb_typeof(p_payload) <> 'object' or pg_catalog.jsonb_typeof(p_payload->'document') <> 'object' or pg_catalog.length(p_payload::text) > 200000
     or pg_catalog.jsonb_array_length(coalesce(p_payload->'members', '[]')) not between 1 and 8 or pg_catalog.jsonb_array_length(coalesce(p_payload->'assignments', '[]')) > 300
     or pg_catalog.jsonb_array_length(coalesce(p_payload->'worklogs', '[]')) > 300 or pg_catalog.jsonb_array_length(coalesce(p_payload->'invoices', '[]')) > 6 then
    raise exception 'invalid_payload' using errcode = '22023';
  end if;

  for m in select * from pg_catalog.jsonb_array_elements(p_payload->'members') loop
    insert into public.crew_members (tenant_id, name, trade, phone, hourly_rate_cents, speed, engagement, is_demo)
    values (p_tenant_id, pg_catalog.left('ДЕМО · ' || pg_catalog.regexp_replace(coalesce(m->>'name', 'Працівник'), v_strip, ''), 80),
      nullif(m->>'trade', ''), nullif(m->>'phone', ''), (m->>'rate_cents')::integer, coalesce((m->>'speed')::numeric, 1), nullif(m->>'engagement', ''), true)
    returning id into v_id;
    v_members := v_members || v_id;
  end loop;

  insert into public.projects (tenant_id, name, customer_name, customer_contact, project_address, project_type, work_description,
    requested_start_date, requested_end_date, estimate_status, estimate_sent_at, estimate_approved_at, work_status, work_started_at,
    approved_contract_cents, is_demo)
  values (p_tenant_id, pg_catalog.left('ДЕМО · ' || pg_catalog.regexp_replace(coalesce(pr->>'name', 'Об’єкт'), v_strip, ''), 160),
    pg_catalog.left('ДЕМО · ' || pg_catalog.regexp_replace(coalesce(pr->>'customer_name', 'Замовник'), v_strip, ''), 160),
    pr->>'customer_contact', pr->>'address', pr->>'type', pr->>'description',
    v_today + coalesce((pr->>'start_day')::integer, -14), v_today + coalesce((pr->>'end_day')::integer, 30),
    'approved', pg_catalog.now() - interval '20 days', pg_catalog.now() - interval '18 days', 'in_progress', pg_catalog.now() - interval '14 days',
    (pr->>'contract_cents')::bigint, true)
  returning id into v_project;
  insert into public.project_working_estimates (tenant_id, project_id, revision, document, updated_by)
  values (p_tenant_id, v_project, 1, p_payload->'document', v_user);

  for a in select * from pg_catalog.jsonb_array_elements(coalesce(p_payload->'assignments', '[]')) loop
    insert into public.crew_assignments (tenant_id, member_id, project_id, work_date, note)
    values (p_tenant_id, v_members[(a->>'m')::integer + 1], v_project, v_today + (a->>'day')::integer, nullif(a->>'note', ''))
    on conflict (member_id, work_date) do nothing;
  end loop;
  for w in select * from pg_catalog.jsonb_array_elements(coalesce(p_payload->'worklogs', '[]')) loop
    insert into public.crew_worklogs (tenant_id, member_id, project_id, work_date, hours, source)
    values (p_tenant_id, v_members[(w->>'m')::integer + 1], v_project, v_today + (w->>'day')::integer, (w->>'hours')::numeric, 'owner');
  end loop;
  select coalesce(max(seq), 0) into v_seq from public.project_invoices where tenant_id = p_tenant_id and year = 0;
  for i in select * from pg_catalog.jsonb_array_elements(coalesce(p_payload->'invoices', '[]')) loop
    v_seq := v_seq + 1;
    insert into public.project_invoices (tenant_id, project_id, year, seq, number, kind, title, amount_cents, issued_on, due_on, paid_on, status, variable_symbol, snapshot, period_month)
    values (p_tenant_id, v_project, 0, v_seq, 'ДЕМО-' || pg_catalog.lpad(v_seq::text, 4, '0'), i->>'kind', i->>'title', (i->>'amount_cents')::bigint,
      v_today + (i->>'issued_day')::integer, v_today + (i->>'issued_day')::integer + coalesce((i->>'due_days')::integer, 14),
      case when i ? 'paid_day' then v_today + (i->>'paid_day')::integer end, case when i ? 'paid_day' then 'paid' else 'issued' end,
      '0', pg_catalog.jsonb_build_object('demo', true,
        'supplier', pg_catalog.jsonb_build_object('legal_name', 'ДЕМО · Ваша фірма s.r.o.', 'ico', '00000000', 'vat_status', 'NON_PAYER', 'bank_account', '0000000000/0000'),
        'customer', pg_catalog.jsonb_build_object('name', 'ДЕМО · ' || coalesce(pr->>'customer_name', ''), 'address', pr->>'address'),
        'project', pg_catalog.jsonb_build_object('name', 'ДЕМО · ' || coalesce(pr->>'name', ''), 'address', pr->>'address', 'estimate_version', 1),
        'contract_cents', (pr->>'contract_cents')::bigint, 'invoiced_before_cents', 0, 'period_month', nullif(i->>'period_month', '')),
      nullif(i->>'period_month', '')::date);
  end loop;
  return v_project;
end $$;
revoke all on function public.create_demo_workspace(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.create_demo_workspace(uuid, jsonb) to authenticated;

-- Delete every demo thing of the company (objects with estimate, schedule, timesheet, invoices, links; demo workers).
create or replace function public.delete_demo_workspace(p_tenant_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_projects integer; v_members integer;
begin
  if auth.uid() is null or not exists (select 1 from public.tenant_members t where t.tenant_id = p_tenant_id and t.user_id = auth.uid() and t.role = 'OWNER') then
    raise exception 'Tenant unavailable' using errcode = '42501';
  end if;
  delete from public.crew_worklogs w where w.tenant_id = p_tenant_id
    and (w.project_id in (select id from public.projects where tenant_id = p_tenant_id and is_demo) or w.member_id in (select id from public.crew_members where tenant_id = p_tenant_id and is_demo));
  delete from public.projects where tenant_id = p_tenant_id and is_demo;
  get diagnostics v_projects = row_count;
  delete from public.crew_members where tenant_id = p_tenant_id and is_demo;
  get diagnostics v_members = row_count;
  return v_projects + v_members;
end $$;
revoke all on function public.delete_demo_workspace(uuid) from public, anon, authenticated;
grant execute on function public.delete_demo_workspace(uuid) to authenticated;

-- Morning digest without demo.
create or replace function public.telegram_digest(p_chat_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date; v_out jsonb := '[]'::jsonb; t record;
begin
  for t in select l.tenant_id, tn.name from public.telegram_links l join public.tenants tn on tn.id = l.tenant_id
    join public.tenant_members m on m.tenant_id = l.tenant_id and m.user_id = l.user_id and m.role = 'OWNER'
    where l.chat_id = p_chat_id loop
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'company', t.name, 'date', v_today,
      'overdue', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('number', i.number, 'project', p.name, 'amount_cents', i.amount_cents, 'due_on', i.due_on) order by i.due_on)
        from public.project_invoices i join public.projects p on p.id = i.project_id where i.tenant_id = t.tenant_id and not p.is_demo and i.status = 'issued' and i.due_on < v_today), '[]'::jsonb),
      'due_soon', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('number', i.number, 'project', p.name, 'amount_cents', i.amount_cents, 'due_on', i.due_on) order by i.due_on)
        from public.project_invoices i join public.projects p on p.id = i.project_id where i.tenant_id = t.tenant_id and not p.is_demo and i.status = 'issued' and i.due_on between v_today and v_today + 3), '[]'::jsonb),
      'waiting_approval', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('project', p.name, 'sent_at', p.estimate_sent_at) order by p.estimate_sent_at)
        from public.projects p where p.tenant_id = t.tenant_id and not p.is_demo and p.estimate_status = 'sent' and p.estimate_sent_at < pg_catalog.now() - interval '3 days'), '[]'::jsonb),
      'crew_today', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('project', x.name, 'people', x.people) order by x.name)
        from (select p.name, pg_catalog.string_agg(c.name, ', ' order by c.name) people from public.crew_assignments a
          join public.projects p on p.id = a.project_id join public.crew_members c on c.id = a.member_id
          where a.tenant_id = t.tenant_id and a.work_date = v_today and not p.is_demo and not c.is_demo group by p.name) x), '[]'::jsonb),
      'no_crew', case when extract(isodow from v_today) > 6 then '[]'::jsonb else coalesce((select pg_catalog.jsonb_agg(p.name order by p.name) from public.projects p
        where p.tenant_id = t.tenant_id and not p.is_demo and p.work_status = 'in_progress' and (p.requested_end_date is null or p.requested_end_date >= v_today)
          and not exists (select 1 from public.crew_assignments a where a.project_id = p.id and a.work_date = v_today)), '[]'::jsonb) end,
      'idle', case when extract(isodow from v_today) > 6 then '[]'::jsonb else coalesce((select pg_catalog.jsonb_agg(c.name order by c.name) from public.crew_members c
        where c.tenant_id = t.tenant_id and c.active and not c.is_demo and not exists (select 1 from public.crew_assignments a where a.member_id = c.id and a.work_date = v_today)), '[]'::jsonb) end
    ));
  end loop;
  return v_out;
end $$
;
