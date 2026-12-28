-- FEEDBACK-01: «Відгуки» — an idea, a bug or praise from an owner (web), a customer or a worker (portal).
-- The platform admin reads everything (Кабінет → Розробник); an owner sees only their own. Max 20 per sender a day.
create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  portal_link_id uuid references public.portal_links(id) on delete set null,
  source text not null check (source in ('owner', 'customer', 'worker')),
  kind text not null check (kind in ('idea', 'bug', 'praise')),
  rating smallint check (rating is null or rating between 1 and 5),
  body text not null check (pg_catalog.length(pg_catalog.btrim(body)) between 2 and 2000),
  page text not null default '' check (pg_catalog.length(page) <= 200),
  version text not null default '' check (pg_catalog.length(version) <= 120),
  status text not null default 'new' check (status in ('new', 'done')),
  created_at timestamptz not null default pg_catalog.now(),
  check ((source = 'owner') = (user_id is not null))
);
create index if not exists app_feedback_new on public.app_feedback (status, created_at desc);

create or replace function public.app_feedback_guard() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.app_feedback f where f.created_at > pg_catalog.now() - interval '1 day'
        and ((new.user_id is not null and f.user_id = new.user_id) or (new.portal_link_id is not null and f.portal_link_id = new.portal_link_id))) >= 20 then
      raise exception 'feedback_limit' using errcode = '54000';
    end if;
  elsif new.body <> old.body or new.kind <> old.kind or new.source <> old.source or new.user_id is distinct from old.user_id or new.tenant_id is distinct from old.tenant_id then
    raise exception 'feedback_fixed' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists app_feedback_guard on public.app_feedback;
create trigger app_feedback_guard before insert or update on public.app_feedback for each row execute function public.app_feedback_guard();

alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from public, anon, authenticated;
grant select, insert, update on public.app_feedback to authenticated;
drop policy if exists app_feedback_insert on public.app_feedback;
drop policy if exists app_feedback_read on public.app_feedback;
drop policy if exists app_feedback_admin on public.app_feedback;
create policy app_feedback_insert on public.app_feedback for insert to authenticated with check (
  source = 'owner' and user_id = (select auth.uid()) and portal_link_id is null and status = 'new'
  and (tenant_id is null or exists (select 1 from public.tenant_members m where m.tenant_id = app_feedback.tenant_id and m.user_id = (select auth.uid()))));
create policy app_feedback_read on public.app_feedback for select to authenticated using (user_id = (select auth.uid()) or public.is_platform_admin());
create policy app_feedback_admin on public.app_feedback for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

/* Portal: customers and workers have no account; the session decides who they are. */
create or replace function public.portal_feedback(p_session text, p_kind text, p_rating integer, p_body text, p_page text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; v_body text := pg_catalog.left(pg_catalog.btrim(coalesce(p_body, '')), 2000);
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if p_kind not in ('idea', 'bug', 'praise') or (p_rating is not null and p_rating not between 1 and 5) then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  if pg_catalog.length(v_body) < 2 then return pg_catalog.jsonb_build_object('status', 'text_required'); end if;
  begin
    insert into public.app_feedback (tenant_id, portal_link_id, source, kind, rating, body, page)
      values (l.tenant_id, l.id, case when l.kind = 'customer' then 'customer' else 'worker' end, p_kind, p_rating, v_body, pg_catalog.left(coalesce(p_page, ''), 200));
  exception when sqlstate '54000' then return pg_catalog.jsonb_build_object('status', 'limit'); end;
  return pg_catalog.jsonb_build_object('status', 'ok');
end $$;
revoke all on function public.portal_feedback(text, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.portal_feedback(text, text, integer, text, text) to service_role;

/* Admin list with the company name (the admin is not a member of other companies). */
create or replace function public.list_app_feedback() returns table (id uuid, company text, source text, kind text, rating smallint, body text, page text, version text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return query select f.id, t.name, f.source, f.kind, f.rating, f.body, f.page, f.version, f.status, f.created_at
    from public.app_feedback f left join public.tenants t on t.id = f.tenant_id order by f.status = 'new' desc, f.created_at desc limit 300;
end $$;
revoke all on function public.list_app_feedback() from public, anon;
grant execute on function public.list_app_feedback() to authenticated;
