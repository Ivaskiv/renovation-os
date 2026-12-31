-- FEEDBACK-NOTIFY: a new «Відгук» (owner, customer or worker) reaches the developer at once:
-- a Telegram message to every platform-admin chat, and a count of unread ones for the badge in the owner app.
create or replace function public.app_feedback_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_chat bigint; v_company text; v_text text;
begin
  select t.name into v_company from public.tenants t where t.id = new.tenant_id;
  v_text := '💬 Новий відгук · '
    || case new.kind when 'idea' then '💡 ідея' when 'bug' then '🐞 помилка' when 'praise' then '👏 похвала' else coalesce(new.kind, '') end
    || coalesce(' · ' || pg_catalog.repeat('★', new.rating), '')
    || ' · ' || case new.source when 'worker' then 'працівник' when 'customer' then 'замовник' when 'owner' then 'власник' else coalesce(new.source, '') end
    || coalesce(' · ' || v_company, '')
    || pg_catalog.chr(10) || '«' || pg_catalog.left(coalesce(new.body, ''), 500) || '»'
    || pg_catalog.chr(10) || 'Відкрийте: Кабінет власника → Розробник → Відгуки.';
  for v_chat in select public.telegram_admin_chats() loop
    insert into public.telegram_outbox (chat_id, text) values (v_chat, v_text);
  end loop;
  return new;
end $$;
revoke all on function public.app_feedback_notify() from public, anon, authenticated;

drop trigger if exists app_feedback_notify on public.app_feedback;
create trigger app_feedback_notify after insert on public.app_feedback for each row execute function public.app_feedback_notify();

-- Badge: unread feedback for a platform admin; 0 for everyone else (never an error, so the app can always ask).
create or replace function public.app_feedback_new_count() returns integer
language sql stable security definer set search_path = '' as $$
  select case when public.is_platform_admin() then (select pg_catalog.count(*)::integer from public.app_feedback where status = 'new') else 0 end
$$;
revoke all on function public.app_feedback_new_count() from public, anon;
grant execute on function public.app_feedback_new_count() to authenticated;
