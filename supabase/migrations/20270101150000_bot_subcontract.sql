-- BOT-SUBCONTRACT: an OSVČ subcontractor works in the bot without shifts: sees his milestones, says «етап готовий»,
-- sends his invoice number, proposes extra work (→ addendum draft). The owner gets each with buttons and decides.
-- All functions are for the bot only (service_role); every one checks who is writing and which company it is.

create table if not exists public.telegram_sc_state (
  chat_id bigint primary key,
  kind text not null check (kind in ('invoice', 'extra')),
  payload jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null default now() + interval '30 minutes'
);
alter table public.telegram_sc_state enable row level security;
revoke all on public.telegram_sc_state from public, anon, authenticated;

-- the linked OSVČ member of this chat and his subcontracts (agreed or running), with milestones and money
create or replace function public.telegram_sc_of_chat(p_chat_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when m.id is null then null else pg_catalog.jsonb_build_object('member', m.id, 'tenant', m.tenant_id, 'name', m.name,
    'subs', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'title', s.title, 'project', p.name, 'status', s.status,
      'price', s.price_cents, 'advance', s.advance_cents,
      'paid', (select coalesce(sum(i.amount_cents), 0) from public.subcontract_invoices i where i.subcontract_id = s.id and i.status = 'paid'),
      'advance_billed', exists (select 1 from public.subcontract_invoices i where i.subcontract_id = s.id and i.kind = 'advance' and i.status <> 'rejected'),
      'milestones', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'title', x.title, 'due', x.due_date, 'price', x.price_cents, 'status', x.status,
        'billed', exists (select 1 from public.subcontract_invoices i where i.milestone_id = x.id and i.status <> 'rejected')) order by x.position)
        from public.subcontract_milestones x where x.subcontract_id = s.id), '[]'::jsonb)) order by s.created_at)
      from public.subcontracts s join public.projects p on p.id = s.project_id
      where s.member_id = m.id and s.status in ('agreed', 'in_progress', 'done')), '[]'::jsonb)) end
  from (select c.* from public.crew_members c where c.telegram_chat_id = p_chat_id and c.active and c.engagement = 'osvc' limit 1) m
  right join (select 1) one on true
$$;

create or replace function public.telegram_sc_notify_owners(p_tenant uuid, p_text text, p_markup jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.telegram_outbox (chat_id, text, markup) select l.chat_id, p_text, p_markup from public.telegram_links l where l.tenant_id = p_tenant
$$;

-- «Етап готовий»
create or replace function public.telegram_sc_submit(p_chat_id bigint, p_milestone uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me jsonb := public.telegram_sc_of_chat(p_chat_id); x public.subcontract_milestones%rowtype; s public.subcontracts%rowtype; v_proj text;
begin
  if me is null then return pg_catalog.jsonb_build_object('status', 'not_sub'); end if;
  select * into x from public.subcontract_milestones where id = p_milestone for update;
  select * into s from public.subcontracts where id = x.subcontract_id;
  if s.id is null or s.member_id <> (me->>'member')::uuid then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if s.status <> 'in_progress' then return pg_catalog.jsonb_build_object('status', 'not_started'); end if;
  if x.status not in ('planned', 'rejected') then return pg_catalog.jsonb_build_object('status', 'already', 'ms', x.status); end if;
  update public.subcontract_milestones set status = 'submitted' where id = x.id;
  select name into v_proj from public.projects where id = s.project_id;
  perform public.telegram_sc_notify_owners(s.tenant_id, '🔔 ' || (me->>'name') || ' здав етап: «' || x.title || '»' || pg_catalog.chr(10) || '«' || v_proj || '» · ' || pg_catalog.to_char(x.price_cents / 100.0, 'FM999G999G990') || ' Kč'
    || pg_catalog.chr(10) || 'Перевірте на об’єкті (фото — у файлах об’єкта) і вирішіть:',
    pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('text', '✅ Прийняти', 'callback_data', 'o:ma:' || x.id), pg_catalog.jsonb_build_object('text', '↩️ Повернути', 'callback_data', 'o:mr:' || x.id)))));
  return pg_catalog.jsonb_build_object('status', 'ok', 'title', x.title);
end $$;

