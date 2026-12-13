-- TELEGRAM-01: owner notifications in Telegram. ONE USER · ONE BOT · ONE EVENT STREAM (project_events).
-- Link flow: the owner asks the app for a one-time code (10 min) → opens t.me/<bot>?start=link_<code> →
-- the bot (service role) binds the chat. Only service_role may read events for sending or consume codes.

create table if not exists public.telegram_links (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null,
  chat_id bigint not null,
  linked_at timestamptz not null default pg_catalog.now(),
  primary key (tenant_id, user_id),
  unique (tenant_id, chat_id)
);
create table if not exists public.telegram_link_codes (
  code text primary key check (code ~ '^[A-Za-z0-9]{16,64}$'),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null,
  expires_at timestamptz not null
);
alter table public.telegram_links enable row level security;
alter table public.telegram_link_codes enable row level security;
revoke all on public.telegram_links, public.telegram_link_codes from public, anon, authenticated;
grant select on public.telegram_links to authenticated;
create policy telegram_links_self_read on public.telegram_links for select to authenticated
  using (user_id = auth.uid());

-- Owner: new one-time code (replaces older codes of the same user).
create or replace function public.create_telegram_link_code(p_tenant_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_code text;
begin
  if v_user is null or not exists (select 1 from public.tenant_members m where m.tenant_id = p_tenant_id and m.user_id = v_user and m.role = 'OWNER') then
    raise exception 'Tenant unavailable' using errcode = '42501';
  end if;
  delete from public.telegram_link_codes where (tenant_id = p_tenant_id and user_id = v_user) or expires_at < pg_catalog.now();
  v_code := pg_catalog.encode(extensions.gen_random_bytes(18), 'hex');
  insert into public.telegram_link_codes (code, tenant_id, user_id, expires_at) values (v_code, p_tenant_id, v_user, pg_catalog.now() + interval '10 minutes');
  return v_code;
end $$;
revoke all on function public.create_telegram_link_code(uuid) from public, anon, authenticated;
grant execute on function public.create_telegram_link_code(uuid) to authenticated;

create or replace function public.unlink_telegram(p_tenant_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.telegram_links where tenant_id = p_tenant_id and user_id = auth.uid()
$$;
revoke all on function public.unlink_telegram(uuid) from public, anon, authenticated;
grant execute on function public.unlink_telegram(uuid) to authenticated;

-- Bot: consume a code for a chat. Returns the company name, or null when the code is unknown/expired.
create or replace function public.telegram_consume_link(p_code text, p_chat_id bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.telegram_link_codes%rowtype; v_name text;
begin
  delete from public.telegram_link_codes where code = p_code returning * into c;
  if not found or c.expires_at < pg_catalog.now() then return null; end if;
  if not exists (select 1 from public.tenant_members m where m.tenant_id = c.tenant_id and m.user_id = c.user_id and m.role = 'OWNER') then return null; end if;
  delete from public.telegram_links where tenant_id = c.tenant_id and chat_id = p_chat_id and user_id <> c.user_id;
  insert into public.telegram_links (tenant_id, user_id, chat_id) values (c.tenant_id, c.user_id, p_chat_id)
    on conflict (tenant_id, user_id) do update set chat_id = excluded.chat_id, linked_at = pg_catalog.now();
  select name into v_name from public.tenants where id = c.tenant_id;
  return coalesce(v_name, 'компанія');
end $$;

create or replace function public.telegram_unlink_chat(p_chat_id bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin delete from public.telegram_links where chat_id = p_chat_id; get diagnostics n = row_count; return n; end $$;

-- Bot: up to 100 unsent events with the chats of current owners. Events older than 2 days are skipped (marked) to avoid floods.
create or replace function public.telegram_pending_events() returns table (event_id bigint, chat_id bigint, kind text, payload jsonb, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  update public.project_events pe set notified_at = pg_catalog.now() where pe.notified_at is null and pe.created_at < pg_catalog.now() - interval '2 days';
  return query
    select e.id, l.chat_id, e.kind, e.payload, e.created_at
    from (select x.id, x.tenant_id, x.kind, x.payload, x.created_at from public.project_events x where x.notified_at is null order by x.id limit 100) e
    join public.telegram_links l on l.tenant_id = e.tenant_id
    join public.tenant_members m on m.tenant_id = l.tenant_id and m.user_id = l.user_id and m.role = 'OWNER'
    order by e.id;
end $$;

create or replace function public.telegram_mark_notified(p_ids bigint[]) returns void
language sql security definer set search_path = '' as $$
  update public.project_events pe set notified_at = pg_catalog.now() where pe.id = any(p_ids) and pe.notified_at is null
$$;

-- Bot: today's digest for every tenant this chat belongs to (Prague date).
create or replace function public.telegram_digest(p_chat_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date; v_out jsonb := '[]'::jsonb; t record;
begin
  for t in select l.tenant_id, tn.name from public.telegram_links l join public.tenants tn on tn.id = l.tenant_id
    join public.tenant_members m on m.tenant_id = l.tenant_id and m.user_id = l.user_id and m.role = 'OWNER'
    where l.chat_id = p_chat_id loop
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'company', t.name, 'date', v_today,
      'overdue', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('number', i.number, 'project', p.name, 'amount_cents', i.amount_cents, 'due_on', i.due_on) order by i.due_on)
        from public.project_invoices i join public.projects p on p.id = i.project_id where i.tenant_id = t.tenant_id and i.status = 'issued' and i.due_on < v_today), '[]'::jsonb),
      'due_soon', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('number', i.number, 'project', p.name, 'amount_cents', i.amount_cents, 'due_on', i.due_on) order by i.due_on)
        from public.project_invoices i join public.projects p on p.id = i.project_id where i.tenant_id = t.tenant_id and i.status = 'issued' and i.due_on between v_today and v_today + 3), '[]'::jsonb),
      'waiting_approval', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('project', p.name, 'sent_at', p.estimate_sent_at) order by p.estimate_sent_at)
        from public.projects p where p.tenant_id = t.tenant_id and p.estimate_status = 'sent' and p.estimate_sent_at < pg_catalog.now() - interval '3 days'), '[]'::jsonb),
      'crew_today', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('project', x.name, 'people', x.people) order by x.name)
        from (select p.name, pg_catalog.string_agg(c.name, ', ' order by c.name) people from public.crew_assignments a
          join public.projects p on p.id = a.project_id join public.crew_members c on c.id = a.member_id
          where a.tenant_id = t.tenant_id and a.work_date = v_today group by p.name) x), '[]'::jsonb),
      'no_crew', case when extract(isodow from v_today) > 5 then '[]'::jsonb else coalesce((select pg_catalog.jsonb_agg(p.name order by p.name) from public.projects p
        where p.tenant_id = t.tenant_id and p.work_status = 'in_progress' and (p.requested_end_date is null or p.requested_end_date >= v_today)
          and not exists (select 1 from public.crew_assignments a where a.project_id = p.id and a.work_date = v_today)), '[]'::jsonb) end,
      'idle', case when extract(isodow from v_today) > 5 then '[]'::jsonb else coalesce((select pg_catalog.jsonb_agg(c.name order by c.name) from public.crew_members c
        where c.tenant_id = t.tenant_id and c.active and not exists (select 1 from public.crew_assignments a where a.member_id = c.id and a.work_date = v_today)), '[]'::jsonb) end
    ));
  end loop;
  return v_out;
end $$;

revoke all on function public.telegram_consume_link(text, bigint), public.telegram_unlink_chat(bigint), public.telegram_pending_events(),
  public.telegram_mark_notified(bigint[]), public.telegram_digest(bigint) from public, anon, authenticated;
grant execute on function public.telegram_consume_link(text, bigint), public.telegram_unlink_chat(bigint), public.telegram_pending_events(),
  public.telegram_mark_notified(bigint[]), public.telegram_digest(bigint) to service_role;
