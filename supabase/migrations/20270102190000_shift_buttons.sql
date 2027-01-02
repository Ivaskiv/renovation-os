-- BOT v26: the owner decides a deadline shift right in Telegram (o:sh / o:sn), same logic as owner_ms_shift.
create or replace function public.telegram_owner_ms_shift(p_chat_id bigint, p_milestone uuid, p_approve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb := public.telegram_owner_of_chat(p_chat_id); x public.subcontract_milestones%rowtype; v_days int; v_n int := 0;
begin
  if o is null then return pg_catalog.jsonb_build_object('status', 'not_owner'); end if;
  select * into x from public.subcontract_milestones where id = p_milestone and tenant_id = (o->>'tenant_id')::uuid for update;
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
  return pg_catalog.jsonb_build_object('status', case when p_approve then 'moved' else 'kept' end, 'title', public.sc_ms_ua(x.title), 'due', case when p_approve then x.proposed_due else x.due_date end, 'later', v_n, 'days', v_days);
end $$;
revoke all on function public.telegram_owner_ms_shift(bigint, uuid, boolean) from public, anon, authenticated;
grant execute on function public.telegram_owner_ms_shift(bigint, uuid, boolean) to service_role;

-- Czech title for an extra-work addendum, translated by the bot when the owner sends it
create or replace function public.telegram_addendum_cz(p_chat_id bigint, p_addendum uuid, p_title_cz text) returns void
language sql security definer set search_path = '' as $$
  update public.estimate_addenda a set title_cz = left(pg_catalog.btrim(p_title_cz), 300)
   where a.id = p_addendum and a.title_cz is null and coalesce(pg_catalog.btrim(p_title_cz), '') <> ''
     and a.tenant_id = (public.telegram_owner_of_chat(p_chat_id)->>'tenant_id')::uuid
$$;
revoke all on function public.telegram_addendum_cz(bigint, uuid, text) from public, anon, authenticated;
grant execute on function public.telegram_addendum_cz(bigint, uuid, text) to service_role;

-- the request card gets one-tap buttons
do $do$ declare d text; begin
  d := pg_catalog.pg_get_functiondef('public.portal_sc_shift(text,uuid,date,text)'::regprocedure);
  if position('o:sh:' in d) = 0 then
    d := replace(d, $a$pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '📂 Вирішити',$a$,
      $a$pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '✅ Погодити', 'callback_data', 'o:sh:' || x.id), pg_catalog.jsonb_build_object('text', '↩️ Ні', 'callback_data', 'o:sn:' || x.id)), pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '📂 Відкрити об''єкт',$a$);
    d := replace(d, 'Вирішіть у картці підряду.', 'Вирішіть кнопкою нижче.');
    if position('o:sh:' in d) = 0 then raise exception 'portal_sc_shift patch failed'; end if;
    execute d;
  end if;
end $do$;
