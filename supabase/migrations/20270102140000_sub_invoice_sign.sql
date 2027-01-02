-- SUB-INVOICE-PDF: the subcontractor's invoice is a real document. The system builds the Czech faktura from the contract
-- (supplier = the OSVČ with his IČO, address, account; buyer = the company profile; the accepted stage; the amount),
-- he reads the PDF and signs it (simple electronic signature: who, when, SHA-256 of the exact content). Only a signed
-- invoice reaches the owner. The snapshot in «data» is what was signed and is never changed afterwards.
alter table public.crew_members add column if not exists ico text check (ico is null or ico ~ '^\d{8}$');
alter table public.crew_members add column if not exists address text check (address is null or char_length(address) <= 200);
alter table public.subcontract_invoices add column if not exists data jsonb;
alter table public.subcontract_invoices add column if not exists signed_at timestamptz;
alter table public.subcontract_invoices add column if not exists signed_by text;
alter table public.subcontract_invoices add column if not exists doc_hash text;
alter table public.subcontract_invoices drop constraint if exists subcontract_invoices_status_check;
alter table public.subcontract_invoices add constraint subcontract_invoices_status_check check (status in ('draft', 'received', 'approved', 'paid', 'rejected'));

-- the content to sign, built from today's data (canonical: keys sorted by jsonb)
create or replace function public.sc_invoice_doc(p_invoice uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'number', i.number, 'issued', i.issued_on, 'due', i.due_on, 'amount_cents', i.amount_cents, 'currency', 'CZK',
    'vs', pg_catalog.regexp_replace(i.number, '\D', '', 'g'),
    'item', case when i.kind = 'advance' then 'Záloha na dílo' else coalesce(x.title, 'Dílo') end || ' — ' || p.name,
    'project', p.name, 'address', p.project_address,
    'supplier', pg_catalog.jsonb_build_object('name', c.name, 'ico', c.ico, 'address', c.address, 'bank', c.bank_account, 'vat', 'Není plátce DPH'),
    'buyer', pg_catalog.jsonb_build_object('name', coalesce(t.legal_name, tn.name), 'ico', t.ico, 'dic', t.dic,
      'address', pg_catalog.concat_ws(', ', t.street_address, pg_catalog.concat_ws(' ', t.postal_code, t.city))))
  from public.subcontract_invoices i join public.subcontracts s on s.id = i.subcontract_id join public.projects p on p.id = s.project_id
  join public.crew_members c on c.id = s.member_id join public.tenants tn on tn.id = i.tenant_id
  left join public.tenant_company_profiles t on t.tenant_id = i.tenant_id
  left join public.subcontract_milestones x on x.id = i.milestone_id
  where i.id = p_invoice
$$;

-- the bot (and the page) now create a DRAFT: the subcontractor signs it before the owner sees it
do $do$ declare d text; begin
  d := pg_get_functiondef('public.telegram_sc_invoice(bigint,uuid,text,uuid,text)'::regprocedure);
  if position('''draft''' in d) = 0 then
    d := replace(d, $x$insert into public.subcontract_invoices (tenant_id, subcontract_id, milestone_id, kind, number, amount_cents, issued_on, due_on)
    values (s.tenant_id, s.id, case when p_kind = 'milestone' then p_milestone end, p_kind, pg_catalog.btrim(p_number), v_amount, v_today, v_today + 14) returning * into r;$x$,
      $x$insert into public.subcontract_invoices (tenant_id, subcontract_id, milestone_id, kind, number, amount_cents, issued_on, due_on, status)
    values (s.tenant_id, s.id, case when p_kind = 'milestone' then p_milestone end, p_kind, pg_catalog.btrim(p_number), v_amount, v_today, v_today + 14, 'draft') returning * into r;
  return pg_catalog.jsonb_build_object('status', 'ok', 'amount', v_amount, 'due', r.due_on, 'number', r.number, 'draft', true);$x$);
    if position('''draft''' in d) = 0 then raise exception 'telegram_sc_invoice: insert not found'; end if;
    execute d;
  end if;
end $do$;

