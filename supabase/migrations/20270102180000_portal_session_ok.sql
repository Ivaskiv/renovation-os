-- I18N-02: the portal translates leftover words only for a person with a live session (no account needed).
create or replace function public.portal_session_ok(p_session text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.portal_sessions s join public.portal_links pl on pl.id = s.link_id
    where s.token_hash = public.portal_hash(p_session) and s.expires_at > pg_catalog.now() and pl.revoked_at is null and pl.expires_at > pg_catalog.now())
$$;
revoke all on function public.portal_session_ok(text) from public, anon, authenticated;
grant execute on function public.portal_session_ok(text) to service_role;
