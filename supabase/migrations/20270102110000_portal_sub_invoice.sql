-- SUB-CABINET-03: invoice from the subcontractor page (accepted milestone + his number → telegram_sc_invoice, same checks
-- as the bot); milestones in the view carry «billed»; the «stage accepted / returned» message names the stage in Ukrainian.
-- Applied to the database as migration «portal_sub_invoice» (same SQL).
create or replace function public.sc_ms_ua(p_title text) returns text language sql immutable set search_path = '' as $$
  select case p_title
    when 'Demontáž staré elektroinstalace, drážky a krabice' then 'Демонтаж старої проводки, штроби й коробки'
    when 'Nové rozvody (kabely) ve všech místnostech' then 'Нові кабелі в усіх кімнатах'
    when 'Nový rozvaděč, jističe a proudové chrániče' then 'Новий щиток, автомати й ПЗВ'
    when 'Kompletace: zásuvky, vypínače, svítidla' then 'Встановлення розеток, вимикачів, світильників'
    else p_title end
$$;

do $do$
declare d text;
begin
  d := pg_get_functiondef('public.telegram_owner_ms_decide(bigint,uuid,boolean)'::regprocedure);
  d := replace(d, $x$'✅ Етап прийнято: «' || x.title || '». Тепер можна надіслати фактуру: «🧾 Моя фактура».' || pg_catalog.chr(10) || 'Etapa převzata — můžete poslat fakturu.'$x$,
    $x$'✅ Етап прийнято: «' || public.sc_ms_ua(x.title) || '». Тепер виставте фактуру: «🧾 Моя фактура» у боті або в застосунку.' || pg_catalog.chr(10) || '(CZ) Etapa „' || x.title || '“ převzata — můžete poslat fakturu.'$x$);
  d := replace(d, $x$'↩️ Етап повернуто на доробку: «' || x.title || '».$x$, $x$'↩️ Етап повернуто на доробку: «' || public.sc_ms_ua(x.title) || '».$x$);
  execute d;
  d := pg_get_functiondef('public.portal_view(text)'::regprocedure);
  if position($x$'billed', exists$x$ in d) = 0 then
    d := replace(d, $x$'due', x.due_date, 'price_cents', x.price_cents, 'status', x.status)$x$,
      $x$'due', x.due_date, 'price_cents', x.price_cents, 'status', x.status, 'billed', exists (select 1 from public.subcontract_invoices i where i.milestone_id = x.id and i.status <> 'rejected'))$x$);
    execute d;
  end if;
end $do$;

create or replace function public.portal_sc_action(p_session text, p_action text, p_id uuid, p_title text default null, p_amount_cents bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; v_chat bigint; v_sub uuid;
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
  if p_action = 'invoice' then   -- p_id = accepted milestone, p_title = his invoice number
    select subcontract_id into v_sub from public.subcontract_milestones where id = p_id;
    if v_sub is null then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
    return public.telegram_sc_invoice(v_chat, v_sub, 'milestone', p_id, p_title);
  end if;
  return pg_catalog.jsonb_build_object('status', 'invalid');
end $$;
revoke all on function public.portal_sc_action(text, text, uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.portal_sc_action(text, text, uuid, text, bigint) to service_role;
revoke all on function public.sc_ms_ua(text) from public, anon;
