/* P10 monthly invoicing: a progress/final invoice can name the month of work it covers (dílčí plnění).
   period_month = first day of that month. One live invoice per object and month. DUZP = last day of the month. */
alter table public.project_invoices add column if not exists period_month date
  check (period_month is null or period_month = pg_catalog.date_trunc('month', period_month)::date);
create unique index if not exists project_invoices_one_per_month on public.project_invoices (project_id, period_month)
  where status <> 'cancelled' and period_month is not null;

drop function if exists public.create_project_invoice(uuid, uuid, text, bigint, text, integer);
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

  v_year := pg_catalog.date_part('year', v_today)::integer;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant_id::text || v_year::text, 0));
  select coalesce(max(seq), 0) + 1 into v_seq from public.project_invoices where tenant_id = p_tenant_id and year = v_year;

  insert into public.project_invoices (tenant_id, project_id, year, seq, number, kind, title, amount_cents,
    issued_on, due_on, variable_symbol, snapshot, period_month)
  values (p_tenant_id, p_project_id, v_year, v_seq, v_year::text || '-' || pg_catalog.lpad(v_seq::text, 4, '0'), p_kind,
    coalesce(nullif(pg_catalog.btrim(p_title), ''), case p_kind when 'advance' then 'Záloha' when 'progress' then case when p_period_month is null then 'Průběžná faktura' else 'Průběžná faktura za ' || pg_catalog.to_char(p_period_month, 'MM/YYYY') end else 'Konečná faktura' end),
    v_amount, v_today, v_today + p_due_days, v_year::text || pg_catalog.lpad(v_seq::text, 4, '0'),
    pg_catalog.jsonb_build_object(
      'supplier', pg_catalog.jsonb_build_object('legal_name', c.legal_name, 'ico', c.ico, 'dic', c.dic, 'vat_status', c.vat_status,
        'street', c.street_address, 'city', c.city, 'postal_code', c.postal_code, 'country', c.country_code,
        'contact', c.contact_name, 'phone', c.phone, 'email', c.contact_email, 'bank_account', c.bank_account,
        'iban', c.iban, 'registry', c.registry_details),
      'customer', pg_catalog.jsonb_build_object('name', p.customer_name, 'contact', p.customer_contact, 'address', p.project_address),
      'project', pg_catalog.jsonb_build_object('name', p.name, 'address', p.project_address, 'estimate_version', p.estimate_version),
      'contract_cents', v_price, 'invoiced_before_cents', v_invoiced, 'period_month', p_period_month), p_period_month)
  returning * into r;
  insert into public.project_events (tenant_id, project_id, kind, payload, created_by)
  values (p_tenant_id, p_project_id, 'invoice.issued', pg_catalog.jsonb_build_object('name', p.name, 'number', r.number,
    'amount_cents', r.amount_cents, 'due_on', r.due_on), v_user);
  return r;
end $$;
revoke all on function public.create_project_invoice(uuid, uuid, text, bigint, text, integer, date) from public, anon, authenticated;
grant execute on function public.create_project_invoice(uuid, uuid, text, bigint, text, integer, date) to authenticated;
