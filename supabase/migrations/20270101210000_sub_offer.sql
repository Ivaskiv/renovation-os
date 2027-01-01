-- SUB-OFFER-01: the owner offers a job to a subcontractor in the bot, the subcontractor looks at the scope with HIS prices
-- (never the customer's), comes to see the object, proposes changes; both sides confirm every change and finally the
-- same version of the scope. Only then the subcontract is agreed; work starts only after the customer approved the estimate.
-- Flow inside status 'sent': offer_state offered → interested → visit → negotiating (or declined).

alter table public.subcontracts
  add column if not exists offer_state text check (offer_state in ('offered', 'interested', 'visit', 'negotiating', 'declined')),
  add column if not exists offer_sent_at timestamptz,
  add column if not exists visit_on date,
  add column if not exists visit_confirmed boolean not null default false,
  add column if not exists scope_version integer not null default 1,
  add column if not exists sub_ok_version integer,
  add column if not exists owner_ok_version integer;

create table if not exists public.subcontract_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  subcontract_id uuid not null references public.subcontracts(id) on delete cascade,
  position integer not null default 0,
  description text not null check (length(description) between 1 and 200),
  quantity numeric(12, 2) not null default 1 check (quantity >= 0 and quantity <= 1000000),
  unit text not null default 'шт' check (length(unit) <= 20),
  rate_cents bigint not null default 0 check (rate_cents >= 0 and rate_cents <= 10000000000),
  source_row text,                                   -- stableId of the customer estimate row it came from
  removed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists subcontract_lines_sc on public.subcontract_lines (subcontract_id, position);

create table if not exists public.subcontract_changes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  subcontract_id uuid not null references public.subcontracts(id) on delete cascade,
  line_id uuid references public.subcontract_lines(id) on delete set null,
  kind text not null check (kind in ('add', 'change', 'remove')),
  proposed_by text not null check (proposed_by in ('owner', 'sub')),
  description text check (description is null or length(description) between 1 and 200),
  quantity numeric(12, 2) check (quantity is null or (quantity >= 0 and quantity <= 1000000)),
  unit text check (unit is null or length(unit) <= 20),
  rate_cents bigint check (rate_cents is null or (rate_cents >= 0 and rate_cents <= 10000000000)),
  note text check (note is null or length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  to_customer boolean not null default false,        -- the owner carried it into the customer's estimate
  created_at timestamptz not null default now(), decided_at timestamptz
);
create index if not exists subcontract_changes_sc on public.subcontract_changes (subcontract_id, created_at);

drop trigger if exists subcontract_lines_tenant on public.subcontract_lines;
create trigger subcontract_lines_tenant before insert or update of tenant_id, subcontract_id on public.subcontract_lines for each row execute function public.subcontract_same_tenant();
drop trigger if exists subcontract_changes_tenant on public.subcontract_changes;
create trigger subcontract_changes_tenant before insert or update of tenant_id, subcontract_id on public.subcontract_changes for each row execute function public.subcontract_same_tenant();

alter table public.subcontract_lines enable row level security;
alter table public.subcontract_changes enable row level security;
drop policy if exists subcontract_lines_owner on public.subcontract_lines;
create policy subcontract_lines_owner on public.subcontract_lines for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = subcontract_lines.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = subcontract_lines.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER')
    and exists (select 1 from public.subcontracts s where s.id = subcontract_lines.subcontract_id and s.status = 'draft'));
drop policy if exists subcontract_changes_owner_read on public.subcontract_changes;
create policy subcontract_changes_owner_read on public.subcontract_changes for select to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = subcontract_changes.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'));

-- work may start only after the customer approved the estimate
create or replace function public.subcontract_start_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'in_progress' and old.status = 'agreed' and not exists (select 1 from projects p where p.id = new.project_id and p.estimate_status = 'approved') then
    raise exception 'subcontract_customer_not_approved' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists subcontracts_start on public.subcontracts;
create trigger subcontracts_start before update on public.subcontracts for each row execute function public.subcontract_start_guard();

