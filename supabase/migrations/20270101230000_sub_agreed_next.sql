-- SUB-OFFER-03: «погоджено обома» tells both sides what comes next, with buttons.
create or replace function public.sc_scope_ok(p_by text, p_sub uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.subcontracts%rowtype; v_proj text; v_who text; v_todo int;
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
    perform public.sc_tell_sub(s.id, '🤝 Кошторис підряду «' || v_proj || '» погоджено обома: ' || public.sc_kc(s.price_cents) || E'.\nДалі: власник готує договір і надсилає кошторис замовнику. Щойно замовник погодить — я напишу, і можна починати роботи.',
      pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '📋 Мій кошторис', 'callback_data', 'j:w:' || s.id)))));
    select count(*) into v_todo from public.subcontract_changes where subcontract_id = s.id and status = 'accepted' and kind in ('add', 'change') and not to_customer;
    perform public.telegram_sc_notify_owners(s.tenant_id, '🤝 ' || v_who || ' і ви погодили кошторис підряду «' || v_proj || '»: ' || public.sc_kc(s.price_cents) || E'.\nДалі:\n1. Договір з підрядником — надрукуйте в застосунку («Підряд»).'
      || case when v_todo > 0 then E'\n2. Правок, яких ще немає в кошторисі замовника: ' || v_todo || ' — натисніть біля них «➕ У кошторис замовника» і впишіть ціну.' else '' end
      || E'\n' || case when v_todo > 0 then '3' else '2' end || '. Надішліть кошторис замовнику. Після його погодження підрядник почне роботи.',
      pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '📱 Відкрити об’єкт', 'url', 'https://renovation-os-iota.vercel.app/#projects?project=' || s.project_id || '&tab=estimate')))));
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