-- sign (the subcontractor) and profile (his IČO, address, account), from his page
create or replace function public.portal_sc_sign(p_session text, p_invoice uuid, p_ico text, p_address text, p_bank text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.portal_links%rowtype; i public.subcontract_invoices%rowtype; s public.subcontracts%rowtype; c public.crew_members%rowtype; v_doc jsonb; v_hash text; v_what text;
begin
  l := public.portal_session_link(p_session);
  if l.id is null then return pg_catalog.jsonb_build_object('status', 'expired'); end if;
  if l.preview then return pg_catalog.jsonb_build_object('status', 'preview'); end if;
  if l.kind <> 'worker' or l.member_id is null then return pg_catalog.jsonb_build_object('status', 'invalid'); end if;
  select * into i from public.subcontract_invoices where id = p_invoice for update;
  select * into s from public.subcontracts where id = i.subcontract_id;
  if i.id is null or s.member_id <> l.member_id then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  if i.status <> 'draft' then return pg_catalog.jsonb_build_object('status', 'already'); end if;
  if p_ico is not null and pg_catalog.btrim(p_ico) <> '' and pg_catalog.btrim(p_ico) !~ '^\d{8}$' then return pg_catalog.jsonb_build_object('status', 'bad_ico'); end if;
  update public.crew_members set ico = coalesce(nullif(pg_catalog.btrim(p_ico), ''), ico), address = coalesce(nullif(left(pg_catalog.btrim(p_address), 200), ''), address),
    bank_account = coalesce(nullif(left(pg_catalog.btrim(p_bank), 60), ''), bank_account) where id = l.member_id returning * into c;
  if c.ico is null or c.address is null or c.bank_account is null then return pg_catalog.jsonb_build_object('status', 'need_profile'); end if;
  v_doc := public.sc_invoice_doc(i.id);
  v_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_doc::text, 'UTF8')), 'hex');
  update public.subcontract_invoices set data = v_doc, signed_at = pg_catalog.now(), signed_by = c.name, doc_hash = v_hash, status = 'received' where id = i.id;
  select coalesce(public.sc_ms_ua(x.title), 'аванс') into v_what from public.subcontract_milestones x where x.id = i.milestone_id;
  perform public.telegram_sc_notify_owners(i.tenant_id, '🧾 ' || c.name || ': фактура № ' || i.number || ' на ' || public.sc_kc(i.amount_cents) || ' — ' || coalesce(v_what, 'аванс')
    || E'\n✍️ Підписано ' || pg_catalog.to_char(pg_catalog.now() at time zone 'Europe/Prague', 'DD.MM.YYYY HH24:MI') || '. Сплатити до ' || pg_catalog.to_char(i.due_on, 'DD.MM.YYYY') || E'.\nPDF — у застосунку: «Гроші → Фактури → Від підрядників».',
    pg_catalog.jsonb_build_object('inline_keyboard', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('text', '✅ До оплати', 'callback_data', 'o:ia:' || i.id)))));
  return pg_catalog.jsonb_build_object('status', 'ok', 'hash', v_hash);
end $$;
revoke all on function public.portal_sc_sign(text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.portal_sc_sign(text, uuid, text, text, text) to service_role;
revoke all on function public.sc_invoice_doc(uuid) from public, anon, authenticated;

-- the worker view: his invoices with the document (draft: built now; signed: the signed snapshot) and his profile
do $do$ declare d text; begin
  d := pg_get_functiondef('public.portal_view(text)'::regprocedure);
  if position('''invoices''' in d) = 0 or position('''profile''' in d) = 0 then
    d := replace(d, $x$'requests', coalesce($x$, $x$'profile', pg_catalog.jsonb_build_object('ico', c.ico, 'address', c.address, 'bank', c.bank_account),
    'invoices', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', i.id, 'number', i.number, 'amount_cents', i.amount_cents, 'status', i.status,
        'signed_at', i.signed_at, 'hash', i.doc_hash, 'doc', coalesce(i.data, public.sc_invoice_doc(i.id))) order by i.created_at desc)
      from public.subcontract_invoices i join public.subcontracts s on s.id = i.subcontract_id where s.member_id = c.id), '[]'::jsonb),
    'requests', coalesce($x$);
    execute d;
  end if;
end $do$;

-- the owner's list «Від підрядників» (signed or recorded invoices of his company, with the document)
create or replace function public.owner_sc_invoices() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', i.id, 'number', i.number, 'amount_cents', i.amount_cents, 'status', i.status,
      'issued', i.issued_on, 'due', i.due_on, 'paid_at', i.paid_at, 'signed_at', i.signed_at, 'signed_by', i.signed_by, 'hash', i.doc_hash,
      'who', c.name, 'project', p.name, 'project_id', p.id, 'doc', coalesce(i.data, public.sc_invoice_doc(i.id))) order by i.created_at desc), '[]'::jsonb)
  from public.subcontract_invoices i join public.subcontracts s on s.id = i.subcontract_id join public.projects p on p.id = s.project_id
  join public.crew_members c on c.id = s.member_id
  where i.tenant_id = public.sc_owner_tenant(null) and i.status <> 'draft'
$$;
revoke all on function public.owner_sc_invoices() from public, anon;
grant execute on function public.owner_sc_invoices() to authenticated;

-- after the number the subcontractor is told to read and sign the PDF
do $do$ declare d text; begin
  d := pg_get_functiondef('public.telegram_sc_invoice(bigint,uuid,text,uuid,text)'::regprocedure);
  if position('підпишіть фактуру' in d) = 0 then
    d := replace(d, $x$  return pg_catalog.jsonb_build_object('status', 'ok', 'amount', v_amount, 'due', r.due_on, 'number', r.number, 'draft', true);$x$,
      $x$  perform public.sc_tell_sub(s.id, '✍️ Фактуру № ' || r.number || ' підготовлено. Перевірте PDF і підпишіть: «📱 Застосунок» → «Мої фактури». Власник побачить її лише після вашого підпису.', null);
  return pg_catalog.jsonb_build_object('status', 'ok', 'amount', v_amount, 'due', r.due_on, 'number', r.number, 'draft', true);$x$);
    execute d;
  end if;
end $do$;
