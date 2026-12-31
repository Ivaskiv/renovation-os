-- SIGNUP-02: a new company is active at once — no waiting for an admin (waiting loses the customer).
-- Every new activation request (web form or Telegram mini app) is approved by the database right after insert:
-- the tenant is created, the requester becomes its OWNER, the Telegram chat (if any) is linked and told «активовано»
-- (existing update trigger). Platform admins get an info message. Spam valve: after 50 automatic activations in 24 h,
-- new requests stay PENDING and admins get the old approve / reject buttons.
create or replace function public.company_request_autoapprove() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_recent int; v_chat bigint; v_auto boolean;
begin
  if new.status <> 'PENDING' then return new; end if;
  select count(*) into v_recent from public.company_activation_requests r
    where r.status = 'APPROVED' and r.reviewed_at > pg_catalog.now() - interval '1 day' and r.id <> new.id;
  v_auto := v_recent < 50 and not exists (select 1 from public.tenant_members m where m.user_id = new.requester_user_id);
  if v_auto then
    perform public.provision_tenant_owner(new.requester_user_id, new.company_name, new.id);
    update public.company_activation_requests set status = 'APPROVED', reviewed_at = pg_catalog.now() where id = new.id;
  end if;
  for v_chat in select public.telegram_admin_chats() loop
    if v_auto then
      insert into public.telegram_outbox (chat_id, text) values (v_chat, '🆕 Нова фірма: «' || new.company_name || '» — активовано одразу.');
    else
      insert into public.telegram_outbox (chat_id, text, markup) values (v_chat,
        '🆕 Нова фірма: «' || new.company_name || '». Сьогодні вже понад 50 нових — чекає вашого рішення.',
        pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object('text', '✅ Активувати', 'callback_data', 'adm:y:' || new.id),
          pg_catalog.jsonb_build_object('text', '✖ Відхилити', 'callback_data', 'adm:n:' || new.id)))));
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.company_request_autoapprove() from public, anon, authenticated;
drop trigger if exists company_request_autoapprove on public.company_activation_requests;
create trigger company_request_autoapprove after insert on public.company_activation_requests for each row execute function public.company_request_autoapprove();

-- Telegram sign-up: admins are told by the trigger now; the answer says whether the company is already active.
create or replace function public.miniapp_register(p_tg_user bigint, p_user uuid, p_company text, p_first text, p_lang text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_name text := btrim(coalesce(p_company, '')); v_req public.company_activation_requests%rowtype; v_today int;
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
  select count(*) into v_today from public.company_activation_requests r join public.telegram_accounts t on t.user_id = r.requester_user_id
    where r.created_at > pg_catalog.now() - interval '1 day';
  if v_today >= 30 then return pg_catalog.jsonb_build_object('status', 'busy'); end if;
  insert into public.company_activation_requests (requester_user_id, company_name, status) values (p_user, v_name, 'PENDING') returning id into v_req.id;
  select * into v_req from public.company_activation_requests where id = v_req.id;
  return pg_catalog.jsonb_build_object('status', lower(v_req.status), 'company', v_name);
end $$;
