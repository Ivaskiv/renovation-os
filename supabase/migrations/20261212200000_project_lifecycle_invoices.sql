-- LIFECYCLE-01: estimate status, work status, invoices and one project event stream.
-- State machine (enforced only here, never in the client):
--   estimate: draft --send--> sent --approve--> approved
--                              sent --reject--> rejected --send--> sent (version + 1)
--             sent|approved --reopen--> draft (version + 1, only before work starts)
--   work:     not_started --start (estimate approved)--> in_progress --finish--> finished
-- Every transition and every invoice change writes one row to project_events (read by Telegram).

alter table public.projects
  add column if not exists estimate_version integer not null default 1,
  add column if not exists estimate_status text not null default 'draft',
  add column if not exists estimate_sent_at timestamptz,
  add column if not exists estimate_approved_at timestamptz,
  add column if not exists work_status text not null default 'not_started',
  add column if not exists work_started_at timestamptz,
  add column if not exists work_finished_at timestamptz,
  add column if not exists lifecycle_revision bigint not null default 0;

alter table public.projects drop constraint if exists projects_estimate_status_check;
alter table public.projects add constraint projects_estimate_status_check
  check (estimate_status in ('draft', 'sent', 'approved', 'rejected'));
alter table public.projects drop constraint if exists projects_work_status_check;
alter table public.projects add constraint projects_work_status_check
  check (work_status in ('not_started', 'in_progress', 'finished'));

create table if not exists public.project_events (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  kind text not null check (pg_catalog.length(kind) between 1 and 60),
  payload jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default pg_catalog.now(),
  notified_at timestamptz
);
create index if not exists project_events_tenant_created on public.project_events (tenant_id, created_at desc);
create index if not exists project_events_unnotified on public.project_events (created_at) where notified_at is null;
alter table public.project_events enable row level security;
revoke all on public.project_events from public, anon, authenticated;
grant select on public.project_events to authenticated;
create policy project_events_owner_read on public.project_events for select to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = project_events.tenant_id
    and m.user_id = auth.uid() and m.role = 'OWNER'));

create table if not exists public.project_invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  year integer not null,
  seq integer not null,
  number text not null,
  kind text not null check (kind in ('advance', 'progress', 'final')),
  title text not null check (pg_catalog.length(title) between 1 and 200),
  amount_cents bigint not null check (amount_cents > 0),
  issued_on date not null,
  due_on date not null,
  paid_on date,
  status text not null default 'issued' check (status in ('issued', 'paid', 'cancelled')),
  variable_symbol text not null,
  snapshot jsonb not null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (tenant_id, year, seq),
  check (due_on >= issued_on),
  check ((status = 'paid') = (paid_on is not null))
);
create index if not exists project_invoices_project on public.project_invoices (project_id, issued_on);
create index if not exists project_invoices_open_due on public.project_invoices (due_on) where status = 'issued';
alter table public.project_invoices enable row level security;
revoke all on public.project_invoices from public, anon, authenticated;
grant select on public.project_invoices to authenticated;
create policy project_invoices_owner_read on public.project_invoices for select to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = project_invoices.tenant_id
    and m.user_id = auth.uid() and m.role = 'OWNER'));

-- Contract price in cents from the saved working estimate (0 when missing or not a number).
create or replace function public.project_contract_cents(p_project_id uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when pg_catalog.replace(pg_catalog.replace(e.document->>'contractPrice', ' ', ''), ',', '.') ~ '^[0-9]+(\.[0-9]{1,2})?$'
      then pg_catalog.round(pg_catalog.replace(pg_catalog.replace(e.document->>'contractPrice', ' ', ''), ',', '.')::numeric * 100)::bigint end
    from public.project_working_estimates e where e.project_id = p_project_id), 0)
$$;
revoke all on function public.project_contract_cents(uuid) from public, anon, authenticated;