-- price = sum of the lines; milestones keep their shares (the last one takes the rounding rest)
create or replace function public.sc_recompute(p_sub uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_total bigint; v_old bigint; v_n int; v_i int := 0; v_left bigint; v_part bigint; x record;
begin
  if not exists (select 1 from public.subcontract_lines where subcontract_id = p_sub) then return; end if;
  select coalesce(sum(round(quantity * rate_cents)), 0)::bigint into v_total from public.subcontract_lines where subcontract_id = p_sub and not removed;
  select coalesce(sum(price_cents), 0), count(*) into v_old, v_n from public.subcontract_milestones where subcontract_id = p_sub;
  v_left := v_total;
  for x in select id, price_cents from public.subcontract_milestones where subcontract_id = p_sub order by position loop
    v_i := v_i + 1;
    v_part := case when v_i = v_n then v_left when v_old > 0 then round(v_total::numeric * x.price_cents / v_old)::bigint else v_total / v_n end;
    v_part := least(greatest(v_part, 0), v_left);
    update public.subcontract_milestones set price_cents = v_part where id = x.id;
    v_left := v_left - v_part;
  end loop;
  update public.subcontracts set price_cents = v_total, advance_cents = least(advance_cents, v_total) where id = p_sub;
end $$;

-- who is writing: the subcontractor of this subcontract (by his linked chat) / the owner of its company (chat or login)
create or replace function public.sc_of_sub_chat(p_chat_id bigint, p_sub uuid) returns public.subcontracts
language sql stable security definer set search_path = '' as $$
  select s.* from public.subcontracts s join public.crew_members m on m.id = s.member_id
  where s.id = p_sub and m.telegram_chat_id = p_chat_id and m.active
$$;
create or replace function public.sc_owner_tenant(p_chat_id bigint) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when p_chat_id is null then (select m.tenant_id from public.tenant_members m where m.user_id = auth.uid() and m.role = 'OWNER' limit 1)
    else (public.telegram_owner_of_chat(p_chat_id)->>'tenant_id')::uuid end
$$;
create or replace function public.sc_tell_sub(p_sub uuid, p_text text, p_markup jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.telegram_outbox (chat_id, text, markup)
  select m.telegram_chat_id, p_text, p_markup from public.subcontracts s join public.crew_members m on m.id = s.member_id where s.id = p_sub and m.telegram_chat_id is not null
$$;
create or replace function public.sc_kc(p bigint) returns text language sql immutable set search_path = '' as $$
  select replace(pg_catalog.to_char(round(p / 100.0), 'FM999G999G990'), ',', ' ') || ' Kč'
$$;
create or replace function public.sc_line_text(p_desc text, p_qty numeric, p_unit text, p_rate bigint) returns text language sql immutable set search_path = '' as $$
  select p_desc || ' · ' || rtrim(rtrim(p_qty::text, '0'), '.') || ' ' || p_unit || ' × ' || public.sc_kc(p_rate) || ' = ' || public.sc_kc(round(p_qty * p_rate)::bigint)
$$;

-- 1. the owner sends the offer (the lines were written while the subcontract was a draft)
create or replace function public.sc_offer_send(p_sub uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.subcontracts%rowtype; p public.projects%rowtype; v_company text; v_chat bigint; v_n int;
begin
  select * into s from public.subcontracts where id = p_sub and tenant_id = public.sc_owner_tenant(null) for update;
  if s.id is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  if s.status not in ('draft', 'sent') then return pg_catalog.jsonb_build_object('status', 'not_draft'); end if;
  select telegram_chat_id into v_chat from public.crew_members where id = s.member_id;
  if v_chat is null then return pg_catalog.jsonb_build_object('status', 'not_linked'); end if;
  select count(*) into v_n from public.subcontract_lines where subcontract_id = s.id and not removed;
  if v_n = 0 then return pg_catalog.jsonb_build_object('status', 'no_lines'); end if;
  perform public.sc_recompute(s.id);
  update public.subcontracts set status = 'sent', offer_state = 'offered', offer_sent_at = pg_catalog.now(), sub_ok_version = null, owner_ok_version = null where id = s.id;
  select * into p from public.projects where id = s.project_id;
  select name into v_company from public.tenants where id = s.tenant_id;
  select * into s from public.subcontracts where id = p_sub;
  perform public.sc_tell_sub(s.id, '👷 Пропозиція роботи від ' || v_company || E'\n«' || p.name || '»' || coalesce(E'\n📍 ' || nullif(p.project_address, ''), '') ||
    E'\n🔧 ' || s.title || ' · ' || v_n || ' робіт' || coalesce(E'\n📅 старт ~' || pg_catalog.to_char(p.requested_start_date, 'DD.MM.'), '') ||
    E'\n💰 Орієнтовно для вас: ' || public.sc_kc(s.price_cents) || E'\n\nЦіни й обсяг можна уточнити після огляду об’єкта.',
    pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '📋 Що робити?', 'callback_data', 'j:w:' || s.id)),
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '👍 Цікаво, хочу подивитись', 'callback_data', 'j:y:' || s.id),
        pg_catalog.jsonb_build_object('text', '✖ Ні, дякую', 'callback_data', 'j:n:' || s.id)))));
  return pg_catalog.jsonb_build_object('status', 'ok');
