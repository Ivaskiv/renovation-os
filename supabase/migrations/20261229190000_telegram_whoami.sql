-- BOT-WELCOME: who is writing to the bot — owner, worker or a stranger — so /start can greet by role.
-- Service role only (the bot). Demo workers never count. Worker: the next shift from today.
create or replace function public.telegram_whoami(p_chat_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date; o record; c public.crew_members%rowtype; s record;
begin
  select l.tenant_id, t.name into o from public.telegram_links l join public.tenants t on t.id = l.tenant_id
    join public.tenant_members m on m.tenant_id = l.tenant_id and m.user_id = l.user_id and m.role = 'OWNER'
    where l.chat_id = p_chat_id order by l.linked_at limit 1;
  if o.tenant_id is not null then
    return pg_catalog.jsonb_build_object('role', 'owner', 'company', o.name,
      'active', (select count(*) from public.projects p where p.tenant_id = o.tenant_id and not p.is_demo and p.archived_at is null and p.work_status = 'in_progress'));
  end if;
  select * into c from public.crew_members where telegram_chat_id = p_chat_id and active and not is_demo order by telegram_linked_at desc nulls last limit 1;
  if c.id is null then return null; end if;
  select a.work_date, p.name, p.project_address into s from public.crew_assignments a join public.projects p on p.id = a.project_id
    where a.member_id = c.id and not p.is_demo and a.work_date >= v_today order by a.work_date, p.name limit 1;
  return pg_catalog.jsonb_build_object('role', 'worker', 'name', pg_catalog.split_part(c.name, ' ', 1),
    'company', (select t.name from public.tenants t where t.id = c.tenant_id), 'today', v_today,
    'next', case when s.work_date is null then null else pg_catalog.jsonb_build_object('date', s.work_date, 'project', s.name, 'address', s.project_address) end);
end $$;
revoke all on function public.telegram_whoami(bigint) from public, anon, authenticated;
grant execute on function public.telegram_whoami(bigint) to service_role;