create or replace function public.set_project_lifecycle(
  p_tenant_id uuid, p_project_id uuid, p_action text, p_expected_revision bigint
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  p public.projects%rowtype;
  v_price bigint;
begin
  if v_user is null or not exists (select 1 from public.tenant_members m where m.tenant_id = p_tenant_id
      and m.user_id = v_user and m.role = 'OWNER') then
    raise exception 'Project unavailable' using errcode = '42501';
  end if;
  select * into p from public.projects where id = p_project_id and tenant_id = p_tenant_id for update;
  if not found then raise exception 'Project unavailable' using errcode = '42501'; end if;
  if p.lifecycle_revision <> p_expected_revision then raise exception 'conflict' using errcode = '40001'; end if;
  v_price := public.project_contract_cents(p_project_id);

  if p_action = 'send' and p.estimate_status in ('draft', 'rejected') then
    if v_price <= 0 then raise exception 'price_required' using errcode = '22023'; end if;
    p.estimate_version := p.estimate_version + case when p.estimate_status = 'rejected' then 1 else 0 end;
    p.estimate_status := 'sent'; p.estimate_sent_at := pg_catalog.now(); p.estimate_approved_at := null;
  elsif p_action = 'approve' and p.estimate_status = 'sent' then
    p.estimate_status := 'approved'; p.estimate_approved_at := pg_catalog.now();
  elsif p_action = 'reject' and p.estimate_status = 'sent' then
    p.estimate_status := 'rejected';
  elsif p_action = 'reopen' and p.estimate_status in ('sent', 'approved') and p.work_status = 'not_started' then
    if exists (select 1 from public.project_invoices i where i.project_id = p.id and i.status <> 'cancelled') then
      raise exception 'invoices_exist' using errcode = '22023';
    end if;
    p.estimate_status := 'draft'; p.estimate_version := p.estimate_version + 1;
    p.estimate_sent_at := null; p.estimate_approved_at := null;
  elsif p_action = 'start' and p.estimate_status = 'approved' and p.work_status = 'not_started' then
    p.work_status := 'in_progress'; p.work_started_at := pg_catalog.now();
  elsif p_action = 'finish' and p.work_status = 'in_progress' then
    p.work_status := 'finished'; p.work_finished_at := pg_catalog.now();
  else
    raise exception 'invalid_transition' using errcode = '22023';
  end if;

  update public.projects set estimate_version = p.estimate_version, estimate_status = p.estimate_status,
    estimate_sent_at = p.estimate_sent_at, estimate_approved_at = p.estimate_approved_at,
    work_status = p.work_status, work_started_at = p.work_started_at, work_finished_at = p.work_finished_at,
    lifecycle_revision = p.lifecycle_revision + 1, updated_at = pg_catalog.now()
  where id = p.id;
  insert into public.project_events (tenant_id, project_id, kind, payload, created_by)
  values (p_tenant_id, p.id, 'lifecycle.' || p_action,
    pg_catalog.jsonb_build_object('name', p.name, 'version', p.estimate_version, 'price_cents', v_price), v_user);
  return pg_catalog.jsonb_build_object('estimate_version', p.estimate_version, 'estimate_status', p.estimate_status,
    'estimate_sent_at', p.estimate_sent_at, 'estimate_approved_at', p.estimate_approved_at,
    'work_status', p.work_status, 'work_started_at', p.work_started_at, 'work_finished_at', p.work_finished_at,
    'lifecycle_revision', p.lifecycle_revision + 1);
end $$;
revoke all on function public.set_project_lifecycle(uuid, uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.set_project_lifecycle(uuid, uuid, text, bigint) to authenticated;

-- Issues an invoice. Amount: advance/progress as given; final = everything not yet invoiced.
-- Snapshot freezes supplier and customer details so a later profile edit never changes an issued invoice.
create or replace function public.create_project_invoice(
  p_tenant_id uuid, p_project_id uuid, p_kind text, p_amount_cents bigint, p_title text, p_due_days integer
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

  v_year := pg_catalog.date_part('year', v_today)::integer;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant_id::text || v_year::text, 0));
  select coalesce(max(seq), 0) + 1 into v_seq from public.project_invoices where tenant_id = p_tenant_id and year = v_year;

  insert into public.project_invoices (tenant_id, project_id, year, seq, number, kind, title, amount_cents,
    issued_on, due_on, variable_symbol, snapshot)
  values (p_tenant_id, p_project_id, v_year, v_seq, v_year::text || '-' || pg_catalog.lpad(v_seq::text, 4, '0'), p_kind,
    coalesce(nullif(pg_catalog.btrim(p_title), ''), case p_kind when 'advance' then 'Záloha' when 'progress' then 'Průběžná faktura' else 'Konečná faktura' end),
    v_amount, v_today, v_today + p_due_days, v_year::text || pg_catalog.lpad(v_seq::text, 4, '0'),
    pg_catalog.jsonb_build_object(
      'supplier', pg_catalog.jsonb_build_object('legal_name', c.legal_name, 'ico', c.ico, 'dic', c.dic, 'vat_status', c.vat_status,
        'street', c.street_address, 'city', c.city, 'postal_code', c.postal_code, 'country', c.country_code,
        'contact', c.contact_name, 'phone', c.phone, 'email', c.contact_email, 'bank_account', c.bank_account,
        'iban', c.iban, 'registry', c.registry_details),
      'customer', pg_catalog.jsonb_build_object('name', p.customer_name, 'contact', p.customer_contact, 'address', p.project_address),
      'project', pg_catalog.jsonb_build_object('name', p.name, 'address', p.project_address, 'estimate_version', p.estimate_version),
      'contract_cents', v_price, 'invoiced_before_cents', v_invoiced))
  returning * into r;
  insert into public.project_events (tenant_id, project_id, kind, payload, created_by)
  values (p_tenant_id, p_project_id, 'invoice.issued', pg_catalog.jsonb_build_object('name', p.name, 'number', r.number,
    'amount_cents', r.amount_cents, 'due_on', r.due_on), v_user);
  return r;
end $$;
revoke all on function public.create_project_invoice(uuid, uuid, text, bigint, text, integer) from public, anon, authenticated;
grant execute on function public.create_project_invoice(uuid, uuid, text, bigint, text, integer) to authenticated;

create or replace function public.set_project_invoice_status(
  p_tenant_id uuid, p_invoice_id uuid, p_action text, p_paid_on date
) returns public.project_invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  r public.project_invoices%rowtype;
  v_name text;
begin
  if v_user is null or not exists (select 1 from public.tenant_members m where m.tenant_id = p_tenant_id
      and m.user_id = v_user and m.role = 'OWNER') then
    raise exception 'Invoice unavailable' using errcode = '42501';
  end if;
  select * into r from public.project_invoices where id = p_invoice_id and tenant_id = p_tenant_id for update;
  if not found then raise exception 'Invoice unavailable' using errcode = '42501'; end if;
  if p_action = 'paid' and r.status = 'issued' then
    if p_paid_on is null or p_paid_on < r.issued_on or p_paid_on > (pg_catalog.now() at time zone 'Europe/Prague')::date then
      raise exception 'invalid_paid_on' using errcode = '22023';
    end if;
    update public.project_invoices set status = 'paid', paid_on = p_paid_on, updated_at = pg_catalog.now() where id = r.id returning * into r;
  elsif p_action = 'unpaid' and r.status = 'paid' then
    update public.project_invoices set status = 'issued', paid_on = null, updated_at = pg_catalog.now() where id = r.id returning * into r;
  elsif p_action = 'cancel' and r.status = 'issued' then
    update public.project_invoices set status = 'cancelled', updated_at = pg_catalog.now() where id = r.id returning * into r;
  else
    raise exception 'invalid_transition' using errcode = '22023';
  end if;
  select name into v_name from public.projects where id = r.project_id;
  insert into public.project_events (tenant_id, project_id, kind, payload, created_by)
  values (p_tenant_id, r.project_id, 'invoice.' || p_action, pg_catalog.jsonb_build_object('name', v_name, 'number', r.number,
    'amount_cents', r.amount_cents), v_user);
  return r;
end $$;
revoke all on function public.set_project_invoice_status(uuid, uuid, text, date) from public, anon, authenticated;
grant execute on function public.set_project_invoice_status(uuid, uuid, text, date) to authenticated;
