-- FILES-02: photos and receipts sent to the bot by the owner or a linked worker.
-- The bot asks "receipt or photo?" and "which object?"; the file is stored in project-files by the function (service role),
-- then telegram_save_file checks again that this chat may use that object and records it. Receipts stay unconfirmed
-- until the owner confirms them on the web; a worker's receipt notifies the owner (project_events).
create table if not exists public.telegram_file_drafts (
  chat_id bigint primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  fields jsonb not null check (pg_catalog.jsonb_typeof(fields) = 'object' and pg_catalog.length(fields::text) < 4000),
  expires_at timestamptz not null
);
alter table public.telegram_file_drafts enable row level security;
revoke all on public.telegram_file_drafts from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_file_drafts to service_role;

/* Who is writing and which objects they may attach files to (at most 8, the most relevant first). */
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
        select p.id, p.name from public.projects p where p.tenant_id = o.tenant_id and p.work_status <> 'finished'
          and (p.estimate_status = 'approved' or p.work_status = 'in_progress')
        order by p.is_demo, p.work_status = 'in_progress' desc, p.updated_at desc limit 8) x), '[]'::jsonb));
  end if;
  select * into c from public.crew_members where telegram_chat_id = p_chat_id and active order by telegram_linked_at desc nulls last limit 1;
  if c.id is null then return null; end if;
  return pg_catalog.jsonb_build_object('role', 'worker', 'tenant_id', c.tenant_id, 'name', c.name, 'member_id', c.id,
    'projects', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'name', x.name)) from (
      select p.id, p.name, min(abs(a.work_date - v_today)) d from public.crew_assignments a join public.projects p on p.id = a.project_id
        where a.member_id = c.id and a.work_date between v_today - 7 and v_today + 7 group by p.id, p.name order by d, p.name limit 8) x), '[]'::jsonb));
end $$;

/* Record a file already uploaded by the bot. Re-checks the sender and the object; the path must sit in that object's folder. */
create or replace function public.telegram_save_file(p_chat_id bigint, p_project uuid, p_kind text, p_path text, p_caption text,
  p_amount_cents bigint, p_vendor text, p_date date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s jsonb := public.telegram_file_sender(p_chat_id); v_tenant uuid; v_member uuid; v_id uuid; p public.projects%rowtype;
begin
  if s is null then return pg_catalog.jsonb_build_object('status', 'not_linked'); end if;
  v_tenant := (s->>'tenant_id')::uuid; v_member := nullif(s->>'member_id', '')::uuid;
  if p_kind not in ('photo', 'receipt') or not exists (select 1 from pg_catalog.jsonb_array_elements(s->'projects') e where e->>'id' = p_project::text) then
    return pg_catalog.jsonb_build_object('status', 'invalid');
  end if;
  if p_path not like v_tenant::text || '/' || p_project::text || '/%' then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  select * into p from public.projects where id = p_project;
  insert into public.project_files (tenant_id, project_id, kind, path, caption, amount_cents, vendor, receipt_date, source, member_id)
    values (v_tenant, p_project, p_kind, p_path, pg_catalog.left(coalesce(p_caption, ''), 300),
      case when p_kind = 'receipt' and p_amount_cents between 0 and 100000000000 then p_amount_cents end,
      case when p_kind = 'receipt' then nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_vendor, '')), 160), '') end,
      case when p_kind = 'receipt' and p_date between (pg_catalog.now() at time zone 'Europe/Prague')::date - 400 and (pg_catalog.now() at time zone 'Europe/Prague')::date + 1 then p_date end,
      'telegram', v_member)
    returning id into v_id;
  if v_member is not null and p_kind = 'receipt' then
    insert into public.project_events (tenant_id, project_id, kind, payload, created_by)
      values (v_tenant, p_project, 'receipt.added', pg_catalog.jsonb_build_object('name', p.name, 'by', s->>'name', 'amount_cents', p_amount_cents, 'vendor', nullif(p_vendor, '')), null);
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', v_id, 'project', p.name);
end $$;

revoke all on function public.telegram_file_sender(bigint), public.telegram_save_file(bigint, uuid, text, text, text, bigint, text, date) from public, anon, authenticated;
grant execute on function public.telegram_file_sender(bigint), public.telegram_save_file(bigint, uuid, text, text, text, bigint, text, date) to service_role;
