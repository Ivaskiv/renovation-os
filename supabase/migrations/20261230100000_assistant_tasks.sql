-- DAILY-TASKS: Рулетка's «справи на сьогодні». The app computes the list (src/domain/dailyTasks.ts, one source of
-- rules) and stores a snapshot here, so the 7:00 Telegram digest can repeat it. Snoozes («завтра») live here too,
-- so the site and Telegram agree. Owners of the company only; the bot reads through telegram_tasks().
create table public.assistant_task_state (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  tasks jsonb not null default '[]' check (jsonb_typeof(tasks) = 'array' and jsonb_array_length(tasks) <= 10 and length(tasks::text) <= 8000),
  snoozed jsonb not null default '{}' check (jsonb_typeof(snoozed) = 'object' and length(snoozed::text) <= 8000),
  computed_at timestamptz not null default pg_catalog.now()
);
alter table public.assistant_task_state enable row level security;
create policy assistant_task_state_owner on public.assistant_task_state for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = assistant_task_state.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = assistant_task_state.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));
grant select, insert, update on public.assistant_task_state to authenticated;

-- For the bot: today's tasks of the chat's company, without snoozed ones and only if the snapshot is fresh (3 days).
create function public.telegram_tasks(p_chat_id bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select pg_catalog.jsonb_build_object('computed_at', s.computed_at, 'tasks', coalesce((
      select pg_catalog.jsonb_agg(t) from pg_catalog.jsonb_array_elements(s.tasks) t
       where coalesce(s.snoozed ->> (t ->> 'key'), '') <= ((pg_catalog.now() at time zone 'Europe/Prague')::date)::text), '[]'::jsonb))
      from public.telegram_links l join public.tenant_members m on m.tenant_id = l.tenant_id and m.user_id = l.user_id and m.role = 'OWNER'
      join public.assistant_task_state s on s.tenant_id = l.tenant_id
     where l.chat_id = p_chat_id and s.computed_at > pg_catalog.now() - interval '3 days' order by l.linked_at limit 1), 'null'::jsonb)
$$;
revoke all on function public.telegram_tasks(bigint) from public, anon, authenticated;
grant execute on function public.telegram_tasks(bigint) to service_role;
