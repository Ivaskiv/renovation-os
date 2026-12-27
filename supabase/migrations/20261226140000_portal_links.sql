-- P7: portal for customers and workers without accounts. The owner creates a link; the person opens it and types
-- the last 4 digits of their phone; the device keeps a session for 90 days. Only hashes of tokens are stored.
-- All reads go through the portal edge function (service role) and the functions below, which return only
-- what that person may see: a customer sees their object's estimate (works, no costs or margin) and invoices;
-- a worker sees only their own schedule. 5 wrong attempts lock a link for 15 minutes.

create table if not exists public.portal_links (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  kind text not null check (kind in ('customer', 'worker')),
  project_id uuid references public.projects(id) on delete cascade,
  member_id uuid,
  token_hash text not null unique,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check ((kind = 'customer' and project_id is not null and member_id is null) or (kind = 'worker' and member_id is not null and project_id is null)),
  foreign key (tenant_id, member_id) references public.crew_members (tenant_id, id) on delete cascade
);
create index if not exists portal_links_project on public.portal_links (project_id) where revoked_at is null;
create index if not exists portal_links_member on public.portal_links (member_id) where revoked_at is null;
create table if not exists public.portal_sessions (
  token_hash text primary key,
  link_id uuid not null references public.portal_links(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now()
);
create table if not exists public.portal_attempts (
  id bigint generated always as identity primary key,
  link_id uuid not null references public.portal_links(id) on delete cascade,
  ok boolean not null,
  at timestamptz not null default now()
);
create index if not exists portal_attempts_recent on public.portal_attempts (link_id, at);
alter table public.portal_links enable row level security;
alter table public.portal_sessions enable row level security;
alter table public.portal_attempts enable row level security;
revoke all on public.portal_links, public.portal_sessions, public.portal_attempts from public, anon, authenticated;
-- The owner sees their links (never the hash) to show status and revoke.
grant select (id, tenant_id, kind, project_id, member_id, created_at, expires_at, revoked_at) on public.portal_links to authenticated;
drop policy if exists portal_links_owner_read on public.portal_links;
create policy portal_links_owner_read on public.portal_links for select to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = portal_links.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));

create or replace function public.portal_hash(p text) returns text
language sql immutable set search_path = '' as $$ select pg_catalog.encode(extensions.digest(coalesce(p, ''), 'sha256'), 'hex') $$;
revoke all on function public.portal_hash(text) from public, anon, authenticated;