end $$;

-- 2. what the subcontractor sees: the object and HIS lines and prices (the customer's prices never leave the owner)
create or replace function public.telegram_offer_view(p_chat_id bigint, p_sub uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when s.id is null then pg_catalog.jsonb_build_object('status', 'forbidden') else pg_catalog.jsonb_build_object('status', 'ok',
    'id', s.id, 'title', s.title, 'project', p.name, 'address', p.project_address, 'start', p.requested_start_date, 'state', s.offer_state, 'sc_status', s.status,
    'price', s.price_cents, 'version', s.scope_version, 'sub_ok', s.sub_ok_version = s.scope_version, 'owner_ok', s.owner_ok_version = s.scope_version,
    'visit_on', s.visit_on, 'visit_confirmed', s.visit_confirmed,
    'pending', (select count(*) from public.subcontract_changes c where c.subcontract_id = s.id and c.status = 'pending'),
    'lines', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('n', l.position, 'description', l.description, 'quantity', l.quantity, 'unit', l.unit, 'rate', l.rate_cents) order by l.position)
      from public.subcontract_lines l where l.subcontract_id = s.id and not l.removed), '[]'::jsonb),
    'milestones', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', m.title, 'due', m.due_date, 'price', m.price_cents) order by m.position)
      from public.subcontract_milestones m where m.subcontract_id = s.id), '[]'::jsonb)) end
  from (select * from public.sc_of_sub_chat(p_chat_id, p_sub)) s left join public.projects p on p.id = s.project_id
$$;

-- 3. «Цікаво» / «Ні, дякую»
create or replace function public.telegram_offer_answer(p_chat_id bigint, p_sub uuid, p_yes boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.subcontracts%rowtype; v_who text; v_proj text;
begin
  s := public.sc_of_sub_chat(p_chat_id, p_sub);
  if s.id is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  if s.status <> 'sent' then return pg_catalog.jsonb_build_object('status', 'closed'); end if;
  update public.subcontracts set offer_state = case when p_yes then case when offer_state = 'offered' then 'interested' else offer_state end else 'declined' end where id = s.id;
  select name into v_who from public.crew_members where id = s.member_id;
  select name into v_proj from public.projects where id = s.project_id;
  perform public.telegram_sc_notify_owners(s.tenant_id, case when p_yes then '👍 ' || v_who || ' зацікавився: «' || v_proj || '». Чекаю, коли обере день огляду.'
    else '✖ ' || v_who || ' відмовився від «' || v_proj || '». Запропонуйте роботу іншому підряднику в застосунку.' end, null);
  return pg_catalog.jsonb_build_object('status', 'ok');
end $$;

-- 4. the day to come and see the object; the owner confirms, then the subcontractor gets the address
create or replace function public.telegram_offer_visit(p_chat_id bigint, p_sub uuid, p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.subcontracts%rowtype; v_who text; v_proj text;
begin
  s := public.sc_of_sub_chat(p_chat_id, p_sub);
  if s.id is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  if s.status <> 'sent' or p_day < (pg_catalog.now() at time zone 'Europe/Prague')::date or p_day > (pg_catalog.now() at time zone 'Europe/Prague')::date + 30 then
    return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  update public.subcontracts set offer_state = 'visit', visit_on = p_day, visit_confirmed = false where id = s.id;
  select name into v_who from public.crew_members where id = s.member_id;
  select name into v_proj from public.projects where id = s.project_id;
  perform public.telegram_sc_notify_owners(s.tenant_id, '📅 ' || v_who || ' хоче подивитися «' || v_proj || '» ' || pg_catalog.to_char(p_day, 'DD.MM.') || '. Підтвердити?',
    pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '✅ Так, чекаємо', 'callback_data', 'o:vc:' || s.id)))));
  return pg_catalog.jsonb_build_object('status', 'ok');
