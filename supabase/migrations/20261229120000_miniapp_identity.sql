-- MINIAPP-01: who opened the app inside Telegram. The miniapp-auth function has already checked Telegram's signature;
-- here the Telegram user (= private chat id) is matched to an owner (telegram_links) or a linked worker (crew_members).
-- Owner → their user id (the function then signs them in). Worker → a fresh portal session to their own schedule
-- (an active worker link is reused or created; no phone digits needed — Telegram already proved who it is).
-- ДЕМО people never get in. Service role only.
create or replace function public.miniapp_identity(p_tg_user bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; c public.crew_members%rowtype; v_link uuid; v_creator uuid; v_session text;
begin
  if p_tg_user is null or p_tg_user <= 0 then return pg_catalog.jsonb_build_object('kind', 'none'); end if;
  select l.user_id into v_owner from public.telegram_links l
    join public.tenant_members m on m.tenant_id = l.tenant_id and m.user_id = l.user_id and m.role = 'OWNER'
    where l.chat_id = p_tg_user order by l.linked_at limit 1;
  if v_owner is not null then return pg_catalog.jsonb_build_object('kind', 'owner', 'user_id', v_owner); end if;
  select * into c from public.crew_members where telegram_chat_id = p_tg_user and active and not is_demo order by telegram_linked_at desc nulls last limit 1;
  if c.id is null then return pg_catalog.jsonb_build_object('kind', 'none'); end if;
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
revoke all on function public.miniapp_identity(bigint) from public, anon, authenticated;
grant execute on function public.miniapp_identity(bigint) to service_role;
