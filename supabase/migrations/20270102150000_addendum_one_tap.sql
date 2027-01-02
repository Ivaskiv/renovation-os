-- AUTO-D: extra work proposed by a subcontractor comes to the owner already priced for the customer (his price + 30 %,
-- rounded up to 100 Kč) with one-tap buttons: «✅ Надіслати замовнику за …» / «↩️ Відхилити» / «✏️ Змінити в застосунку».
-- The owner only confirms; he can still change the price in the app before sending.
create or replace function public.sc_customer_price(p_sub_cents bigint) returns bigint language sql immutable set search_path = '' as $$
  select (pg_catalog.ceil(p_sub_cents * 1.3 / 10000.0) * 10000)::bigint
$$;

do $do$ declare d text; begin
  d := pg_get_functiondef('public.telegram_sc_extra(bigint,uuid,text,bigint)'::regprocedure);
  if position('sc_customer_price' in d) = 0 then
    d := replace(d, $x$insert into public.estimate_addenda (tenant_id, project_id, number, title, reason, rows, sub_cents, subcontract_id, proposed_by_member)
    values (s.tenant_id, s.project_id, 0, pg_catalog.btrim(p_title), 'hidden_defect', '[]'::jsonb, p_amount_cents, s.id, (me->>'member')::uuid) returning * into a;$x$,
      $x$insert into public.estimate_addenda (tenant_id, project_id, number, title, reason, rows, sub_cents, customer_cents, subcontract_id, proposed_by_member)
    values (s.tenant_id, s.project_id, 0, pg_catalog.btrim(p_title), 'hidden_defect', '[]'::jsonb, p_amount_cents, public.sc_customer_price(p_amount_cents), s.id, (me->>'member')::uuid) returning * into a;$x$);
    d := replace(d, $x$|| pg_catalog.chr(10) || 'Відкрийте об’єкт → «Додатки до кошторису»: впишіть ціну для замовника й матеріал — побачите маржу — і надішліть замовнику.', null);$x$,
      $x$|| pg_catalog.chr(10) || pg_catalog.chr(10) || 'Помічник порахував: замовнику ' || public.sc_kc(a.customer_cents) || ' · ваша маржа ' || public.sc_kc(a.customer_cents - p_amount_cents)
      || ' (підрядник + 30 %). Матеріал — 0 Kč; якщо потрібен, змініть у застосунку.' || pg_catalog.chr(10) || 'Підтвердіть:',
      pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '✅ Надіслати замовнику за ' || public.sc_kc(a.customer_cents), 'callback_data', 'o:da:' || a.id)),
        pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '↩️ Відхилити', 'callback_data', 'o:dr:' || a.id),
          pg_catalog.jsonb_build_object('text', '✏️ Змінити', 'url', 'https://renovation-os-iota.vercel.app/#projects?project=' || s.project_id || '&tab=estimate')))));$x$);
    if position('sc_customer_price(p_amount_cents)' in d) = 0 or position('o:da:' in d) = 0 then raise exception 'telegram_sc_extra: pattern not found'; end if;
    execute d;
  end if;
end $do$;

-- the owner's tap: send to the customer (draft → sent) or reject (cancel); the subcontractor hears the answer
create or replace function public.telegram_owner_addendum(p_chat_id bigint, p_addendum uuid, p_send boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb := public.telegram_owner_of_chat(p_chat_id); a public.estimate_addenda%rowtype; v_proj text;
begin
  if o is null then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  select * into a from public.estimate_addenda where id = p_addendum and tenant_id = (o->>'tenant_id')::uuid for update;
  if a.id is null then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if a.status <> 'draft' then return pg_catalog.jsonb_build_object('status', 'already', 'state', a.status); end if;
  update public.estimate_addenda set status = case when p_send then 'sent' else 'cancelled' end, updated_at = pg_catalog.now() where id = a.id;
  select name into v_proj from public.projects where id = a.project_id;
  if a.subcontract_id is not null then
    perform public.sc_tell_sub(a.subcontract_id, case when p_send
      then '📨 D' || a.number || ' «' || a.title || E'» — власник погодив і надіслав замовнику.\nПочинайте лише після погодження замовника — я напишу.'
      else '↩️ D' || a.number || ' «' || a.title || E'» — власник не погодив цю додаткову роботу.\nНе виконуйте її; деталі — у власника.' end, null);
  end if;
  return pg_catalog.jsonb_build_object('status', case when p_send then 'sent' else 'cancelled' end, 'code', 'D' || a.number, 'title', a.title, 'project', v_proj, 'customer_cents', a.customer_cents);
end $$;
revoke all on function public.telegram_owner_addendum(bigint, uuid, boolean) from public, anon, authenticated;
grant execute on function public.telegram_owner_addendum(bigint, uuid, boolean) to service_role;
revoke all on function public.sc_customer_price(bigint) from public, anon;
