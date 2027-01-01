-- PAY-01 + NET-01: how the owner pays people, and what is left for him.
-- The app never moves money. Bank: it shows a QR Platba (the owner pays in his bank app) and the owner confirms.
-- Cash: a numbered výdajový pokladní doklad, the 270 000 Kč/day limit (zákon 254/2004 Sb.), and the worker confirms
-- «отримав» in the bot. Each payment tells the worker at once what he got and what is left for the month / contract.

alter table public.crew_members add column if not exists bank_account text check (bank_account is null or length(bank_account) <= 40);

alter table public.crew_payouts add column if not exists method text check (method is null or method in ('bank', 'cash'));
alter table public.crew_payouts add column if not exists cash_doc text;
alter table public.crew_payouts add column if not exists confirmed_at timestamptz;
alter table public.crew_payouts add column if not exists sc_invoice_id uuid references public.subcontract_invoices(id) on delete set null;
alter table public.crew_payouts drop constraint if exists crew_payouts_kind_check;
alter table public.crew_payouts add constraint crew_payouts_kind_check check (kind in ('advance', 'bonus', 'invoice'));
create unique index if not exists crew_payouts_sc_invoice on public.crew_payouts (sc_invoice_id) where sc_invoice_id is not null;

create table if not exists public.tenant_finance_settings (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  legal_form text not null default 'unknown' check (legal_form in ('sro', 'osvc', 'unknown')),
  tax_pct numeric(4, 1) check (tax_pct is null or tax_pct between 0 and 60),
  overheads jsonb not null default '[]'::jsonb,            -- monthly fixed costs [{title, cents}]
  updated_at timestamptz not null default now()
);
alter table public.tenant_finance_settings enable row level security;
drop policy if exists tenant_finance_settings_owner on public.tenant_finance_settings;
create policy tenant_finance_settings_owner on public.tenant_finance_settings for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = tenant_finance_settings.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = tenant_finance_settings.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'));
grant select, insert, update on public.tenant_finance_settings to authenticated;
revoke all on public.tenant_finance_settings from anon;

