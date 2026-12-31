-- BOT-WORKER-NEXT: after «Додай працівника …» the owner continues in the bot: put him on an object (today, tomorrow,
-- 5 or 10 working days) and get his invite link. Owner is checked by chat; member and object must be the owner's company.
-- A worker who already uses the bot gets his new days at once (telegram_outbox).

create or replace function public.telegram_owner_objects(p_chat_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o jsonb := public.telegram_owner_of_chat(p_chat_id);
begin
  if o is null then return pg_catalog.jsonb_build_object('status', 'not_owner'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'objects', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'name', x.name)) from (
    select p.id, p.name from public.projects p
    where p.tenant_id = (o->>'tenant_id')::uuid and p.archived_at is null and not coalesce(p.is_demo, false)
      and (p.estimate_status = 'approved' or p.work_status = 'in_progress')
    order by p.created_at desc limit 8) x), '[]'::jsonb));
end $$;

create or replace function public.telegram_owner_assign(p_chat_id bigint, p_member uuid, p_project uuid, p_span text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb := public.telegram_owner_of_chat(p_chat_id); m public.crew_members%rowtype; p public.projects%rowtype;
  v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date; v_day date; v_need int; v_added date[] := '{}'; v_busy int := 0;
  v_list text;
begin
  if o is null then return pg_catalog.jsonb_build_object('status', 'not_owner'); end if;
  select * into m from public.crew_members where id = p_member and tenant_id = (o->>'tenant_id')::uuid and active;
  select * into p from public.projects where id = p_project and tenant_id = (o->>'tenant_id')::uuid and archived_at is null;
  if m.id is null or p.id is null then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if not (p.estimate_status = 'approved' or p.work_status = 'in_progress') then return pg_catalog.jsonb_build_object('status', 'not_approved'); end if;
  if p_span = 'today' then v_day := v_today; v_need := 1;
  elsif p_span = 'tomorrow' then v_day := v_today + 1; v_need := 1;
  elsif p_span = 'week' then v_day := v_today; v_need := 5;
  elsif p_span = 'two' then v_day := v_today; v_need := 10;
  else return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  while v_need > 0 loop
    if p_span in ('today', 'tomorrow') or pg_catalog.date_part('isodow', v_day) < 6 then
      if exists (select 1 from public.crew_assignments a where a.member_id = m.id and a.work_date = v_day) then v_busy := v_busy + 1;
      else
        insert into public.crew_assignments (tenant_id, member_id, project_id, work_date) values (m.tenant_id, m.id, p.id, v_day);
        v_added := v_added || v_day;
      end if;
      v_need := v_need - 1;
    end if;
    v_day := v_day + 1;
  end loop;
  if m.telegram_chat_id is not null and pg_catalog.array_length(v_added, 1) > 0 then
    select pg_catalog.string_agg(pg_catalog.to_char(d, 'DD.MM'), ', ' order by d) into v_list from pg_catalog.unnest(v_added) d;
    insert into public.telegram_outbox (chat_id, text) values (m.telegram_chat_id,
      '📅 Вас поставили на «' || p.name || '»: ' || v_list || '.' || pg_catalog.chr(10) || 'Увесь графік — кнопка «Мій графік».');
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'member', m.name, 'project', p.name, 'added', pg_catalog.to_jsonb(v_added),
    'busy', v_busy, 'linked', m.telegram_chat_id is not null);
end $$;

create or replace function public.telegram_owner_invite(p_chat_id bigint, p_member uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb := public.telegram_owner_of_chat(p_chat_id); m public.crew_members%rowtype; v_code text;
begin
  if o is null then return pg_catalog.jsonb_build_object('status', 'not_owner'); end if;
  select * into m from public.crew_members where id = p_member and tenant_id = (o->>'tenant_id')::uuid;
  if m.id is null or not m.active then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if m.telegram_chat_id is not null then return pg_catalog.jsonb_build_object('status', 'linked', 'name', m.name); end if;
  if pg_catalog.length(coalesce(public.phone_key(m.phone), '')) < 9 then return pg_catalog.jsonb_build_object('status', 'no_phone', 'name', m.name); end if;
  delete from public.crew_invites where member_id = m.id or expires_at < pg_catalog.now();
  v_code := pg_catalog.encode(extensions.gen_random_bytes(18), 'hex');
  insert into public.crew_invites (code, tenant_id, member_id, expires_at) values (v_code, m.tenant_id, m.id, pg_catalog.now() + interval '7 days');
  return pg_catalog.jsonb_build_object('status', 'ok', 'name', m.name, 'code', v_code);
end $$;

revoke all on function public.telegram_owner_objects(bigint), public.telegram_owner_assign(bigint, uuid, uuid, text), public.telegram_owner_invite(bigint, uuid) from public, anon, authenticated;
grant execute on function public.telegram_owner_objects(bigint), public.telegram_owner_assign(bigint, uuid, uuid, text), public.telegram_owner_invite(bigint, uuid) to service_role;