-- Owner: a new link (older active links of the same person are revoked). Returns the raw token once.
create or replace function public.create_portal_link(p_kind text, p_target uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_tenant uuid; v_phone text; v_token text;
begin
  if p_kind = 'customer' then
    select p.tenant_id, p.customer_contact into v_tenant, v_phone from public.projects p where p.id = p_target;
  elsif p_kind = 'worker' then
    select c.tenant_id, c.phone into v_tenant, v_phone from public.crew_members c where c.id = p_target and c.active;
  else
    raise exception 'Invalid link kind' using errcode = '22023';
  end if;
  if v_user is null or v_tenant is null or not exists (select 1 from public.tenant_members m
    where m.tenant_id = v_tenant and m.user_id = v_user and m.role = 'OWNER') then
    raise exception 'Target unavailable' using errcode = '42501';
  end if;
  if length(coalesce(public.phone_key(v_phone), '')) < 9 then
    raise exception 'no_phone' using errcode = '22023';
  end if;
  update public.portal_links set revoked_at = pg_catalog.now()
    where revoked_at is null and ((p_kind = 'customer' and project_id = p_target) or (p_kind = 'worker' and member_id = p_target));
  v_token := pg_catalog.encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.portal_links (tenant_id, kind, project_id, member_id, token_hash, created_by, expires_at)
    values (v_tenant, p_kind, case when p_kind = 'customer' then p_target end, case when p_kind = 'worker' then p_target end,
      public.portal_hash(v_token), v_user, pg_catalog.now() + case when p_kind = 'customer' then interval '24 months' else interval '12 months' end);
  return v_token;
end $$;
revoke all on function public.create_portal_link(text, uuid) from public, anon, authenticated;
grant execute on function public.create_portal_link(text, uuid) to authenticated;

create or replace function public.revoke_portal_link(p_link_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.portal_links l set revoked_at = coalesce(l.revoked_at, pg_catalog.now()) where l.id = p_link_id
    and exists (select 1 from public.tenant_members m where m.tenant_id = l.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER');
  delete from public.portal_sessions s using public.portal_links l where s.link_id = l.id and l.id = p_link_id and l.revoked_at is not null;
end $$;
revoke all on function public.revoke_portal_link(uuid) from public, anon, authenticated;
grant execute on function public.revoke_portal_link(uuid) to authenticated;

-- Current phone of the person behind a link (owner may have corrected it after creating the link).
create or replace function public.portal_link_phone(l public.portal_links) returns text
language sql stable set search_path = '' as $$
  select case when l.kind = 'customer' then (select p.customer_contact from public.projects p where p.id = l.project_id)
              else (select c.phone from public.crew_members c where c.id = l.member_id and c.active) end
$$;
revoke all on function public.portal_link_phone(public.portal_links) from public, anon, authenticated;

-- Portal: log in with the link token and the last 4 digits. Same answer for unknown and revoked links.
create or replace function public.portal_login(p_token text, p_digits text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; v_fail integer; v_session text; v_key text;
begin
  select * into l from public.portal_links where token_hash = public.portal_hash(p_token) for update;
  if not found or l.revoked_at is not null or l.expires_at < pg_catalog.now() then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  select count(*) into v_fail from public.portal_attempts a where a.link_id = l.id and not a.ok and a.at > pg_catalog.now() - interval '15 minutes';
  if v_fail >= 5 then return pg_catalog.jsonb_build_object('status', 'locked'); end if;
  v_key := public.phone_key(public.portal_link_phone(l));
  if p_digits !~ '^\d{4}$' or v_key is null or right(v_key, 4) <> p_digits then
    insert into public.portal_attempts (link_id, ok) values (l.id, false);
    return pg_catalog.jsonb_build_object('status', case when v_fail + 1 >= 5 then 'locked' else 'wrong' end, 'left', greatest(0, 4 - v_fail));
  end if;
  insert into public.portal_attempts (link_id, ok) values (l.id, true);
  delete from public.portal_attempts a where a.link_id = l.id and a.at < pg_catalog.now() - interval '30 days';
  v_session := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.portal_sessions (token_hash, link_id, expires_at) values (public.portal_hash(v_session), l.id, pg_catalog.now() + interval '90 days');
  return pg_catalog.jsonb_build_object('status', 'ok', 'session', v_session, 'kind', l.kind);
end $$;

-- Portal: the link behind a live session (sliding 90 days), or nothing.
create or replace function public.portal_session_link(p_session text) returns public.portal_links
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype;
begin
  update public.portal_sessions s set last_seen_at = pg_catalog.now(), expires_at = greatest(s.expires_at, pg_catalog.now() + interval '90 days')
    where s.token_hash = public.portal_hash(p_session) and s.expires_at > pg_catalog.now();
  select pl.* into l from public.portal_sessions s join public.portal_links pl on pl.id = s.link_id
    where s.token_hash = public.portal_hash(p_session) and s.expires_at > pg_catalog.now() and pl.revoked_at is null and pl.expires_at > pg_catalog.now();
  return l;
end $$;

-- Portal: what the person may see. Customer: object, estimate works (no costs), status, invoices. Worker: own schedule.
create or replace function public.portal_view(p_session text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date;
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if l.kind = 'customer' then
    return (select pg_catalog.jsonb_build_object('status', 'ok', 'kind', 'customer', 'company', t.name,
      'project', pg_catalog.jsonb_build_object('name', p.name, 'address', p.project_address, 'estimate_status', p.estimate_status,
        'estimate_version', p.estimate_version, 'sent_at', p.estimate_sent_at, 'approved_at', p.estimate_approved_at,
        'work_status', p.work_status, 'started_at', p.work_started_at, 'finished_at', p.work_finished_at,
        'price_cents', case when p.estimate_status in ('sent', 'approved') then public.project_contract_cents(p.id) end),
      'tax_mode', w.document->>'taxMode',
      'works', case when p.estimate_status in ('sent', 'approved') then coalesce(w.document #> '{rows,work}', '[]'::jsonb) else '[]'::jsonb end,
      'invoices', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('number', i.number, 'title', i.title, 'amount_cents', i.amount_cents,
        'issued_on', i.issued_on, 'due_on', i.due_on, 'paid_on', i.paid_on, 'status', i.status, 'variable_symbol', i.variable_symbol) order by i.issued_on, i.seq)
        from public.project_invoices i where i.project_id = p.id and i.status <> 'cancelled'), '[]'::jsonb))
      from public.projects p join public.tenants t on t.id = p.tenant_id
      left join public.project_working_estimates w on w.project_id = p.id and w.tenant_id = p.tenant_id
      where p.id = l.project_id);
  end if;
  return (select pg_catalog.jsonb_build_object('status', 'ok', 'kind', 'worker', 'company', t.name, 'name', split_part(c.name, ' ', 1),
    'days', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date', a.work_date, 'project', p.name, 'address', p.project_address, 'note', a.note) order by a.work_date)
      from public.crew_assignments a join public.projects p on p.id = a.project_id
      where a.member_id = c.id and a.work_date between v_today and v_today + 13), '[]'::jsonb))
    from public.crew_members c join public.tenants t on t.id = c.tenant_id where c.id = l.member_id and c.active);
end $$;

-- Portal: the customer approves the sent estimate or asks for changes (comment up to 1000 characters).
create or replace function public.portal_decide(p_session text, p_decision text, p_comment text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; p public.projects%rowtype; v_price bigint; v_comment text := left(btrim(coalesce(p_comment, '')), 1000);
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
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

revoke all on function public.portal_link_phone(public.portal_links), public.portal_login(text, text), public.portal_session_link(text), public.portal_view(text), public.portal_decide(text, text, text) from public, anon, authenticated;
grant execute on function public.portal_login(text, text), public.portal_view(text), public.portal_decide(text, text, text) to service_role;