-- The owner confirms a payment he made (bank) or hands over cash. Checks the owner, the cash limit, numbers the cash
-- document, marks the subcontractor's invoice paid, and tells the worker the state in Ukrainian and Czech.
create or replace function public.owner_pay(p_payout uuid, p_method text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.crew_payouts%rowtype; c public.crew_members%rowtype; v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date;
  v_cash bigint; v_seq integer; v_doc text; v_text text; v_month_paid bigint; s public.subcontracts%rowtype; v_paid bigint;
begin
  select * into r from public.crew_payouts where id = p_payout for update;
  if r.id is null or not exists (select 1 from public.tenant_members m where m.tenant_id = r.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER') then
    raise exception 'payout_unavailable' using errcode = '42501';
  end if;
  if r.paid_on is not null then return pg_catalog.jsonb_build_object('status', 'already'); end if;
  if p_method not in ('bank', 'cash') then raise exception 'bad_method' using errcode = '22023'; end if;
  select * into c from public.crew_members where id = r.member_id;
  if p_method = 'cash' then
    select coalesce(sum(amount_cents), 0) into v_cash from public.crew_payouts where tenant_id = r.tenant_id and member_id = r.member_id and method = 'cash' and paid_on = v_today;
    if v_cash + r.amount_cents > 27000000 then raise exception 'cash_limit' using errcode = '22023'; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('vpd:' || r.tenant_id::text || pg_catalog.date_part('year', v_today)::text, 0));
    select coalesce(max(pg_catalog.split_part(cash_doc, '-', 3)::integer), 0) + 1 into v_seq from public.crew_payouts
      where tenant_id = r.tenant_id and cash_doc like 'VPD-' || pg_catalog.date_part('year', v_today)::text || '-%';
    v_doc := 'VPD-' || pg_catalog.date_part('year', v_today)::text || '-' || pg_catalog.lpad(v_seq::text, 3, '0');
  end if;
  update public.crew_payouts set paid_on = v_today, method = p_method, cash_doc = v_doc where id = r.id;
  if r.sc_invoice_id is not null then
    update public.subcontract_invoices set status = 'paid' where id = r.sc_invoice_id and status = 'approved';
    select s2.* into s from public.subcontract_invoices i join public.subcontracts s2 on s2.id = i.subcontract_id where i.id = r.sc_invoice_id;
    select coalesce(sum(amount_cents), 0) into v_paid from public.subcontract_invoices where subcontract_id = s.id and status = 'paid';
    v_text := '💸 Оплачено ' || pg_catalog.to_char(r.amount_cents / 100.0, 'FM999G999G990') || ' Kč (' || case p_method when 'bank' then 'переказ' else 'готівка ' || v_doc end || ').'
      || pg_catalog.chr(10) || 'Підряд: ' || pg_catalog.to_char(v_paid / 100.0, 'FM999G999G990') || ' з ' || pg_catalog.to_char(s.price_cents / 100.0, 'FM999G999G990') || ' Kč · лишилось ' || pg_catalog.to_char((s.price_cents - v_paid) / 100.0, 'FM999G999G990') || ' Kč.'
      || pg_catalog.chr(10) || 'Zaplaceno. Zbývá ' || pg_catalog.to_char((s.price_cents - v_paid) / 100.0, 'FM999G999G990') || ' Kč.';
  else
    select coalesce(sum(amount_cents), 0) into v_month_paid from public.crew_payouts where tenant_id = r.tenant_id and member_id = r.member_id and month = r.month and paid_on is not null;
    v_text := '💸 ' || case r.kind when 'advance' then 'Аванс' else 'Виплата' end || ' ' || pg_catalog.to_char(r.amount_cents / 100.0, 'FM999G999G990') || ' Kč (' || case p_method when 'bank' then 'переказ' else 'готівка ' || v_doc end || ').'
      || pg_catalog.chr(10) || 'За ' || pg_catalog.to_char(r.month, 'MM.YYYY') || ' вже отримано ' || pg_catalog.to_char(v_month_paid / 100.0, 'FM999G999G990') || ' Kč. Аванс віднімається від зарплати за місяць; точну суму «до виплати» побачите в розрахунковому листі.'
      || pg_catalog.chr(10) || 'Záloha se odečte od mzdy za měsíc.';
  end if;
  if c.telegram_chat_id is not null then
    insert into public.telegram_outbox (chat_id, text, markup) values (c.telegram_chat_id, v_text,
      case when p_method = 'cash' then pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('text', '✅ Отримав / Převzal jsem', 'callback_data', 'c:r:' || r.id)))) end);
  end if;
  return pg_catalog.jsonb_build_object('status', 'paid', 'cash_doc', v_doc, 'notified', c.telegram_chat_id is not null);
end $$;
revoke all on function public.owner_pay(uuid, text) from public, anon;
grant execute on function public.owner_pay(uuid, text) to authenticated;

-- the worker confirms he got the cash (protects both sides)
create or replace function public.telegram_payout_confirm(p_chat_id bigint, p_payout uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.crew_payouts%rowtype; c public.crew_members%rowtype;
begin
  select * into r from public.crew_payouts where id = p_payout for update;
  select * into c from public.crew_members where id = r.member_id;
  if r.id is null or c.telegram_chat_id is distinct from p_chat_id then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if r.paid_on is null then return pg_catalog.jsonb_build_object('status', 'not_paid'); end if;
  if r.confirmed_at is not null then return pg_catalog.jsonb_build_object('status', 'already'); end if;
  update public.crew_payouts set confirmed_at = pg_catalog.now() where id = r.id;
  insert into public.telegram_outbox (chat_id, text) select l.chat_id, '✅ ' || c.name || ' підтвердив отримання ' || pg_catalog.to_char(r.amount_cents / 100.0, 'FM999G999G990') || ' Kč готівкою (' || coalesce(r.cash_doc, '') || ').'
    from public.telegram_links l where l.tenant_id = r.tenant_id;
  return pg_catalog.jsonb_build_object('status', 'ok', 'amount', r.amount_cents);
end $$;
revoke all on function public.telegram_payout_confirm(bigint, uuid) from public, anon, authenticated;
grant execute on function public.telegram_payout_confirm(bigint, uuid) to service_role;
