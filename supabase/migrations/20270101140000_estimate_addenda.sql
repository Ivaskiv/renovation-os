-- ADDENDA-01: changes found during the work (vícepráce / méněpráce) never change the approved estimate; each one is a
-- numbered addendum D1, D2… of the object with its own rows, customer price, material cost and — if a subcontractor
-- does it — his price. Approved addenda raise the contract total (so invoices can include them) and, for a
-- subcontractor, add a milestone and raise his contract price. Numbers are per object and never reused.

create table if not exists public.estimate_addenda (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  number integer not null,
  title text not null check (length(title) between 1 and 160),
  reason text not null default 'other' check (reason in ('hidden_defect', 'customer_request', 'regulation', 'other')),
  rows jsonb not null default '[]'::jsonb,
  customer_cents bigint not null default 0 check (customer_cents between -100000000000 and 100000000000),  -- < 0: méněpráce
  cost_cents bigint not null default 0 check (cost_cents >= 0),
  sub_cents bigint not null default 0 check (sub_cents >= 0),
  subcontract_id uuid references public.subcontracts(id) on delete set null,
  proposed_by_member uuid references public.crew_members(id) on delete set null,
  photos jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'sent', 'approved', 'rejected', 'cancelled')),
  invoice_id uuid references public.project_invoices(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (project_id, number)
);
create index if not exists estimate_addenda_project on public.estimate_addenda (tenant_id, project_id);

-- D-number: next free number of the object, under a lock so two addenda never get the same one
create or replace function public.addendum_number() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from projects p where p.id = new.project_id and p.tenant_id = new.tenant_id) then
    raise exception 'addendum_tenant' using errcode = '42501';
  end if;
  if new.subcontract_id is not null and not exists (select 1 from subcontracts s where s.id = new.subcontract_id and s.project_id = new.project_id) then
    raise exception 'addendum_subcontract' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('addendum:' || new.project_id::text, 0));
  select coalesce(max(number), 0) + 1 into new.number from estimate_addenda where project_id = new.project_id;
  return new;
end $$;

create or replace function public.addendum_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare ms_pos integer;
begin
  if new.number <> old.number or new.project_id <> old.project_id or new.tenant_id <> old.tenant_id then
    raise exception 'addendum_identity' using errcode = '22023';
  end if;
  -- after approval the money and the rows are frozen; only the link to the invoice can still be set
  if old.status = 'approved' and (new.customer_cents, new.cost_cents, new.sub_cents, new.rows, new.title, new.subcontract_id)
      is distinct from (old.customer_cents, old.cost_cents, old.sub_cents, old.rows, old.title, old.subcontract_id) then
    raise exception 'addendum_frozen' using errcode = '22023';
  end if;
  if new.status <> old.status then
    if not ((old.status, new.status) in (('draft','sent'), ('draft','cancelled'), ('sent','approved'), ('sent','rejected'), ('sent','draft'), ('rejected','draft'))) then
      raise exception 'addendum_status % -> %', old.status, new.status using errcode = '22023';
    end if;
    if new.status = 'sent' and new.customer_cents = 0 and new.sub_cents = 0 then
      raise exception 'addendum_empty' using errcode = '22023';
    end if;
    if new.status = 'approved' then
      new.approved_at := now();
      if new.subcontract_id is not null and new.sub_cents > 0 then
        select coalesce(max(position), -1) + 1 into ms_pos from subcontract_milestones where subcontract_id = new.subcontract_id;
        insert into subcontract_milestones (tenant_id, subcontract_id, position, title, price_cents)
          values (new.tenant_id, new.subcontract_id, ms_pos, left('Vícepráce D' || new.number || ': ' || new.title, 160), new.sub_cents);
        update subcontracts set price_cents = price_cents + new.sub_cents where id = new.subcontract_id;
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists estimate_addenda_number on public.estimate_addenda;
create trigger estimate_addenda_number before insert on public.estimate_addenda for each row execute function public.addendum_number();
drop trigger if exists estimate_addenda_guard on public.estimate_addenda;
create trigger estimate_addenda_guard before update on public.estimate_addenda for each row execute function public.addendum_guard();

alter table public.estimate_addenda enable row level security;
drop policy if exists estimate_addenda_owner on public.estimate_addenda;
create policy estimate_addenda_owner on public.estimate_addenda for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = estimate_addenda.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = estimate_addenda.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'));
grant select, insert, update on public.estimate_addenda to authenticated;  -- no delete: an addendum is cancelled, its number stays
revoke all on public.estimate_addenda from anon;
revoke execute on function public.addendum_number(), public.addendum_guard() from public, anon, authenticated;

-- the contract total used by invoices = approved estimate + approved addenda
create or replace function public.project_contract_cents(p_project_id uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.approved_contract_cents from public.projects p where p.id = p_project_id),
    public.project_document_cents(p_project_id))
    + coalesce((select sum(a.customer_cents) from public.estimate_addenda a where a.project_id = p_project_id and a.status = 'approved'), 0)
$$;
revoke all on function public.project_contract_cents(uuid) from public, anon, authenticated;
