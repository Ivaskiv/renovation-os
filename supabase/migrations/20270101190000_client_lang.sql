-- LANG-01 + MSG-01: the customer's language per object, and owner ↔ customer messages with a checked translation.
-- The owner always works in Ukrainian; the customer sees the portal, the estimate PDF and messages in client_lang.
-- Invoices and handover protocols stay Czech by law (templates, never machine translation).

alter table public.projects add column if not exists client_lang text not null default 'cz' check (client_lang in ('ua', 'cz'));
update public.projects set client_lang = 'ua' where regexp_replace(coalesce(customer_contact, ''), '[^0-9+]', '', 'g') like '+380%';

create or replace function public.set_project_client_lang(p_project uuid, p_lang text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_lang not in ('ua', 'cz') then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  update public.projects p set client_lang = p_lang, updated_at = pg_catalog.now()
    where p.id = p_project and exists (select 1 from public.tenant_members m where m.tenant_id = p.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER');
  return pg_catalog.jsonb_build_object('status', case when found then 'ok' else 'forbidden' end);
end $$;
revoke all on function public.set_project_client_lang(uuid, text) from public, anon;
grant execute on function public.set_project_client_lang(uuid, text) to authenticated;

create table if not exists public.project_messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  direction text not null check (direction in ('out', 'in')),
  body_src text not null check (length(body_src) between 1 and 2000),   -- what the author wrote
  body_out text,                                                        -- what the reader sees (translation or the same text)
  lang text not null check (lang in ('ua', 'cz')),                      -- the customer's language at the time
  checks jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'sent')),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists project_messages_project on public.project_messages (project_id, created_at);
alter table public.project_messages enable row level security;
create policy project_messages_owner_read on public.project_messages for select to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = project_messages.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'));
revoke insert, update, delete on public.project_messages from anon, authenticated;

create table if not exists public.telegram_client_drafts (
  chat_id bigint primary key,
  body text not null,
  expires_at timestamptz not null default now() + interval '30 minutes'
);
alter table public.telegram_client_drafts enable row level security;
revoke all on public.telegram_client_drafts from anon, authenticated;

-- Objects the owner can write to: estimate sent or approved, not archived, not demo.
create or replace function public.telegram_client_projects(p_chat_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p.id, 'name', p.name, 'customer', p.customer_name,
    'phone', p.customer_contact, 'lang', p.client_lang) order by p.updated_at desc), '[]'::jsonb)
  from public.projects p
  where p.tenant_id = (public.telegram_owner_of_chat(p_chat_id)->>'tenant_id')::uuid
    and p.estimate_status in ('sent', 'approved') and p.archived_at is null and not p.is_demo
$$;

create or replace function public.telegram_client_draft_put(p_chat_id bigint, p_body text) returns void
language sql security definer set search_path = '' as $$
  insert into public.telegram_client_drafts (chat_id, body, expires_at) values (p_chat_id, left(p_body, 2000), pg_catalog.now() + interval '30 minutes')
  on conflict (chat_id) do update set body = excluded.body, expires_at = excluded.expires_at
$$;
create or replace function public.telegram_client_draft_take(p_chat_id bigint) returns text
language sql security definer set search_path = '' as $$
  with d as (delete from public.telegram_client_drafts where chat_id = p_chat_id returning body, expires_at)
  select body from d where expires_at > pg_catalog.now()
$$;

