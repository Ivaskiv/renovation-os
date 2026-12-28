-- VOICE-01: the owner adds a worker by voice (Telegram) or by the 🎤 button on the site.
-- One insert path for both: crew_member_insert() validates every field. Only a "younger than 18" flag is kept,
-- never an age or a birth date (data minimisation). A minor's day is capped at 8 hours (zákoník práce § 79a).

alter table public.crew_members add column if not exists under_18 boolean not null default false;
alter table public.crew_members drop constraint if exists crew_members_minor_day;
alter table public.crew_members add constraint crew_members_minor_day check (not under_18 or daily_hours_limit <= 8);

-- Bot conversation state: one unfinished command per owner chat, forgotten after 30 minutes.
create table if not exists public.telegram_drafts (
  chat_id bigint primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null,
  kind text not null check (kind = 'add_worker'),
  fields jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(fields) = 'object' and pg_catalog.length(fields::text) < 4000),
  asking text check (asking is null or asking ~ '^[a-z_0-9]{1,20}$'),
  updated_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null default pg_catalog.now() + interval '30 minutes'
);
alter table public.telegram_drafts enable row level security;
revoke all on public.telegram_drafts from public, anon, authenticated;

-- Internal: validate fields and insert. Not callable by clients directly.
create or replace function public.crew_member_insert(p_tenant_id uuid, p_fields jsonb) returns public.crew_members
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := pg_catalog.btrim(coalesce(p_fields->>'name', ''));
  v_trade text := nullif(pg_catalog.btrim(coalesce(p_fields->>'trade', '')), '');
  v_phone text := nullif(pg_catalog.btrim(coalesce(p_fields->>'phone', '')), '');
  v_rate integer; v_speed numeric; v_eng text := nullif(p_fields->>'engagement', '');
  v_minor boolean := coalesce((p_fields->>'under_18')::boolean, false);
  r public.crew_members%rowtype;
begin
  if pg_catalog.length(v_name) < 1 or pg_catalog.length(v_name) > 80 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if pg_catalog.length(coalesce(v_trade, '')) > 80 or pg_catalog.length(coalesce(v_phone, '')) > 40 then raise exception 'too_long' using errcode = '22023'; end if;
  begin
    v_rate := nullif(p_fields->>'hourly_rate_cents', '')::integer;
    v_speed := coalesce(nullif(p_fields->>'speed', '')::numeric, 1);
  exception when others then raise exception 'invalid_number' using errcode = '22023'; end;
  if v_rate is not null and (v_rate < 0 or v_rate > 1000000) then raise exception 'invalid_rate' using errcode = '22023'; end if;
  if v_speed < 0.3 or v_speed > 2 then raise exception 'invalid_speed' using errcode = '22023'; end if;
  if v_eng is not null and v_eng not in ('osvc', 'dpp', 'hpp', 'fuska') then raise exception 'invalid_engagement' using errcode = '22023'; end if;
  insert into public.crew_members (tenant_id, name, trade, phone, hourly_rate_cents, speed, engagement, under_18, daily_hours_limit)
  values (p_tenant_id, v_name, v_trade, v_phone, v_rate, pg_catalog.round(v_speed, 2), v_eng, v_minor, case when v_minor then 8 else 12 end)
  returning * into r;
  return r;
end $$;
revoke all on function public.crew_member_insert(uuid, jsonb) from public, anon, authenticated;

-- Site (🎤 card): the signed-in owner adds a worker.
create or replace function public.crew_add_member(p_tenant_id uuid, p_fields jsonb) returns public.crew_members
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.tenant_members m where m.tenant_id = p_tenant_id and m.user_id = auth.uid() and m.role = 'OWNER') then
    raise exception 'Tenant unavailable' using errcode = '42501';
  end if;
  return public.crew_member_insert(p_tenant_id, p_fields);
end $$;
revoke all on function public.crew_add_member(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.crew_add_member(uuid, jsonb) to authenticated;

-- Bot: the owner behind a chat. Only a chat linked to exactly one company by an owner may give commands.
create or replace function public.telegram_owner_of_chat(p_chat_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when pg_catalog.count(*) = 1 then pg_catalog.jsonb_build_object('tenant_id', pg_catalog.min(l.tenant_id::text), 'user_id', pg_catalog.min(l.user_id::text), 'company', pg_catalog.min(t.name)) end
  from public.telegram_links l join public.tenants t on t.id = l.tenant_id
  join public.tenant_members m on m.tenant_id = l.tenant_id and m.user_id = l.user_id and m.role = 'OWNER'
  where l.chat_id = p_chat_id
$$;

-- Bot: add the worker from the confirmed draft of this chat (fields come from the draft, not from the message).
create or replace function public.telegram_add_member(p_chat_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb := public.telegram_owner_of_chat(p_chat_id); d public.telegram_drafts%rowtype; r public.crew_members%rowtype;
begin
  if o is null then return pg_catalog.jsonb_build_object('status', 'not_owner'); end if;
  select * into d from public.telegram_drafts where chat_id = p_chat_id and expires_at > pg_catalog.now() for update;
  if not found or d.tenant_id::text <> o->>'tenant_id' or d.kind <> 'add_worker' then return pg_catalog.jsonb_build_object('status', 'no_draft'); end if;
  begin
    r := public.crew_member_insert(d.tenant_id, d.fields);
  exception when sqlstate '22023' then
    return pg_catalog.jsonb_build_object('status', 'invalid', 'reason', sqlerrm);
  end;
  delete from public.telegram_drafts where chat_id = p_chat_id;
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', r.id, 'name', r.name);
end $$;

revoke all on function public.telegram_owner_of_chat(bigint), public.telegram_add_member(bigint) from public, anon, authenticated;
grant execute on function public.telegram_owner_of_chat(bigint), public.telegram_add_member(bigint) to service_role;
grant select, insert, update, delete on public.telegram_drafts to service_role;