end $$;

create or replace function public.sc_visit_confirm(p_chat_id bigint, p_sub uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.subcontracts%rowtype; p public.projects%rowtype;
begin
  select * into s from public.subcontracts where id = p_sub and tenant_id = public.sc_owner_tenant(p_chat_id) for update;
  if s.id is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  if s.visit_on is null then return pg_catalog.jsonb_build_object('status', 'no_visit'); end if;
  if s.visit_confirmed then return pg_catalog.jsonb_build_object('status', 'already'); end if;
  update public.subcontracts set visit_confirmed = true where id = s.id;
  select * into p from public.projects where id = s.project_id;
  perform public.sc_tell_sub(s.id, '✅ Огляд «' || p.name || '» ' || pg_catalog.to_char(s.visit_on, 'DD.MM.') || ' підтверджено.' || coalesce(E'\n📍 ' || nullif(p.project_address, ''), '') ||
    E'\nПісля огляду натисніть «✏️ Правка» й напишіть, що додати, прибрати чи змінити.',
    pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('text', '✏️ Правка', 'callback_data', 'j:e:' || s.id), pg_catalog.jsonb_build_object('text', '📋 Мій кошторис', 'callback_data', 'j:w:' || s.id)))));
  return pg_catalog.jsonb_build_object('status', 'ok', 'day', s.visit_on);
end $$;

-- 5. a change proposal: from the subcontractor (bot) or from the owner (app); the other side decides
create or replace function public.sc_change_propose(p_by text, p_sub uuid, p_kind text, p_line uuid, p_desc text, p_qty numeric, p_unit text, p_rate bigint, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.subcontracts%rowtype; l public.subcontract_lines%rowtype; v_id uuid; v_who text; v_proj text; v_txt text;
begin
  select * into s from public.subcontracts where id = p_sub;
  if s.status <> 'sent' then return pg_catalog.jsonb_build_object('status', 'closed'); end if;
  if p_kind not in ('add', 'change', 'remove') then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  if p_kind <> 'add' then
    select * into l from public.subcontract_lines where id = p_line and subcontract_id = s.id and not removed;
    if l.id is null then return pg_catalog.jsonb_build_object('status', 'no_line'); end if;
  elsif coalesce(btrim(p_desc), '') = '' or p_qty is null or p_rate is null then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  insert into public.subcontract_changes (tenant_id, subcontract_id, line_id, kind, proposed_by, description, quantity, unit, rate_cents, note)
    values (s.tenant_id, s.id, l.id, p_kind, p_by, nullif(left(btrim(coalesce(p_desc, '')), 200), ''), p_qty, nullif(left(coalesce(p_unit, ''), 20), ''), p_rate, nullif(left(coalesce(p_note, ''), 500), ''))
    returning id into v_id;
  update public.subcontracts set offer_state = 'negotiating' where id = s.id;
  v_txt := case p_kind when 'add' then '➕ ' || public.sc_line_text(left(btrim(p_desc), 200), p_qty, coalesce(nullif(p_unit, ''), 'шт'), p_rate)
    when 'remove' then '➖ прибрати: ' || l.description
    else '✏️ ' || public.sc_line_text(l.description, l.quantity, l.unit, l.rate_cents) || E'\n→ ' || public.sc_line_text(l.description, coalesce(p_qty, l.quantity), coalesce(nullif(p_unit, ''), l.unit), coalesce(p_rate, l.rate_cents)) end
    || coalesce(E'\n💬 ' || nullif(p_note, ''), '');
  select name into v_who from public.crew_members where id = s.member_id;
  select name into v_proj from public.projects where id = s.project_id;
  if p_by = 'sub' then
    perform public.telegram_sc_notify_owners(s.tenant_id, '🛠 ' || v_who || ' пропонує правку кошторису підряду «' || v_proj || E'»:\n' || v_txt,
      pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('text', '✅ Прийняти', 'callback_data', 'o:ca:' || v_id), pg_catalog.jsonb_build_object('text', '↩️ Ні', 'callback_data', 'o:cr:' || v_id)))));
  else
    perform public.sc_tell_sub(s.id, '🛠 Власник пропонує правку «' || v_proj || E'»:\n' || v_txt,
      pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('text', '✅ Згоден', 'callback_data', 'j:ca:' || v_id), pg_catalog.jsonb_build_object('text', '↩️ Ні', 'callback_data', 'j:cr:' || v_id)))));
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', v_id);
end $$;