create or replace function public.telegram_client_msg_save(p_chat_id bigint, p_project uuid, p_src text, p_out text, p_checks jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := (public.telegram_owner_of_chat(p_chat_id)->>'tenant_id')::uuid; p public.projects%rowtype; v_id uuid;
begin
  select * into p from public.projects where id = p_project and tenant_id = v_tenant;
  if p.id is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  insert into public.project_messages (tenant_id, project_id, direction, body_src, body_out, lang, checks)
    values (p.tenant_id, p.id, 'out', left(p_src, 2000), left(p_out, 4000), p.client_lang, coalesce(p_checks, '[]'::jsonb)) returning id into v_id;
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', v_id);
end $$;

create or replace function public.telegram_client_msg_send(p_chat_id bigint, p_msg uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := (public.telegram_owner_of_chat(p_chat_id)->>'tenant_id')::uuid; m public.project_messages%rowtype; p public.projects%rowtype;
begin
  select * into m from public.project_messages where id = p_msg and tenant_id = v_tenant and direction = 'out' for update;
  if m.id is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  if m.status = 'sent' then return pg_catalog.jsonb_build_object('status', 'already'); end if;
  update public.project_messages set status = 'sent', sent_at = pg_catalog.now() where id = m.id;
  select * into p from public.projects where id = m.project_id;
  insert into public.project_events (tenant_id, project_id, kind, payload, created_by)
    values (p.tenant_id, p.id, 'message.out', pg_catalog.jsonb_build_object('name', p.name, 'lang', m.lang), null);
  return pg_catalog.jsonb_build_object('status', 'ok', 'project', p.name, 'phone', p.customer_contact, 'text', m.body_out, 'lang', m.lang);
end $$;

-- An incoming message (from the customer) for the owner's «🌐 Перекласти» button.
create or replace function public.telegram_client_msg_get(p_chat_id bigint, p_msg uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('status', 'ok', 'text', m.body_src, 'project', p.name, 'customer', p.customer_name)
  from public.project_messages m join public.projects p on p.id = m.project_id
  where m.id = p_msg and m.tenant_id = (public.telegram_owner_of_chat(p_chat_id)->>'tenant_id')::uuid
$$;

revoke all on function public.telegram_client_projects(bigint), public.telegram_client_draft_put(bigint, text), public.telegram_client_draft_take(bigint),
  public.telegram_client_msg_save(bigint, uuid, text, text, jsonb), public.telegram_client_msg_send(bigint, uuid), public.telegram_client_msg_get(bigint, uuid) from public, anon, authenticated;
grant execute on function public.telegram_client_projects(bigint), public.telegram_client_draft_put(bigint, text), public.telegram_client_draft_take(bigint),
  public.telegram_client_msg_save(bigint, uuid, text, text, jsonb), public.telegram_client_msg_send(bigint, uuid), public.telegram_client_msg_get(bigint, uuid) to service_role;

-- The customer writes from the portal; every owner chat of the company gets it with a translate button.
create or replace function public.portal_message(p_session text, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; p public.projects%rowtype; v_body text := left(btrim(coalesce(p_body, '')), 2000); v_id uuid; v_recent int;
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if l.preview then return pg_catalog.jsonb_build_object('status', 'preview'); end if;
  if l.kind <> 'customer' or v_body = '' then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  select * into p from public.projects where id = l.project_id;
  select pg_catalog.count(*) into v_recent from public.project_messages where project_id = p.id and direction = 'in' and created_at > pg_catalog.now() - interval '1 hour';
  if v_recent >= 20 then return pg_catalog.jsonb_build_object('status', 'too_many'); end if;
  insert into public.project_messages (tenant_id, project_id, direction, body_src, lang, status, sent_at)
    values (p.tenant_id, p.id, 'in', v_body, p.client_lang, 'sent', pg_catalog.now()) returning id into v_id;
  perform public.telegram_sc_notify_owners(p.tenant_id,
    '💬 ' || coalesce(nullif(p.customer_name, ''), 'Замовник') || ' · «' || p.name || '»:' || E'\n' || v_body,
    case when p.client_lang = 'ua' then null else pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('text', '🌐 Перекласти', 'callback_data', 'k:t:' || v_id::text)))) end);
  return pg_catalog.jsonb_build_object('status', 'ok');
end $$;
revoke all on function public.portal_message(text, text) from public, anon, authenticated;
grant execute on function public.portal_message(text, text) to service_role;

-- portal_view: + client_lang and the conversation (sent messages only, in the customer's words and language).
create or replace function public.portal_view(p_session text)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare l public.portal_links%rowtype; v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date;
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if l.kind = 'customer' then
    return (select pg_catalog.jsonb_build_object('status', 'ok', 'kind', 'customer', 'company', t.name, 'client_lang', p.client_lang,
      'project', pg_catalog.jsonb_build_object('name', p.name, 'address', p.project_address, 'estimate_status', p.estimate_status,
        'estimate_version', p.estimate_version, 'sent_at', p.estimate_sent_at, 'approved_at', p.estimate_approved_at,
        'work_status', p.work_status, 'started_at', p.work_started_at, 'finished_at', p.work_finished_at,
        'price_cents', case when p.estimate_status in ('sent', 'approved') then public.project_contract_cents(p.id) end),
      'tax_mode', w.document->>'taxMode',
      'works', case when p.estimate_status in ('sent', 'approved') then coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'description', r->'description', 'quantity', r->'quantity', 'unit', r->'unit', 'rate', r->'rate', 'category', r->'category') order by n)
        from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(w.document #> '{rows,work}') = 'array' then w.document #> '{rows,work}' else '[]'::jsonb end) with ordinality as x(r, n)), '[]'::jsonb) else '[]'::jsonb end,
      'pay_to', (select pg_catalog.jsonb_build_object('legal_name', c.legal_name, 'ico', c.ico, 'bank_account', c.bank_account, 'iban', c.iban)
        from public.tenant_company_profiles c where c.tenant_id = p.tenant_id),
      'invoices', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('number', i.number, 'title', i.title, 'amount_cents', i.amount_cents,
        'issued_on', i.issued_on, 'due_on', i.due_on, 'paid_on', i.paid_on, 'status', i.status, 'variable_symbol', i.variable_symbol, 'period_month', i.period_month) order by i.issued_on, i.seq)
        from public.project_invoices i where i.project_id = p.id and i.status <> 'cancelled'), '[]'::jsonb),
      'handovers', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', h.id, 'number', h.number, 'kind', h.kind, 'status', h.status,
        'handed_on', h.handed_on, 'works', h.works, 'note', h.note, 'signed_on', h.signed_on, 'signed_by', h.signed_by, 'signed_via', h.signed_via,
        'defects', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('text', d->'text', 'due_on', d->'due_on', 'fixed_on', d->'fixed_on')) from pg_catalog.jsonb_array_elements(h.defects) d), '[]'::jsonb)) order by h.number)
        from public.project_handovers h where h.project_id = p.id and (h.status = 'signed' or h.sent_at is not null)), '[]'::jsonb),
      'messages', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('dir', m.direction, 'text', case when m.direction = 'out' then coalesce(m.body_out, m.body_src) else m.body_src end,
        'at', m.sent_at) order by m.sent_at) from (select * from public.project_messages where project_id = p.id and status = 'sent' order by sent_at desc limit 30) m), '[]'::jsonb))
      from public.projects p join public.tenants t on t.id = p.tenant_id
      left join public.project_working_estimates w on w.project_id = p.id and w.tenant_id = p.tenant_id
      where p.id = l.project_id);
  end if;
  return (select pg_catalog.jsonb_build_object('status', 'ok', 'kind', 'worker', 'company', t.name, 'name', split_part(c.name, ' ', 1),
    'days', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date', a.work_date, 'project', p.name, 'address', p.project_address, 'note', a.note) order by a.work_date)
      from public.crew_assignments a join public.projects p on p.id = a.project_id
      where a.member_id = c.id and a.work_date between v_today and v_today + 13), '[]'::jsonb),
    'milestones', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', x.title, 'project', p.name, 'address', p.project_address,
        'due', x.due_date, 'price_cents', x.price_cents, 'status', x.status) order by x.due_date nulls last, x.position)
      from public.subcontract_milestones x join public.subcontracts s on s.id = x.subcontract_id join public.projects p on p.id = s.project_id
      where s.member_id = c.id and s.status in ('agreed', 'in_progress')), '[]'::jsonb))
    from public.crew_members c join public.tenants t on t.id = c.tenant_id where c.id = l.member_id and c.active);
end $function$;
