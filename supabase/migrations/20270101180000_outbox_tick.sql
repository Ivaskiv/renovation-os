-- OUTBOX-FIX: the minute tick woke the bot only for new project events, so messages queued in telegram_outbox
-- (stage submitted, invoice, payment, feedback, new company) were never sent. Wake it for either.
create or replace function public.telegram_cron_tick(p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'telegram_notify_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'telegram_cron_secret';
  if v_url is null or v_secret is null then return; end if;
  if p_mode = 'events' and not exists (select 1 from public.project_events where notified_at is null)
     and not exists (select 1 from public.telegram_outbox where sent_at is null) then return; end if;
  perform net.http_post(url := v_url, body := pg_catalog.jsonb_build_object('mode', p_mode),
    headers := pg_catalog.jsonb_build_object('content-type', 'application/json', 'x-cron-secret', v_secret), timeout_milliseconds := 10000);
end $$;
revoke all on function public.telegram_cron_tick(text) from public, anon, authenticated;

-- The cron key is created inside the database (it never leaves it) and the bot checks it here, so no copy of it
-- has to be typed anywhere. The bot's own TELEGRAM_CRON_SECRET, if set, keeps working too.
create or replace function public.telegram_cron_verify(p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_secret is not null and length(p_secret) >= 32
    and exists (select 1 from vault.decrypted_secrets where name = 'telegram_cron_secret' and decrypted_secret = p_secret)
$$;
revoke all on function public.telegram_cron_verify(text) from public, anon, authenticated;
grant execute on function public.telegram_cron_verify(text) to service_role;

do $$ begin
  if not exists (select 1 from vault.secrets where name = 'telegram_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'telegram_cron_secret', 'x-cron-secret for telegram-bot /notify');
  end if;
  if not exists (select 1 from vault.secrets where name = 'telegram_notify_url') then
    perform vault.create_secret('https://wwchuxorsleofrofhnwi.supabase.co/functions/v1/telegram-bot/notify', 'telegram_notify_url', 'telegram-bot notify endpoint');
  end if;
end $$;