create or replace function public.sc_change_decide(p_by text, p_change uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.subcontract_changes%rowtype; s public.subcontracts%rowtype; v_pos int; v_proj text;
begin
  select * into c from public.subcontract_changes where id = p_change for update;
  if c.id is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  if c.proposed_by = p_by then return pg_catalog.jsonb_build_object('status', 'own'); end if;   -- nobody accepts his own proposal
  if c.status <> 'pending' then return pg_catalog.jsonb_build_object('status', 'already'); end if;
  select * into s from public.subcontracts where id = c.subcontract_id for update;
  if s.status <> 'sent' then return pg_catalog.jsonb_build_object('status', 'closed'); end if;
  update public.subcontract_changes set status = case when p_accept then 'accepted' else 'rejected' end, decided_at = pg_catalog.now() where id = c.id;
  if p_accept then
    if c.kind = 'add' then
      select coalesce(max(position), 0) + 1 into v_pos from public.subcontract_lines where subcontract_id = s.id;
      insert into public.subcontract_lines (tenant_id, subcontract_id, position, description, quantity, unit, rate_cents)
        values (s.tenant_id, s.id, v_pos, c.description, c.quantity, coalesce(c.unit, 'шт'), c.rate_cents);
    elsif c.kind = 'remove' then update public.subcontract_lines set removed = true where id = c.line_id;
    else update public.subcontract_lines set quantity = coalesce(c.quantity, quantity), unit = coalesce(c.unit, unit), rate_cents = coalesce(c.rate_cents, rate_cents),
      description = coalesce(c.description, description) where id = c.line_id;
    end if;
    update public.subcontracts set scope_version = scope_version + 1 where id = s.id;
    perform public.sc_recompute(s.id);
  end if;
  select name into v_proj from public.projects where id = s.project_id;
  select * into s from public.subcontracts where id = s.id;
  if c.proposed_by = 'sub' then
    perform public.sc_tell_sub(s.id, (case when p_accept then '✅ Власник прийняв вашу правку «' else '↩️ Власник не прийняв правку «' end) || v_proj || '». Разом для вас: ' || public.sc_kc(s.price_cents) || ' (версія ' || s.scope_version || ').', null);
  else
    perform public.telegram_sc_notify_owners(s.tenant_id, (case when p_accept then '✅ Підрядник погодив вашу правку «' else '↩️ Підрядник не погодив правку «' end) || v_proj || '». Ціна підряду: ' || public.sc_kc(s.price_cents) || '.', null);
  end if;
  return pg_catalog.jsonb_build_object('status', case when p_accept then 'accepted' else 'rejected' end, 'price', s.price_cents, 'version', s.scope_version);
end $$;

-- 6. «Погоджую кошторис» — both sides on the same version (and nothing pending) → agreed
create or replace function public.sc_scope_ok(p_by text, p_sub uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.subcontracts%rowtype; v_proj text; v_who text;
begin
  select * into s from public.subcontracts where id = p_sub for update;
  if s.status <> 'sent' then return pg_catalog.jsonb_build_object('status', 'closed'); end if;
  if exists (select 1 from public.subcontract_changes where subcontract_id = s.id and status = 'pending') then return pg_catalog.jsonb_build_object('status', 'pending'); end if;
  if p_by = 'sub' then update public.subcontracts set sub_ok_version = scope_version where id = s.id;
  else update public.subcontracts set owner_ok_version = scope_version where id = s.id; end if;
  select * into s from public.subcontracts where id = p_sub;
  select name into v_proj from public.projects where id = s.project_id;
  select name into v_who from public.crew_members where id = s.member_id;
  if s.sub_ok_version = s.scope_version and s.owner_ok_version = s.scope_version then
    update public.subcontracts set status = 'agreed' where id = s.id;
    perform public.sc_tell_sub(s.id, '🤝 Кошторис підряду «' || v_proj || '» погоджено обома: ' || public.sc_kc(s.price_cents) || '. Договір підготує власник. Роботи — після погодження кошторису замовником; я напишу.', null);
    perform public.telegram_sc_notify_owners(s.tenant_id, '🤝 ' || v_who || ' і ви погодили кошторис підряду «' || v_proj || '»: ' || public.sc_kc(s.price_cents) || '. Надрукуйте договір у застосунку.', null);
    return pg_catalog.jsonb_build_object('status', 'agreed');
  end if;
  if p_by = 'sub' then
    perform public.telegram_sc_notify_owners(s.tenant_id, '👍 ' || v_who || ' погоджує кошторис підряду «' || v_proj || '» (версія ' || s.scope_version || ', ' || public.sc_kc(s.price_cents) || '). Ваше слово?',
      pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '🤝 Погоджую', 'callback_data', 'o:sa:' || s.id)))));
  else
    perform public.sc_tell_sub(s.id, '👍 Власник погоджує кошторис підряду «' || v_proj || '» (версія ' || s.scope_version || ', ' || public.sc_kc(s.price_cents) || '). Ваше слово?',
      pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '🤝 Погоджую', 'callback_data', 'j:a:' || s.id)))));
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok');
end $$;

