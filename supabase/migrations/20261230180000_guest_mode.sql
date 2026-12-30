-- GUEST-01: «Подивитися без реєстрації». A visitor signs in anonymously (Supabase anonymous sign-in), gets a private
-- guest company where the DEMO tour runs, and everything is removed after 2 days. Guests cannot link Telegram and
-- get a smaller AI allowance. Becoming a customer = a normal account (registration → company activation).
alter table public.tenants add column if not exists is_guest boolean not null default false;

create or replace function public.start_guest_tenant() returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_tenant uuid; v_recent int;
begin
  if v_user is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is not true then
    raise exception 'Guests only' using errcode = '42501';
  end if;
  select m.tenant_id into v_tenant from public.tenant_members m where m.user_id = v_user limit 1;
  if v_tenant is not null then return v_tenant; end if;
  -- Brake against floods: at most 300 new guest companies an hour for the whole platform.
  select count(*) into v_recent from public.tenants t where t.is_guest and t.created_at > pg_catalog.now() - interval '1 hour';
  if v_recent >= 300 then raise exception 'Busy' using errcode = '53400'; end if;
  insert into public.tenants (name, is_guest) values ('Гість · ДЕМО', true) returning id into v_tenant;
  insert into public.tenant_members (tenant_id, user_id, role) values (v_tenant, v_user, 'OWNER');
  return v_tenant;
end $$;
revoke all on function public.start_guest_tenant() from public, anon;
grant execute on function public.start_guest_tenant() to authenticated;

-- Guests do not link Telegram (the bot is for real companies).
create or replace function public.guest_blocks_telegram() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.tenants t where t.id = new.tenant_id and t.is_guest) then
    raise exception 'Guests cannot link Telegram' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guest_blocks_telegram_codes before insert on public.telegram_link_codes for each row execute function public.guest_blocks_telegram();
create trigger guest_blocks_telegram_links before insert on public.telegram_links for each row execute function public.guest_blocks_telegram();

-- Cleanup: guest companies and anonymous users older than 2 days (daily, 03:15 UTC).
create or replace function public.purge_guests() returns integer language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_users uuid[]; v_done int := 0;
begin
  for v_tenant in select id from public.tenants where is_guest and created_at < pg_catalog.now() - interval '2 days' loop
    begin -- one guest at a time: a failure skips that guest, not the whole run
      select coalesce(pg_catalog.array_agg(m.user_id), '{}') into v_users from public.tenant_members m where m.tenant_id = v_tenant;
      delete from public.projects where tenant_id = v_tenant;
      delete from public.tenant_estimate_work_items where tenant_id = v_tenant;
      delete from public.tenant_dna_terms where tenant_id = v_tenant;
      delete from public.tenant_specializations where tenant_id = v_tenant;
      delete from public.estimate_category_dictionary where tenant_id = v_tenant;
      delete from public.tenants where id = v_tenant;
      delete from auth.users u where u.is_anonymous and u.id = any(v_users)
        and not exists (select 1 from public.tenant_members m where m.user_id = u.id);
      v_done := v_done + 1;
    exception when others then
      raise warning 'purge_guests skipped %: %', v_tenant, sqlerrm;
    end;
  end loop;
  -- anonymous visitors who never got a company
  delete from auth.users u where u.is_anonymous and u.created_at < pg_catalog.now() - interval '2 days'
    and not exists (select 1 from public.tenant_members m where m.user_id = u.id);
  return v_done;
end $$;
revoke all on function public.purge_guests() from public, anon, authenticated;
select cron.schedule('purge-guests', '15 3 * * *', 'select public.purge_guests()');

-- Guests: 20 questions to Рулетка a day (owners keep 120).
create or replace function public.consume_ai_assistant_limit()
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); r public.ai_assistant_rate_limits%rowtype; v_now timestamptz; v_today date; v_times timestamptz[];
  v_cap int := case when coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then 20 else 120 end;
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  insert into public.ai_assistant_rate_limits (user_id) values (v_user) on conflict (user_id) do nothing;
  select * into r from public.ai_assistant_rate_limits where user_id = v_user for update;
  v_now := pg_catalog.clock_timestamp(); v_today := (v_now at time zone 'Europe/Prague')::date;
  if r.day <> v_today then r.day := v_today; r.day_count := 0; end if;
  select coalesce(pg_catalog.array_agg(t order by t), '{}'::timestamptz[]) into v_times from pg_catalog.unnest(r.request_times) t where t > v_now - interval '60 seconds';
  if r.day_count >= v_cap then
    allowed := false; retry_after_seconds := greatest(60, pg_catalog.ceil(extract(epoch from ((v_today + 1)::timestamp at time zone 'Europe/Prague' - v_now)))::integer);
  elsif pg_catalog.cardinality(v_times) >= 6 then
    allowed := false; retry_after_seconds := greatest(1, pg_catalog.ceil(extract(epoch from (v_times[1] + interval '60 seconds' - v_now)))::integer);
  else
    v_times := pg_catalog.array_append(v_times, v_now); r.day_count := r.day_count + 1; allowed := true; retry_after_seconds := 0;
  end if;
  update public.ai_assistant_rate_limits set request_times = v_times, day = r.day, day_count = r.day_count, updated_at = v_now where user_id = v_user;
  return next;
end $$;
