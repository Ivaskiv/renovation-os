-- DEMO-03: the ДЕМО company stays out of the Telegram bot — an owner sending a photo or a receipt chooses only among real objects.
create or replace function public.telegram_file_sender(p_chat_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date; o record; c public.crew_members%rowtype;
begin
  select l.tenant_id, t.name into o from public.telegram_links l join public.tenants t on t.id = l.tenant_id
    join public.tenant_members m on m.tenant_id = l.tenant_id and m.user_id = l.user_id and m.role = 'OWNER'
    where l.chat_id = p_chat_id order by l.linked_at limit 1;
  if o.tenant_id is not null then
    return pg_catalog.jsonb_build_object('role', 'owner', 'tenant_id', o.tenant_id, 'name', o.name, 'member_id', null,
      'projects', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'name', x.name)) from (
        select p.id, p.name from public.projects p where p.tenant_id = o.tenant_id and not p.is_demo and p.work_status <> 'finished'
          and (p.estimate_status = 'approved' or p.work_status = 'in_progress')
        order by p.work_status = 'in_progress' desc, p.updated_at desc limit 8) x), '[]'::jsonb));
  end if;
  select * into c from public.crew_members where telegram_chat_id = p_chat_id and active and not is_demo order by telegram_linked_at desc nulls last limit 1;
  if c.id is null then return null; end if;
  return pg_catalog.jsonb_build_object('role', 'worker', 'tenant_id', c.tenant_id, 'name', c.name, 'member_id', c.id,
    'projects', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'name', x.name)) from (
      select p.id, p.name, min(abs(a.work_date - v_today)) d from public.crew_assignments a join public.projects p on p.id = a.project_id
        where a.member_id = c.id and not p.is_demo and a.work_date between v_today - 7 and v_today + 7 group by p.id, p.name order by d, p.name limit 8) x), '[]'::jsonb));
end $$;
revoke all on function public.telegram_file_sender(bigint) from public, anon, authenticated;
grant execute on function public.telegram_file_sender(bigint) to service_role;
