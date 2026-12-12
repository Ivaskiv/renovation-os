-- TELEGRAM-02: schedule the owner notifications. Secrets stay in Vault, never in this file:
--   select vault.create_secret('https://<project>.supabase.co/functions/v1/telegram-bot/notify', 'telegram_notify_url');
--   select vault.create_secret('<same value as the TELEGRAM_CRON_SECRET function secret>', 'telegram_cron_secret');
-- Until both secrets exist the jobs do nothing.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.telegram_cron_tick(p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'telegram_notify_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'telegram_cron_secret';
  if v_url is null or v_secret is null then return; end if;
  -- events: only when something is waiting, so idle minutes cost nothing
  if p_mode = 'events' and not exists (select 1 from public.project_events where notified_at is null) then return; end if;
  perform net.http_post(url := v_url, body := pg_catalog.jsonb_build_object('mode', p_mode),
    headers := pg_catalog.jsonb_build_object('content-type', 'application/json', 'x-cron-secret', v_secret), timeout_milliseconds := 10000);
end $$;
revoke all on function public.telegram_cron_tick(text) from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname in ('telegram-events', 'telegram-digest');
select cron.schedule('telegram-events', '* * * * *', $$select public.telegram_cron_tick('events')$$);
-- 7:00 Prague: 6:00 UTC in winter, 5:00 UTC in summer; both run, the function sends the digest only at 7 local time.
select cron.schedule('telegram-digest', '0 5,6 * * *', $$select public.telegram_cron_tick('digest') where extract(hour from (now() at time zone 'Europe/Prague')) = 7$$);
