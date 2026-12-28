-- HANDOVER-02: the customer sees the protocols the owner sent and confirms them in the portal.
-- sent_at = when the owner shared the draft with the customer (drafts stay private until then).
-- Customer remarks on signing become defects of the protocol (převzato s výhradami). Everything goes to project_events.
alter table public.project_handovers add column if not exists sent_at timestamptz;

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
      'works', case when p.estimate_status in ('sent', 'approved') then coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'description', r->'description', 'quantity', r->'quantity', 'unit', r->'unit', 'rate', r->'rate', 'category', r->'category') order by n)
        from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(w.document #> '{rows,work}') = 'array' then w.document #> '{rows,work}' else '[]'::jsonb end) with ordinality as x(r, n)), '[]'::jsonb) else '[]'::jsonb end,
      'pay_to', (select pg_catalog.jsonb_build_object('legal_name', c.legal_name, 'ico', c.ico, 'bank_account', c.bank_account, 'iban', c.iban)
        from public.tenant_company_profiles c where c.tenant_id = p.tenant_id),
      'invoices', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('number', i.number, 'title', i.title, 'amount_cents', i.amount_cents,
        'issued_on', i.issued_on, 'due_on', i.due_on, 'paid_on', i.paid_on, 'status', i.status, 'variable_symbol', i.variable_symbol, 'period_month', i.period_month) order by i.issued_on, i.seq)
        from public.project_invoices i where i.project_id = p.id and i.status <> 'cancelled'), '[]'::jsonb),
      'handovers', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', h.id, 'number', h.number, 'kind', h.kind, 'status', h.status,
        'handed_on', h.handed_on, 'works', h.works, 'note', h.note, 'signed_on', h.signed_on, 'signed_by', h.signed_by, 'signed_via', h.signed_via,
        'defects', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('text', d->'text', 'due_on', d->'due_on', 'fixed_on', d->'fixed_on')) from pg_catalog.jsonb_array_elements(h.defects) d), '[]'::jsonb)) order by h.number)
        from public.project_handovers h where h.project_id = p.id and (h.status = 'signed' or h.sent_at is not null)), '[]'::jsonb))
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

revoke all on function public.portal_view(text) from public, anon, authenticated;
grant execute on function public.portal_view(text) to service_role;

create or replace function public.portal_sign_handover(p_session text, p_handover uuid, p_name text, p_comment text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; h public.project_handovers%rowtype; p public.projects%rowtype;
  v_name text := pg_catalog.left(pg_catalog.btrim(coalesce(p_name, '')), 160); v_comment text := pg_catalog.left(pg_catalog.btrim(coalesce(p_comment, '')), 300);
  v_today date := (pg_catalog.now() at time zone 'Europe/Prague')::date;
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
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
revoke all on function public.portal_sign_handover(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.portal_sign_handover(text, uuid, text, text) to service_role;
