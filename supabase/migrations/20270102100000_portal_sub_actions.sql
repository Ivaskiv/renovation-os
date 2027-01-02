-- SUB-CABINET-02: the subcontractor acts from his page too. portal_sc_action(session, action, …) finds the member of the
-- worker link and calls the same checked RPCs as the bot (telegram_sc_submit / telegram_sc_extra) with his linked chat —
-- one set of rules, one notification to the owner. The view carries milestone/subcontract ids and readable request texts.
do $do$
declare d text;
begin
  d := pg_get_functiondef('public.portal_view(text)'::regprocedure);
  if position($x$'id', x.id, 'title', x.title$x$ in d) = 0 then
    d := replace(d, $x$pg_catalog.jsonb_build_object('title', x.title, 'project', p.name$x$, $x$pg_catalog.jsonb_build_object('id', x.id, 'title', x.title, 'project', p.name$x$);
    d := replace(d, $x$pg_catalog.jsonb_build_object('title', s.title, 'project', p.name, 'address', p.project_address, 'status', s.status,$x$,
                    $x$pg_catalog.jsonb_build_object('id', s.id, 'title', s.title, 'project', p.name, 'address', p.project_address, 'status', s.status,$x$);
    d := replace(d, $x$'text', coalesce(ch.description, '')$x$,
                    $x$'text', coalesce(ch.description, (select ln.position || '. ' || ln.description from public.subcontract_lines ln where ln.id = ch.line_id), '')$x$);
    execute d;
  end if;
end $do$;

create or replace function public.portal_sc_action(p_session text, p_action text, p_id uuid, p_title text default null, p_amount_cents bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; v_chat bigint;
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if l.preview then return pg_catalog.jsonb_build_object('status', 'preview'); end if;
  if l.kind <> 'worker' or l.member_id is null then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  select telegram_chat_id into v_chat from public.crew_members where id = l.member_id and active;
  if v_chat is null then return pg_catalog.jsonb_build_object('status', 'not_linked'); end if;
  if p_action = 'ready' then return public.telegram_sc_submit(v_chat, p_id); end if;
  if p_action = 'extra' then
    if coalesce(pg_catalog.btrim(p_title), '') = '' or coalesce(p_amount_cents, 0) <= 0 then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
    return public.telegram_sc_extra(v_chat, p_id, left(pg_catalog.btrim(p_title), 200), p_amount_cents);
  end if;
  return pg_catalog.jsonb_build_object('status', 'invalid');
end $$;
revoke all on function public.portal_sc_action(text, text, uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.portal_sc_action(text, text, uuid, text, bigint) to service_role;