-- the owner decides a submitted milestone
create or replace function public.telegram_owner_ms_decide(p_chat_id bigint, p_milestone uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb := public.telegram_owner_of_chat(p_chat_id); x public.subcontract_milestones%rowtype; v_chat bigint;
begin
  if o is null then return pg_catalog.jsonb_build_object('status', 'not_owner'); end if;
  select * into x from public.subcontract_milestones where id = p_milestone and tenant_id = (o->>'tenant_id')::uuid for update;
  if x.id is null then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if x.status <> 'submitted' then return pg_catalog.jsonb_build_object('status', 'already', 'ms', x.status); end if;
  update public.subcontract_milestones set status = case when p_accept then 'accepted' else 'rejected' end where id = x.id;
  select c.telegram_chat_id into v_chat from public.subcontracts s join public.crew_members c on c.id = s.member_id where s.id = x.subcontract_id;
  if v_chat is not null then
    insert into public.telegram_outbox (chat_id, text) values (v_chat, case when p_accept
      then '✅ Етап прийнято: «' || x.title || '». Тепер можна надіслати фактуру: «🧾 Моя фактура».' || pg_catalog.chr(10) || 'Etapa převzata — můžete poslat fakturu.'
      else '↩️ Етап повернуто на доробку: «' || x.title || '». Після виправлення знову натисніть «✅ Етап готовий».' || pg_catalog.chr(10) || 'Etapa vrácena k dopracování.' end);
  end if;
  return pg_catalog.jsonb_build_object('status', case when p_accept then 'accepted' else 'rejected' end, 'title', x.title);
end $$;

-- a pending question (invoice number / extra work description)
create or replace function public.telegram_sc_state(p_chat_id bigint, p_kind text, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_kind is null then delete from public.telegram_sc_state where chat_id = p_chat_id; return; end if;
  insert into public.telegram_sc_state (chat_id, kind, payload, expires_at) values (p_chat_id, p_kind, p_payload, pg_catalog.now() + interval '30 minutes')
  on conflict (chat_id) do update set kind = excluded.kind, payload = excluded.payload, expires_at = excluded.expires_at;
end $$;
create or replace function public.telegram_sc_take(p_chat_id bigint) returns jsonb
language sql security definer set search_path = '' as $$
  delete from public.telegram_sc_state where chat_id = p_chat_id and expires_at > pg_catalog.now() returning pg_catalog.jsonb_build_object('kind', kind, 'payload', payload)
$$;

-- his invoice: the amount comes from the contract (advance / milestone / rest), he gives only its number
create or replace function public.telegram_sc_invoice(p_chat_id bigint, p_sub uuid, p_kind text, p_milestone uuid, p_number text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me jsonb := public.telegram_sc_of_chat(p_chat_id); s public.subcontracts%rowtype; v_amount bigint; v_what text; r public.subcontract_invoices%rowtype;
  v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date;
begin
  if me is null then return pg_catalog.jsonb_build_object('status', 'not_sub'); end if;
  select * into s from public.subcontracts where id = p_sub and member_id = (me->>'member')::uuid;
  if s.id is null or s.status not in ('agreed', 'in_progress', 'done') then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if p_number is null or pg_catalog.length(pg_catalog.btrim(p_number)) not between 1 and 40 then return pg_catalog.jsonb_build_object('status', 'bad_number'); end if;
  if p_kind = 'advance' then
    if s.advance_cents <= 0 or exists (select 1 from public.subcontract_invoices where subcontract_id = s.id and kind = 'advance' and status <> 'rejected') then return pg_catalog.jsonb_build_object('status', 'no_advance'); end if;
    v_amount := s.advance_cents; v_what := 'аванс';
  elsif p_kind = 'milestone' then
    select price_cents, title into v_amount, v_what from public.subcontract_milestones where id = p_milestone and subcontract_id = s.id and status = 'accepted';
    if v_amount is null then return pg_catalog.jsonb_build_object('status', 'not_accepted'); end if;
    if exists (select 1 from public.subcontract_invoices where milestone_id = p_milestone and status <> 'rejected') then return pg_catalog.jsonb_build_object('status', 'already'); end if;
  else return pg_catalog.jsonb_build_object('status', 'bad_kind'); end if;
  insert into public.subcontract_invoices (tenant_id, subcontract_id, milestone_id, kind, number, amount_cents, issued_on, due_on)
    values (s.tenant_id, s.id, case when p_kind = 'milestone' then p_milestone end, p_kind, pg_catalog.btrim(p_number), v_amount, v_today, v_today + 14) returning * into r;
  perform public.telegram_sc_notify_owners(s.tenant_id, '🧾 ' || (me->>'name') || ': фактура № ' || r.number || ' на ' || pg_catalog.to_char(v_amount / 100.0, 'FM999G999G990') || ' Kč — ' || v_what
    || pg_catalog.chr(10) || 'Сплатити до ' || pg_catalog.to_char(r.due_on, 'DD.MM.YYYY') || '. Перевірте й підтвердіть до оплати:',
    pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '✅ До оплати', 'callback_data', 'o:ia:' || r.id)))));
  return pg_catalog.jsonb_build_object('status', 'ok', 'amount', v_amount, 'due', r.due_on, 'number', r.number);
