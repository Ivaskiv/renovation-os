-- ADD-APPROVE: the customer decides extra work on his page; both the owner and the subcontractor are told.
-- WAIT-01: the subcontractor's «Мої етапи» lists his extra work with its state (waiting for the customer / approved).
-- Applied to the database as «portal_addenda_decide» plus the telegram_sc_of_chat patch below (same SQL).
alter table public.estimate_addenda add column if not exists title_cz text check (title_cz is null or char_length(title_cz) <= 300);
alter table public.estimate_addenda add column if not exists decided_comment text check (decided_comment is null or char_length(decided_comment) <= 1000);

do $do$ declare d text; begin
  d := pg_get_functiondef('public.portal_view(text)'::regprocedure);
  if position('''addenda''' in d) = 0 then
    d := replace(d, $x$'messages', coalesce($x$, $x$'addenda', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', a.id, 'code', 'D' || a.number,
        'title', case when p.client_lang = 'cz' then coalesce(a.title_cz, a.title) else a.title end, 'cents', a.customer_cents, 'status', a.status,
        'reason', a.reason, 'at', a.updated_at) order by a.number)
      from public.estimate_addenda a where a.project_id = p.id and a.status in ('sent', 'approved', 'rejected')), '[]'::jsonb),
      'messages', coalesce($x$);
    execute d;
  end if;
  d := pg_get_functiondef('public.telegram_sc_of_chat(bigint)'::regprocedure);
  if position('''extras''' in d) = 0 then
    d := replace(d, $x$from public.subcontract_milestones x where x.subcontract_id = s.id), '[]'::jsonb)) order by s.created_at)$x$,
      $x$from public.subcontract_milestones x where x.subcontract_id = s.id), '[]'::jsonb),
      'extras', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', 'D' || a.number, 'title', a.title, 'price', a.sub_cents, 'status', a.status) order by a.number)
        from public.estimate_addenda a where a.subcontract_id = s.id and a.status <> 'cancelled'), '[]'::jsonb)) order by s.created_at)$x$);
    execute d;
  end if;
end $do$;

create or replace function public.portal_addendum_decide(p_session text, p_addendum uuid, p_approve boolean, p_comment text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; a public.estimate_addenda%rowtype; v_proj text; v_comment text := left(pg_catalog.btrim(coalesce(p_comment, '')), 1000);
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if l.preview then return pg_catalog.jsonb_build_object('status', 'preview'); end if;
  if l.kind <> 'customer' then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  select * into a from public.estimate_addenda where id = p_addendum and project_id = l.project_id for update;
  if a.id is null then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if a.status <> 'sent' then return pg_catalog.jsonb_build_object('status', 'already', 'state', a.status); end if;
  if not p_approve and v_comment = '' then return pg_catalog.jsonb_build_object('status', 'comment_required'); end if;
  update public.estimate_addenda set status = case when p_approve then 'approved' else 'rejected' end,
    approved_at = case when p_approve then pg_catalog.now() end, decided_comment = nullif(v_comment, '') where id = a.id;
  select name into v_proj from public.projects where id = a.project_id;
  perform public.telegram_sc_notify_owners(a.tenant_id, case when p_approve
      then '✅ Замовник погодив D' || a.number || ' «' || a.title || E'»\n«' || v_proj || '» · ' || public.sc_kc(a.customer_cents) || E'\n\nДодаток увійде в наступну фактуру замовнику. Підрядника повідомлено: можна починати.'
      else '↩️ Замовник не погодив D' || a.number || ' «' || a.title || E'»\n«' || v_proj || E'»\n\nЙого коментар: ' || v_comment || E'\nПідряднику написано не виконувати цю роботу.' end, null);
  if a.subcontract_id is not null then
    perform public.sc_tell_sub(a.subcontract_id, case when p_approve
      then '✅ Замовник погодив D' || a.number || ' «' || a.title || E'»\n\nМожна починати. Після виконання здайте як звичайно.'
      else '↩️ Замовник не погодив D' || a.number || ' «' || a.title || E'»\n\nНе виконуйте цю роботу.' end, null);
  end if;
  return pg_catalog.jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end);
end $$;
revoke all on function public.portal_addendum_decide(text, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.portal_addendum_decide(text, uuid, boolean, text) to service_role;