-- thin wrappers: the bot proves the chat, the app proves the login
create or replace function public.telegram_offer_change(p_chat_id bigint, p_sub uuid, p_kind text, p_line_no int, p_desc text, p_qty numeric, p_unit text, p_rate bigint, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.subcontracts%rowtype; v_line uuid;
begin
  s := public.sc_of_sub_chat(p_chat_id, p_sub);
  if s.id is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  if p_line_no is not null then select id into v_line from public.subcontract_lines where subcontract_id = s.id and position = p_line_no and not removed; end if;
  return public.sc_change_propose('sub', s.id, p_kind, v_line, p_desc, p_qty, p_unit, p_rate, p_note);
end $$;
create or replace function public.telegram_offer_decide(p_chat_id bigint, p_change uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.subcontract_changes%rowtype;
begin
  select * into c from public.subcontract_changes where id = p_change;
  if c.id is null or (public.sc_of_sub_chat(p_chat_id, c.subcontract_id)).id is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  return public.sc_change_decide('sub', p_change, p_accept);
end $$;
create or replace function public.telegram_offer_ok(p_chat_id bigint, p_sub uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if (public.sc_of_sub_chat(p_chat_id, p_sub)).id is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  return public.sc_scope_ok('sub', p_sub);
end $$;
-- owner: from the bot (chat proves it, service role only) or from the app (login proves it); never a chat id from the app
create or replace function public.sc_owner_change(p_tenant uuid, p_change uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_tenant is null or not exists (select 1 from public.subcontract_changes where id = p_change and tenant_id = p_tenant) then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  return public.sc_change_decide('owner', p_change, p_accept);
end $$;
create or replace function public.sc_owner_ok(p_tenant uuid, p_sub uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_tenant is null or not exists (select 1 from public.subcontracts where id = p_sub and tenant_id = p_tenant) then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  return public.sc_scope_ok('owner', p_sub);
end $$;
create or replace function public.telegram_owner_sc_change(p_chat_id bigint, p_change uuid, p_accept boolean) returns jsonb
language sql security definer set search_path = '' as $$ select public.sc_owner_change(public.sc_owner_tenant(p_chat_id), p_change, p_accept) $$;
create or replace function public.telegram_owner_sc_ok(p_chat_id bigint, p_sub uuid) returns jsonb
language sql security definer set search_path = '' as $$ select public.sc_owner_ok(public.sc_owner_tenant(p_chat_id), p_sub) $$;
create or replace function public.telegram_owner_visit(p_chat_id bigint, p_sub uuid) returns jsonb
language sql security definer set search_path = '' as $$ select public.sc_visit_confirm(p_chat_id, p_sub) $$;
create or replace function public.owner_sc_change(p_change uuid, p_accept boolean) returns jsonb
language sql security definer set search_path = '' as $$ select public.sc_owner_change(public.sc_owner_tenant(null), p_change, p_accept) $$;
create or replace function public.owner_sc_ok(p_sub uuid) returns jsonb
language sql security definer set search_path = '' as $$ select public.sc_owner_ok(public.sc_owner_tenant(null), p_sub) $$;
create or replace function public.owner_sc_visit(p_sub uuid) returns jsonb
language sql security definer set search_path = '' as $$ select public.sc_visit_confirm(null, p_sub) $$;
create or replace function public.owner_sc_propose(p_sub uuid, p_kind text, p_line uuid, p_desc text, p_qty numeric, p_unit text, p_rate bigint, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.subcontracts where id = p_sub and tenant_id = public.sc_owner_tenant(null)) then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  return public.sc_change_propose('owner', p_sub, p_kind, p_line, p_desc, p_qty, p_unit, p_rate, p_note);
end $$;
create or replace function public.owner_sc_to_customer(p_change uuid) returns jsonb
language sql security definer set search_path = '' as $$
  with u as (update public.subcontract_changes set to_customer = true where id = p_change and tenant_id = public.sc_owner_tenant(null) and status = 'accepted' returning id)
  select pg_catalog.jsonb_build_object('status', case when exists (select 1 from u) then 'ok' else 'forbidden' end)
$$;

-- the bot keeps «which subcontract the next text edits» in telegram_sc_state (kind 'scope')
alter table public.telegram_sc_state drop constraint if exists telegram_sc_state_kind_check;
alter table public.telegram_sc_state add constraint telegram_sc_state_kind_check check (kind in ('invoice', 'extra', 'scope'));
create or replace function public.telegram_offer_state(p_chat_id bigint, p_sub uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.telegram_sc_state (chat_id, kind, payload, expires_at) values (p_chat_id, 'scope', pg_catalog.jsonb_build_object('sub', p_sub), pg_catalog.now() + interval '30 minutes')
  on conflict (chat_id) do update set kind = 'scope', payload = excluded.payload, expires_at = excluded.expires_at
$$;
create or replace function public.telegram_offer_take(p_chat_id bigint) returns uuid
language sql security definer set search_path = '' as $$
  with d as (delete from public.telegram_sc_state where chat_id = p_chat_id and kind = 'scope' returning payload, expires_at)
  select (payload->>'sub')::uuid from d where expires_at > pg_catalog.now()
$$;

revoke all on function public.sc_recompute(uuid), public.sc_of_sub_chat(bigint, uuid), public.sc_owner_tenant(bigint), public.sc_tell_sub(uuid, text, jsonb),
  public.sc_change_propose(text, uuid, text, uuid, text, numeric, text, bigint, text), public.sc_change_decide(text, uuid, boolean), public.sc_scope_ok(text, uuid),
  public.sc_visit_confirm(bigint, uuid), public.sc_owner_change(uuid, uuid, boolean), public.sc_owner_ok(uuid, uuid),
  public.telegram_offer_view(bigint, uuid), public.telegram_offer_answer(bigint, uuid, boolean), public.telegram_offer_visit(bigint, uuid, date),
  public.telegram_offer_change(bigint, uuid, text, int, text, numeric, text, bigint, text), public.telegram_offer_decide(bigint, uuid, boolean), public.telegram_offer_ok(bigint, uuid),
  public.telegram_owner_sc_change(bigint, uuid, boolean), public.telegram_owner_sc_ok(bigint, uuid), public.telegram_owner_visit(bigint, uuid),
  public.telegram_offer_state(bigint, uuid), public.telegram_offer_take(bigint),
  public.sc_offer_send(uuid), public.owner_sc_change(uuid, boolean), public.owner_sc_ok(uuid), public.owner_sc_visit(uuid),
  public.owner_sc_propose(uuid, text, uuid, text, numeric, text, bigint, text), public.owner_sc_to_customer(uuid) from public, anon, authenticated;
grant execute on function public.telegram_offer_view(bigint, uuid), public.telegram_offer_answer(bigint, uuid, boolean), public.telegram_offer_visit(bigint, uuid, date),
  public.telegram_offer_change(bigint, uuid, text, int, text, numeric, text, bigint, text), public.telegram_offer_decide(bigint, uuid, boolean), public.telegram_offer_ok(bigint, uuid),
  public.telegram_owner_sc_change(bigint, uuid, boolean), public.telegram_owner_sc_ok(bigint, uuid), public.telegram_owner_visit(bigint, uuid),
  public.telegram_offer_state(bigint, uuid), public.telegram_offer_take(bigint) to service_role;
grant execute on function public.sc_offer_send(uuid), public.owner_sc_change(uuid, boolean), public.owner_sc_ok(uuid), public.owner_sc_visit(uuid),
  public.owner_sc_propose(uuid, text, uuid, text, numeric, text, bigint, text), public.owner_sc_to_customer(uuid) to authenticated;