end $$;

create or replace function public.telegram_owner_inv_approve(p_chat_id bigint, p_invoice uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb := public.telegram_owner_of_chat(p_chat_id); i public.subcontract_invoices%rowtype; v_chat bigint;
begin
  if o is null then return pg_catalog.jsonb_build_object('status', 'not_owner'); end if;
  select * into i from public.subcontract_invoices where id = p_invoice and tenant_id = (o->>'tenant_id')::uuid for update;
  if i.id is null then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if i.status <> 'received' then return pg_catalog.jsonb_build_object('status', 'already', 'inv', i.status); end if;
  begin update public.subcontract_invoices set status = 'approved' where id = i.id;
  exception when others then return pg_catalog.jsonb_build_object('status', 'blocked', 'reason', sqlerrm); end;
  select c.telegram_chat_id into v_chat from public.subcontracts s join public.crew_members c on c.id = s.member_id where s.id = i.subcontract_id;
  if v_chat is not null then insert into public.telegram_outbox (chat_id, text) values (v_chat, '✅ Фактуру № ' || coalesce(i.number, '') || ' підтверджено до оплати, строк ' || pg_catalog.to_char(i.due_on, 'DD.MM.YYYY') || '.' || pg_catalog.chr(10) || 'Faktura schválena k úhradě.'); end if;
  return pg_catalog.jsonb_build_object('status', 'approved', 'number', i.number, 'amount', i.amount_cents);
end $$;

-- «Додаткова робота»: a draft addendum with his price; the owner sets the customer's price in the app
create or replace function public.telegram_sc_extra(p_chat_id bigint, p_sub uuid, p_title text, p_amount_cents bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me jsonb := public.telegram_sc_of_chat(p_chat_id); s public.subcontracts%rowtype; a public.estimate_addenda%rowtype; v_proj text;
begin
  if me is null then return pg_catalog.jsonb_build_object('status', 'not_sub'); end if;
  select * into s from public.subcontracts where id = p_sub and member_id = (me->>'member')::uuid and status in ('agreed', 'in_progress');
  if s.id is null then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if p_title is null or pg_catalog.length(pg_catalog.btrim(p_title)) not between 3 and 160 or p_amount_cents is null or p_amount_cents < 0 or p_amount_cents > 100000000 then
    return pg_catalog.jsonb_build_object('status', 'bad_input');
  end if;
  insert into public.estimate_addenda (tenant_id, project_id, number, title, reason, rows, sub_cents, subcontract_id, proposed_by_member)
    values (s.tenant_id, s.project_id, 0, pg_catalog.btrim(p_title), 'hidden_defect', '[]'::jsonb, p_amount_cents, s.id, (me->>'member')::uuid) returning * into a;
  select name into v_proj from public.projects where id = s.project_id;
  perform public.telegram_sc_notify_owners(s.tenant_id, '🔧 ' || (me->>'name') || ' пропонує додаткову роботу D' || a.number || ': «' || a.title || '»'
    || pg_catalog.chr(10) || 'Його ціна: ' || pg_catalog.to_char(p_amount_cents / 100.0, 'FM999G999G990') || ' Kč · «' || v_proj || '»'
    || pg_catalog.chr(10) || 'Відкрийте об’єкт → «Додатки до кошторису»: впишіть ціну для замовника й матеріал — побачите маржу — і надішліть замовнику.', null);
  return pg_catalog.jsonb_build_object('status', 'ok', 'code', 'D' || a.number);
end $$;

revoke all on function public.telegram_sc_of_chat(bigint), public.telegram_sc_notify_owners(uuid, text, jsonb), public.telegram_sc_submit(bigint, uuid),
  public.telegram_owner_ms_decide(bigint, uuid, boolean), public.telegram_sc_state(bigint, text, jsonb), public.telegram_sc_take(bigint),
  public.telegram_sc_invoice(bigint, uuid, text, uuid, text), public.telegram_owner_inv_approve(bigint, uuid), public.telegram_sc_extra(bigint, uuid, text, bigint)
  from public, anon, authenticated;
grant execute on function public.telegram_sc_of_chat(bigint), public.telegram_sc_submit(bigint, uuid), public.telegram_owner_ms_decide(bigint, uuid, boolean),
  public.telegram_sc_state(bigint, text, jsonb), public.telegram_sc_take(bigint), public.telegram_sc_invoice(bigint, uuid, text, uuid, text),
  public.telegram_owner_inv_approve(bigint, uuid), public.telegram_sc_extra(bigint, uuid, text, bigint) to service_role;
