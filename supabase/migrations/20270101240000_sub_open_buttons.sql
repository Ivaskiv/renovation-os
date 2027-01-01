-- SUB-OFFER-04: «відкрити» buttons come in pairs: 📱 the Telegram mini-app (web_app) and 🌐 the web app.
create or replace function public.sc_change_decide(p_by text, p_change uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.subcontract_changes%rowtype; s public.subcontracts%rowtype; v_pos int; v_proj text; v_left int;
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
  select count(*) into v_left from public.subcontract_changes where subcontract_id = s.id and status = 'pending';
  if c.proposed_by = 'sub' then
    perform public.sc_tell_sub(s.id, (case when p_accept then '✅ Власник прийняв вашу правку «' else '↩️ Власник не прийняв правку «' end) || v_proj || '». Разом для вас: ' || public.sc_kc(s.price_cents) || ' (версія ' || s.scope_version || ').'
      || case when v_left = 0 then E'\nЯкщо все так — погодьте цю версію.' else '' end,
      pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('text', '📋 Мій кошторис', 'callback_data', 'j:w:' || s.id)) ||
        case when v_left = 0 then pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '🤝 Погоджую версію ' || s.scope_version, 'callback_data', 'j:a:' || s.id)) else '[]'::jsonb end)));
    if v_left = 0 then
      perform public.telegram_sc_notify_owners(s.tenant_id, '📋 Усі правки «' || v_proj || '» вирішено. Версія ' || s.scope_version || ' · ' || public.sc_kc(s.price_cents) || E' для підрядника.\nПеревірте й погодьте — підрядник теж погоджує зі свого боку.',
        pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '🤝 Погоджую версію ' || s.scope_version, 'callback_data', 'o:sa:' || s.id)),
          pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '📱 Кошторис у мініапці', 'web_app', pg_catalog.jsonb_build_object('url', 'https://renovation-os-iota.vercel.app/#projects?project=' || s.project_id || '&tab=estimate')), pg_catalog.jsonb_build_object('text', '🌐 У браузері', 'url', 'https://renovation-os-iota.vercel.app/#projects?project=' || s.project_id || '&tab=estimate')))));
    end if;
  else
    perform public.telegram_sc_notify_owners(s.tenant_id, (case when p_accept then '✅ Підрядник погодив вашу правку «' else '↩️ Підрядник не погодив правку «' end) || v_proj || '». Ціна підряду: ' || public.sc_kc(s.price_cents) || '.',
      case when v_left = 0 then pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '🤝 Погоджую версію ' || s.scope_version, 'callback_data', 'o:sa:' || s.id)))) else null end);
  end if;
  return pg_catalog.jsonb_build_object('status', case when p_accept then 'accepted' else 'rejected' end, 'price', s.price_cents, 'version', s.scope_version, 'left', v_left);
end $$;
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
      pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '📱 Об’єкт у мініапці', 'web_app', pg_catalog.jsonb_build_object('url', 'https://renovation-os-iota.vercel.app/#projects?project=' || s.project_id || '&tab=estimate')), pg_catalog.jsonb_build_object('text', '🌐 У браузері', 'url', 'https://renovation-os-iota.vercel.app/#projects?project=' || s.project_id || '&tab=estimate')))));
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
