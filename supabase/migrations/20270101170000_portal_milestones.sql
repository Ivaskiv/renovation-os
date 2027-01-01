-- SCHEDULE-SC: the worker portal / «Мій графік» shows a subcontractor's milestones and deadlines (he has no shifts).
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
      where a.member_id = c.id and a.work_date between v_today and v_today + 13), '[]'::jsonb),
    /* SCHEDULE-SC: a subcontractor has no shifts — his milestones with deadlines are his schedule */
    'milestones', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', x.title, 'project', p.name, 'address', p.project_address,
        'due', x.due_date, 'price_cents', x.price_cents, 'status', x.status) order by x.due_date nulls last, x.position)
      from public.subcontract_milestones x join public.subcontracts s on s.id = x.subcontract_id join public.projects p on p.id = s.project_id
      where s.member_id = c.id and s.status in ('agreed', 'in_progress')), '[]'::jsonb))
    from public.crew_members c join public.tenants t on t.id = c.tenant_id where c.id = l.member_id and c.active);
end $$;

revoke all on function public.portal_view(text) from public, anon, authenticated;
grant execute on function public.portal_view(text) to service_role;
