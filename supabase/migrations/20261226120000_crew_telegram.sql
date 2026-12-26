-- P6a: crew members reach the same company bot. ONE BOT · ONE EVENT STREAM.
-- Invite flow: owner creates a one-time invite (7 days) → worker opens t.me/<bot>?start=inv_<code> →
-- bot asks to share the phone number (request_contact) → the number must match the member's phone →
-- the chat is linked. Every evening at 18:00 Prague the bot sends tomorrow's object to linked workers.
-- Workers without Telegram get the same text by a «Send in WhatsApp» button in the app (no server part).

alter table public.crew_members
  add column if not exists contact_channel text,
  add column if not exists telegram_chat_id bigint,
  add column if not exists telegram_linked_at timestamptz;
alter table public.crew_members drop constraint if exists crew_members_contact_channel;
alter table public.crew_members add constraint crew_members_contact_channel check (contact_channel is null or contact_channel in ('telegram', 'whatsapp'));
create unique index if not exists crew_members_telegram_chat on public.crew_members (tenant_id, telegram_chat_id) where telegram_chat_id is not null;

-- Only the bot (security definer functions, owner postgres) may set a chat; the owner may only clear it.
create or replace function public.crew_member_chat_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.telegram_chat_id is not null and new.telegram_chat_id is distinct from old.telegram_chat_id and current_user not in ('postgres', 'service_role', 'supabase_admin') then
    raise exception 'Telegram chat can only be linked by the bot' using errcode = '42501';
  end if;
  if new.telegram_chat_id is null then new.telegram_linked_at := null; end if;
  return new;
end $$;
revoke all on function public.crew_member_chat_guard() from public, anon;
drop trigger if exists crew_member_chat_guard on public.crew_members;
create trigger crew_member_chat_guard before update of telegram_chat_id on public.crew_members
  for each row execute function public.crew_member_chat_guard();
create or replace function public.crew_member_chat_insert_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.telegram_chat_id is not null and current_user not in ('postgres', 'service_role', 'supabase_admin') then
    raise exception 'Telegram chat can only be linked by the bot' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.crew_member_chat_insert_guard() from public, anon;
drop trigger if exists crew_member_chat_insert_guard on public.crew_members;
create trigger crew_member_chat_insert_guard before insert on public.crew_members
  for each row execute function public.crew_member_chat_insert_guard();

create table if not exists public.crew_invites (
  code text primary key check (code ~ '^[A-Za-z0-9]{16,64}$'),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  member_id uuid not null,
  expires_at timestamptz not null,
  claimed_chat_id bigint,
  claimed_at timestamptz,
  foreign key (tenant_id, member_id) references public.crew_members (tenant_id, id) on delete cascade
);
alter table public.crew_invites enable row level security;
revoke all on public.crew_invites from public, anon, authenticated;

-- Digits only, last 9 (a Czech number without +420; also tolerates 00420 / spaces).
create or replace function public.phone_key(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 9), '')
$$;
revoke all on function public.phone_key(text) from public, anon;

