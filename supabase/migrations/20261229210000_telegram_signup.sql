-- TG-SIGNUP: a new owner starts right in Telegram, inside the existing lifecycle:
--   Telegram user → auth user (no password) → company_activation_requests PENDING → platform admin approves
--   (one tap in Telegram or the developer panel) → tenant + OWNER (provision_tenant_owner) → Telegram linked
--   automatically → Рулетка writes «фірму активовано». Existing owners link Telegram after a password sign-in.
-- Everything here is service-role only (the bot / miniapp-auth); clients cannot read or call it.

create table public.telegram_accounts (
  tg_user_id bigint primary key check (tg_user_id > 0),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  first_name text check (first_name is null or length(first_name) <= 64),
  lang text not null default 'ua' check (lang in ('ua', 'cz')),
  created_at timestamptz not null default pg_catalog.now()
);
alter table public.telegram_accounts enable row level security;
revoke all on public.telegram_accounts from public, anon, authenticated;

-- Messages the bot sends on the next cron tick (every minute). Text is written by the database, never by users.
create table public.telegram_outbox (
  id bigint generated always as identity primary key,
  chat_id bigint not null,
  text text not null check (length(text) between 1 and 4000),
  markup jsonb,
  created_at timestamptz not null default pg_catalog.now(),
  sent_at timestamptz
);
create index telegram_outbox_unsent_idx on public.telegram_outbox (id) where sent_at is null;
alter table public.telegram_outbox enable row level security;
revoke all on public.telegram_outbox from public, anon, authenticated;

-- Who may be told about new requests: platform admins with a linked Telegram.
create function public.telegram_admin_chats() returns setof bigint language sql stable security definer set search_path = '' as $$
  select distinct l.chat_id from public.telegram_links l join public.platform_admins a on a.user_id = l.user_id
$$;

-- Step 1. A Telegram user asks for a company. p_user is the auth user miniapp-auth created (or found) for them.
create function public.miniapp_register(p_tg_user bigint, p_user uuid, p_company text, p_first text, p_lang text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_name text := btrim(coalesce(p_company, '')); v_req public.company_activation_requests%rowtype; v_today int; v_chat bigint;
begin
  if p_tg_user is null or p_tg_user <= 0 or p_user is null then raise exception 'invalid' using errcode = '22023'; end if;
  if length(v_name) not between 2 and 160 then return pg_catalog.jsonb_build_object('status', 'bad_name'); end if;
  insert into public.telegram_accounts (tg_user_id, user_id, first_name, lang)
    values (p_tg_user, p_user, left(nullif(btrim(p_first), ''), 64), case when p_lang = 'cz' then 'cz' else 'ua' end)
    on conflict (tg_user_id) do nothing;
  if not exists (select 1 from public.telegram_accounts where tg_user_id = p_tg_user and user_id = p_user) then
    raise exception 'telegram account belongs to another user' using errcode = '23505';
  end if;
  if exists (select 1 from public.tenant_members where user_id = p_user) then return pg_catalog.jsonb_build_object('status', 'member'); end if;
  select * into v_req from public.company_activation_requests where requester_user_id = p_user;
  if v_req.id is not null then return pg_catalog.jsonb_build_object('status', lower(v_req.status), 'company', v_req.company_name); end if;
  -- Spam brake: at most 30 new Telegram requests a day for the whole platform.
  select count(*) into v_today from public.company_activation_requests r join public.telegram_accounts t on t.user_id = r.requester_user_id
    where r.created_at > pg_catalog.now() - interval '1 day';
  if v_today >= 30 then return pg_catalog.jsonb_build_object('status', 'busy'); end if;
  insert into public.company_activation_requests (requester_user_id, company_name, status) values (p_user, v_name, 'PENDING') returning * into v_req;
  for v_chat in select public.telegram_admin_chats() loop
    insert into public.telegram_outbox (chat_id, text, markup) values (v_chat,
      '🆕 Нова фірма з Telegram: «' || v_name || '»' || coalesce(' — ' || left(nullif(btrim(p_first), ''), 64), '') || '. Активувати?',
      pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('text', '✅ Активувати', 'callback_data', 'adm:y:' || v_req.id),
        pg_catalog.jsonb_build_object('text', '✖ Відхилити', 'callback_data', 'adm:n:' || v_req.id)))));
  end loop;
  return pg_catalog.jsonb_build_object('status', 'pending', 'company', v_name);
