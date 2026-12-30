-- ROLES-01: the owner sees the app with the eyes of a worker or a customer from his own account — no link, no phone digits.
-- A preview session lives 1 hour, never extends itself, and cannot change anything (decide / sign / feedback refuse it).
alter table public.portal_links add column if not exists preview boolean not null default false;

create or replace function public.owner_portal_preview(p_kind text, p_target uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_tenant uuid; v_link uuid; v_session text;
begin
  if p_kind = 'customer' then select p.tenant_id into v_tenant from public.projects p where p.id = p_target;
  elsif p_kind = 'worker' then select c.tenant_id into v_tenant from public.crew_members c where c.id = p_target;
  else raise exception 'Invalid link kind' using errcode = '22023'; end if;
  if v_user is null or v_tenant is null or not exists (select 1 from public.tenant_members m
    where m.tenant_id = v_tenant and m.user_id = v_user and m.role = 'OWNER') then
    raise exception 'Target unavailable' using errcode = '42501';
  end if;
  delete from public.portal_sessions s using public.portal_links pl where s.link_id = pl.id and pl.preview and pl.created_at < pg_catalog.now() - interval '1 day';
  delete from public.portal_links where preview and created_at < pg_catalog.now() - interval '1 day';
  insert into public.portal_links (tenant_id, kind, project_id, member_id, token_hash, created_by, expires_at, preview)
    values (v_tenant, p_kind, case when p_kind = 'customer' then p_target end, case when p_kind = 'worker' then p_target end,
      public.portal_hash(pg_catalog.encode(extensions.gen_random_bytes(24), 'hex')), v_user, pg_catalog.now() + interval '1 hour', true)
    returning id into v_link;
  v_session := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.portal_sessions (token_hash, link_id, expires_at) values (public.portal_hash(v_session), v_link, pg_catalog.now() + interval '1 hour');
  return v_session;
end $$;
revoke all on function public.owner_portal_preview(text, uuid) from public, anon;
grant execute on function public.owner_portal_preview(text, uuid) to authenticated;

-- A preview session does not stretch to 90 days.
create or replace function public.portal_session_link(p_session text) returns public.portal_links
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype;
begin
  update public.portal_sessions s set last_seen_at = pg_catalog.now(), expires_at = greatest(s.expires_at, pg_catalog.now() + interval '90 days')
    where s.token_hash = public.portal_hash(p_session) and s.expires_at > pg_catalog.now()
      and not exists (select 1 from public.portal_links pl where pl.id = s.link_id and pl.preview);
  select pl.* into l from public.portal_sessions s join public.portal_links pl on pl.id = s.link_id
    where s.token_hash = public.portal_hash(p_session) and s.expires_at > pg_catalog.now() and pl.revoked_at is null and pl.expires_at > pg_catalog.now();
  return l;
end $$;

-- Preview is look-only.
create or replace function public.portal_decide(p_session text, p_decision text, p_comment text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; p public.projects%rowtype; v_price bigint; v_comment text := left(btrim(coalesce(p_comment, '')), 1000);
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if l.preview then return pg_catalog.jsonb_build_object('status', 'preview'); end if;
  if l.kind <> 'customer' or p_decision not in ('approve', 'reject') then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  if p_decision = 'reject' and v_comment = '' then return pg_catalog.jsonb_build_object('status', 'comment_required'); end if;
  select * into p from public.projects where id = l.project_id for update;
  if p.estimate_status <> 'sent' then return pg_catalog.jsonb_build_object('status', 'not_waiting', 'estimate_status', p.estimate_status); end if;
  v_price := public.project_contract_cents(p.id);
  update public.projects set estimate_status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
    estimate_approved_at = case when p_decision = 'approve' then pg_catalog.now() end,
    lifecycle_revision = lifecycle_revision + 1, updated_at = pg_catalog.now()
  where id = p.id;
  insert into public.project_events (tenant_id, project_id, kind, payload, created_by)
    values (p.tenant_id, p.id, 'lifecycle.' || p_decision, pg_catalog.jsonb_build_object('name', p.name, 'version', p.estimate_version,
      'price_cents', v_price, 'by', 'customer', 'comment', nullif(v_comment, '')), null);
  return pg_catalog.jsonb_build_object('status', 'ok', 'estimate_status', case when p_decision = 'approve' then 'approved' else 'rejected' end);
end $$;

create or replace function public.portal_feedback(p_session text, p_kind text, p_rating integer, p_body text, p_page text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; v_body text := pg_catalog.left(pg_catalog.btrim(coalesce(p_body, '')), 2000);
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if l.preview then return pg_catalog.jsonb_build_object('status', 'preview'); end if;
  if p_kind not in ('idea', 'bug', 'praise') or (p_rating is not null and p_rating not between 1 and 5) then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  if pg_catalog.length(v_body) < 2 then return pg_catalog.jsonb_build_object('status', 'text_required'); end if;
  begin
    insert into public.app_feedback (tenant_id, portal_link_id, source, kind, rating, body, page)
      values (l.tenant_id, l.id, case when l.kind = 'customer' then 'customer' else 'worker' end, p_kind, p_rating, v_body, pg_catalog.left(coalesce(p_page, ''), 200));
  exception when sqlstate '54000' then return pg_catalog.jsonb_build_object('status', 'limit'); end;
  return pg_catalog.jsonb_build_object('status', 'ok');
end $$;

create or replace function public.portal_sign_handover(p_session text, p_handover uuid, p_name text, p_comment text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; h public.project_handovers%rowtype; p public.projects%rowtype;
  v_name text := pg_catalog.left(pg_catalog.btrim(coalesce(p_name, '')), 160); v_comment text := pg_catalog.left(pg_catalog.btrim(coalesce(p_comment, '')), 300);
  v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date;
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if l.preview then return pg_catalog.jsonb_build_object('status', 'preview'); end if;
  if l.kind <> 'customer' then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  if pg_catalog.length(v_name) < 2 then return pg_catalog.jsonb_build_object('status', 'name_required'); end if;
  select * into h from public.project_handovers where id = p_handover and project_id = l.project_id for update;
  if not found or h.sent_at is null then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  if h.status = 'signed' then return pg_catalog.jsonb_build_object('status', 'already_signed'); end if;
  select * into p from public.projects where id = l.project_id;
  update public.project_handovers set
    defects = case when v_comment = '' then defects else defects || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'id', pg_catalog.left(pg_catalog.md5(pg_catalog.random()::text), 8), 'text', v_comment, 'due_on', null, 'fixed_on', null, 'by', 'customer')) end,
    status = 'signed', signed_on = v_today, signed_by = v_name, signed_via = 'portal'
  where id = h.id;
  insert into public.project_events (tenant_id, project_id, kind, payload, created_by)
    values (h.tenant_id, h.project_id, 'handover.signed', pg_catalog.jsonb_build_object('name', p.name, 'number', h.number, 'by', v_name,
      'comment', nullif(v_comment, '')), null);
  return pg_catalog.jsonb_build_object('status', 'ok');
end $$;
