-- SHIFT-01: force majeure — the subcontractor asks to move a deadline, the owner approves by one tap (web), later stages move by the same days.
alter table public.subcontract_milestones add column if not exists proposed_due date, add column if not exists proposed_reason text;

create or replace function public.portal_sc_shift(p_session text, p_milestone uuid, p_due date, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; x public.subcontract_milestones%rowtype; s public.subcontracts%rowtype; v_who text; v_proj text;
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if l.preview then return pg_catalog.jsonb_build_object('status', 'preview'); end if;
  if l.kind <> 'worker' or l.member_id is null then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  select * into x from public.subcontract_milestones where id = p_milestone for update;
  select * into s from public.subcontracts where id = x.subcontract_id;
  if x.id is null or s.member_id <> l.member_id then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if x.status = 'accepted' then return pg_catalog.jsonb_build_object('status', 'already'); end if;
  if p_due is null or p_due < pg_catalog.current_date or coalesce(pg_catalog.btrim(p_reason), '') = '' then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  update public.subcontract_milestones set proposed_due = p_due, proposed_reason = left(pg_catalog.btrim(p_reason), 300) where id = x.id;
  select name into v_who from public.crew_members where id = s.member_id;
  select name into v_proj from public.projects where id = s.project_id;
  perform public.telegram_sc_notify_owners(s.tenant_id,
    '📅 ' || v_who || ' просить перенести дедлайн' || pg_catalog.chr(10) || '«' || public.sc_ms_ua(x.title) || '» · «' || v_proj || '»' || pg_catalog.chr(10)
    || coalesce(pg_catalog.to_char(x.due_date, 'DD.MM'), '—') || ' → ' || pg_catalog.to_char(p_due, 'DD.MM') || pg_catalog.chr(10) || 'Причина: ' || pg_catalog.btrim(p_reason) || pg_catalog.chr(10)
    || 'Наступні етапи зсунуться на стільки ж днів. Вирішіть у картці підряду.',
    pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '📂 Вирішити',
      'url', 'https://renovation-os-iota.vercel.app/#projects?project=' || s.project_id || '&tab=estimate')))));
  return pg_catalog.jsonb_build_object('status', 'sent');
end $$;
revoke all on function public.portal_sc_shift(text, uuid, date, text) from public, anon, authenticated;
grant execute on function public.portal_sc_shift(text, uuid, date, text) to service_role;

create or replace function public.owner_ms_shift(p_milestone uuid, p_approve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.subcontract_milestones%rowtype; v_days int; v_n int := 0;
begin
  select * into x from public.subcontract_milestones where id = p_milestone and tenant_id = public.sc_owner_tenant(null) for update;
  if x.id is null then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if x.proposed_due is null then return pg_catalog.jsonb_build_object('status', 'already'); end if;
  if p_approve then
    v_days := x.proposed_due - coalesce(x.due_date, x.proposed_due);
    update public.subcontract_milestones set due_date = x.proposed_due where id = x.id;
    if v_days > 0 then
      update public.subcontract_milestones set due_date = due_date + v_days
       where subcontract_id = x.subcontract_id and id <> x.id and status <> 'accepted' and due_date is not null and due_date >= coalesce(x.due_date, x.proposed_due);
      get diagnostics v_n = row_count;
    end if;
  end if;
  update public.subcontract_milestones set proposed_due = null, proposed_reason = null where id = x.id;
  perform public.sc_tell_sub(x.subcontract_id, case when p_approve
    then '✅ Дедлайн перенесено: «' || public.sc_ms_ua(x.title) || '» — до ' || pg_catalog.to_char(x.proposed_due, 'DD.MM.YYYY') || case when v_n > 0 then pg_catalog.chr(10) || 'Наступні етапи зсунуто на ' || v_days || ' дн.' else '' end
    else '↩️ Власник не погодив перенесення «' || public.sc_ms_ua(x.title) || '». Дедлайн лишається ' || coalesce(pg_catalog.to_char(x.due_date, 'DD.MM.YYYY'), '—') || '.' end, null);
  return pg_catalog.jsonb_build_object('status', case when p_approve then 'moved' else 'kept' end, 'later', v_n, 'days', v_days);
end $$;
revoke all on function public.owner_ms_shift(uuid, boolean) from public, anon;
grant execute on function public.owner_ms_shift(uuid, boolean) to authenticated;

-- the worker view shows a pending request
do $do$ declare d text; begin
  d := pg_catalog.pg_get_functiondef('public.portal_view(text)'::regprocedure);
  if position('''proposed_due''' in d) = 0 then
    d := replace(d, $a$'status', x.status, 'billed',$a$, $a$'status', x.status, 'proposed_due', x.proposed_due, 'proposed_reason', x.proposed_reason, 'billed',$a$);
    if position('''proposed_due''' in d) = 0 then raise exception 'portal_view patch failed'; end if;
    execute d;
  end if;
end $do$;