end $$;

-- Step 2. A platform admin answers from Telegram. Reuses review_company_activation_request as that admin.
create function public.telegram_admin_review(p_chat_id bigint, p_request uuid, p_approve boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid; r record;
begin
  select l.user_id into v_admin from public.telegram_links l join public.platform_admins a on a.user_id = l.user_id where l.chat_id = p_chat_id limit 1;
  if v_admin is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  perform pg_catalog.set_config('request.jwt.claims', pg_catalog.jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  select * into r from public.review_company_activation_request(p_request, p_approve);
  return pg_catalog.jsonb_build_object('status', r.status, 'company', (select company_name from public.company_activation_requests where id = p_request));
exception when others then
  return pg_catalog.jsonb_build_object('status', 'error');
end $$;

-- Step 3. When a request is decided (here or in the developer panel): link the Telegram and tell the person.
create function public.telegram_on_activation_review() returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.telegram_accounts%rowtype; v_tenant uuid;
begin
  if new.status = old.status then return new; end if;
  select * into t from public.telegram_accounts where user_id = new.requester_user_id;
  if t.tg_user_id is null then return new; end if;
  if new.status = 'APPROVED' then
    select p.tenant_id into v_tenant from public.tenant_provision_requests p where p.request_id = new.id;
    if v_tenant is not null then
      insert into public.telegram_links (tenant_id, user_id, chat_id) values (v_tenant, new.requester_user_id, t.tg_user_id) on conflict do nothing;
    end if;
    insert into public.telegram_outbox (chat_id, text, markup) values (t.tg_user_id,
      case when t.lang = 'cz' then '🎉 Firma «' || new.company_name || '» je aktivní! Otevřete aplikaci — vše je připravené.'
           else '🎉 Фірму «' || new.company_name || '» активовано! Відкривайте застосунок — усе готово.' end, null);
  elsif new.status = 'REJECTED' then
    insert into public.telegram_outbox (chat_id, text) values (t.tg_user_id,
      case when t.lang = 'cz' then 'Žádost o firmu «' || new.company_name || '» nebyla schválena. Napište nám, pokud jde o omyl.'
           else 'Заявку на фірму «' || new.company_name || '» не схвалено. Напишіть нам, якщо це помилка.' end);
  end if;
  return new;
end $$;
create trigger telegram_on_activation_review after update of status on public.company_activation_requests
  for each row execute function public.telegram_on_activation_review();

-- An existing owner signs in with a password inside the mini app; miniapp-auth checked Telegram's signature
-- and the user's session, then links this Telegram as theirs.
create function public.miniapp_link_owner(p_tg_user bigint, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_count int;
begin
  select count(*), min(m.tenant_id::text)::uuid into v_count, v_tenant from public.tenant_members m where m.user_id = p_user and m.role = 'OWNER';
  if v_count <> 1 then return pg_catalog.jsonb_build_object('status', 'not_owner'); end if;
  insert into public.telegram_links (tenant_id, user_id, chat_id) values (v_tenant, p_user, p_tg_user)
    on conflict (tenant_id, user_id) do update set chat_id = excluded.chat_id, linked_at = pg_catalog.now();
  return pg_catalog.jsonb_build_object('status', 'linked');
exception when unique_violation then
  return pg_catalog.jsonb_build_object('status', 'taken');
end $$;

-- The bot's cron: unsent outbox messages, and marking them sent.
create function public.telegram_outbox_take() returns table (id bigint, chat_id bigint, text text, markup jsonb)
language sql stable security definer set search_path = '' as $$
  select o.id, o.chat_id, o.text, o.markup from public.telegram_outbox o where o.sent_at is null order by o.id limit 50
$$;
create function public.telegram_outbox_mark(p_ids bigint[]) returns void language sql security definer set search_path = '' as $$
  update public.telegram_outbox set sent_at = pg_catalog.now() where id = any(p_ids) and sent_at is null
$$;

-- The mini app gate learns «waiting for approval» instead of «not connected».
create or replace function public.miniapp_identity(p_tg_user bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; c public.crew_members%rowtype; v_link uuid; v_creator uuid; v_session text; v_req public.company_activation_requests%rowtype;
begin
  if p_tg_user is null or p_tg_user <= 0 then return pg_catalog.jsonb_build_object('kind', 'none'); end if;
  select l.user_id into v_owner from public.telegram_links l
    join public.tenant_members m on m.tenant_id = l.tenant_id and m.user_id = l.user_id and m.role = 'OWNER'
    where l.chat_id = p_tg_user order by l.linked_at limit 1;
  if v_owner is not null then return pg_catalog.jsonb_build_object('kind', 'owner', 'user_id', v_owner); end if;
  select * into c from public.crew_members where telegram_chat_id = p_tg_user and active and not is_demo order by telegram_linked_at desc nulls last limit 1;
  if c.id is null then
    select r.* into v_req from public.company_activation_requests r join public.telegram_accounts t on t.user_id = r.requester_user_id where t.tg_user_id = p_tg_user;
    if v_req.id is not null and v_req.status <> 'APPROVED' then return pg_catalog.jsonb_build_object('kind', lower(v_req.status), 'company', v_req.company_name); end if;
    return pg_catalog.jsonb_build_object('kind', 'none');
  end if;
  select id into v_link from public.portal_links where kind = 'worker' and member_id = c.id and revoked_at is null and expires_at > pg_catalog.now()
    order by created_at desc limit 1;
  if v_link is null then
    select m.user_id into v_creator from public.tenant_members m where m.tenant_id = c.tenant_id and m.role = 'OWNER' order by m.created_at limit 1;
    if v_creator is null then return pg_catalog.jsonb_build_object('kind', 'none'); end if;
    insert into public.portal_links (tenant_id, kind, member_id, token_hash, created_by, expires_at)
      values (c.tenant_id, 'worker', c.id, public.portal_hash(pg_catalog.encode(extensions.gen_random_bytes(24), 'hex')), v_creator, pg_catalog.now() + interval '365 days')
      returning id into v_link;
  end if;
  v_session := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.portal_sessions (token_hash, link_id, expires_at) values (public.portal_hash(v_session), v_link, pg_catalog.now() + interval '30 days');
  return pg_catalog.jsonb_build_object('kind', 'worker', 'session', v_session);
end $$;

-- Who is this Telegram user in auth (to reuse the same account on a second try).
create function public.miniapp_account(p_tg_user bigint) returns uuid language sql stable security definer set search_path = '' as $$
  select user_id from public.telegram_accounts where tg_user_id = p_tg_user
$$;

revoke all on function public.telegram_admin_chats(), public.miniapp_register(bigint, uuid, text, text, text), public.telegram_admin_review(bigint, uuid, boolean),
  public.telegram_on_activation_review(), public.miniapp_link_owner(bigint, uuid), public.telegram_outbox_take(), public.telegram_outbox_mark(bigint[]),
  public.miniapp_identity(bigint), public.miniapp_account(bigint) from public, anon, authenticated;
grant execute on function public.miniapp_register(bigint, uuid, text, text, text), public.telegram_admin_review(bigint, uuid, boolean),
  public.miniapp_link_owner(bigint, uuid), public.telegram_outbox_take(), public.telegram_outbox_mark(bigint[]),
  public.miniapp_identity(bigint), public.miniapp_account(bigint) to service_role;