-- Owner: one-time invite for a member that has a phone. Older invites of the member are replaced.
create or replace function public.create_crew_invite(p_member_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_member public.crew_members%rowtype; v_code text;
begin
  select * into v_member from public.crew_members c where c.id = p_member_id;
  if v_user is null or not found or not exists (select 1 from public.tenant_members m
    where m.tenant_id = v_member.tenant_id and m.user_id = v_user and m.role = 'OWNER') then
    raise exception 'Member unavailable' using errcode = '42501';
  end if;
  if not v_member.active then raise exception 'Member is inactive' using errcode = '22023'; end if;
  if length(coalesce(public.phone_key(v_member.phone), '')) < 9 then
    raise exception 'Member has no phone' using errcode = '22023';
  end if;
  delete from public.crew_invites where member_id = v_member.id or expires_at < pg_catalog.now();
  v_code := pg_catalog.encode(extensions.gen_random_bytes(18), 'hex');
  insert into public.crew_invites (code, tenant_id, member_id, expires_at) values (v_code, v_member.tenant_id, v_member.id, pg_catalog.now() + interval '7 days');
  return v_code;
end $$;
revoke all on function public.create_crew_invite(uuid) from public, anon, authenticated;
grant execute on function public.create_crew_invite(uuid) to authenticated;

-- Owner: unlink a member's Telegram.
create or replace function public.unlink_crew_telegram(p_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.crew_members c set telegram_chat_id = null where c.id = p_member_id
    and exists (select 1 from public.tenant_members m where m.tenant_id = c.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER');
end $$;
revoke all on function public.unlink_crew_telegram(uuid) from public, anon, authenticated;
grant execute on function public.unlink_crew_telegram(uuid) to authenticated;

-- Bot: step 1, the worker opened the invite link. Returns the member's first name and company, or null.
create or replace function public.crew_claim_invite(p_code text, p_chat_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.crew_invites%rowtype; v jsonb;
begin
  update public.crew_invites set claimed_chat_id = p_chat_id, claimed_at = pg_catalog.now()
    where code = p_code and expires_at > pg_catalog.now() returning * into i;
  if not found then return null; end if;
  select pg_catalog.jsonb_build_object('name', split_part(c.name, ' ', 1), 'company', t.name) into v
    from public.crew_members c join public.tenants t on t.id = c.tenant_id where c.id = i.member_id and c.active;
  return v;
end $$;

-- Bot: step 2, the worker shared their own contact. Links when the number matches the member's phone.
create or replace function public.crew_confirm_contact(p_chat_id bigint, p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.crew_invites%rowtype; c public.crew_members%rowtype;
begin
  select * into i from public.crew_invites where claimed_chat_id = p_chat_id and expires_at > pg_catalog.now()
    order by claimed_at desc limit 1 for update;
  if not found then return pg_catalog.jsonb_build_object('status', 'no_invite'); end if;
  select * into c from public.crew_members where id = i.member_id and tenant_id = i.tenant_id and active;
  if not found then delete from public.crew_invites where code = i.code; return pg_catalog.jsonb_build_object('status', 'no_invite'); end if;
  if public.phone_key(p_phone) is null or public.phone_key(p_phone) is distinct from public.phone_key(c.phone) then
    return pg_catalog.jsonb_build_object('status', 'mismatch');
  end if;
  update public.crew_members set telegram_chat_id = null where tenant_id = c.tenant_id and telegram_chat_id = p_chat_id and id <> c.id;
  update public.crew_members set telegram_chat_id = p_chat_id, telegram_linked_at = pg_catalog.now(),
    contact_channel = coalesce(contact_channel, 'telegram') where id = c.id;
  delete from public.crew_invites where code = i.code;
  return pg_catalog.jsonb_build_object('status', 'linked', 'name', split_part(c.name, ' ', 1),
    'company', (select t.name from public.tenants t where t.id = c.tenant_id));
end $$;

create or replace function public.crew_unlink_chat(p_chat_id bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin update public.crew_members set telegram_chat_id = null where telegram_chat_id = p_chat_id; get diagnostics n = row_count; return n; end $$;

-- Bot: tomorrow's object (Prague date + 1) for every linked active worker.
create or replace function public.crew_evening() returns table (chat_id bigint, member_name text, company text, work_date date, project_name text, project_address text, note text)
language sql stable security definer set search_path = '' as $$
  select c.telegram_chat_id, split_part(c.name, ' ', 1), t.name, a.work_date, p.name, p.project_address, a.note
    from public.crew_assignments a
    join public.crew_members c on c.id = a.member_id and c.tenant_id = a.tenant_id
    join public.projects p on p.id = a.project_id
    join public.tenants t on t.id = a.tenant_id
   where a.work_date = ((pg_catalog.now() at time zone 'Europe/Prague')::date + 1)
     and c.active and c.telegram_chat_id is not null
   order by c.telegram_chat_id
$$;

revoke all on function public.crew_claim_invite(text, bigint), public.crew_confirm_contact(bigint, text), public.crew_unlink_chat(bigint), public.crew_evening() from public, anon, authenticated;
grant execute on function public.crew_claim_invite(text, bigint), public.crew_confirm_contact(bigint, text), public.crew_unlink_chat(bigint), public.crew_evening() to service_role;

-- 18:00 Prague: 16:00 UTC in summer, 17:00 UTC in winter; the tick sends only at 18 local time.
select cron.unschedule(jobid) from cron.job where jobname = 'telegram-crew-evening';
select cron.schedule('telegram-crew-evening', '0 16,17 * * *', $$select public.telegram_cron_tick('crew') where extract(hour from (now() at time zone 'Europe/Prague')) = 18$$);

-- Saturday is a working day (crew schedule Mon–Sat): the owner digest reports idle people and objects without crew on Saturdays too.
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
      'no_crew', case when extract(isodow from v_today) > 6 then '[]'::jsonb else coalesce((select pg_catalog.jsonb_agg(p.name order by p.name) from public.projects p
        where p.tenant_id = t.tenant_id and p.work_status = 'in_progress' and (p.requested_end_date is null or p.requested_end_date >= v_today)
          and not exists (select 1 from public.crew_assignments a where a.project_id = p.id and a.work_date = v_today)), '[]'::jsonb) end,
      'idle', case when extract(isodow from v_today) > 6 then '[]'::jsonb else coalesce((select pg_catalog.jsonb_agg(c.name order by c.name) from public.crew_members c
        where c.tenant_id = t.tenant_id and c.active and not exists (select 1 from public.crew_assignments a where a.member_id = c.id and a.work_date = v_today)), '[]'::jsonb) end
    ));
  end loop;
  return v_out;
end $$;

revoke all on function public.telegram_digest(bigint) from public, anon, authenticated;
grant execute on function public.telegram_digest(bigint) to service_role;
