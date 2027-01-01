-- SUBCONTRACT-01: an OSVČ subcontractor works for a result (smlouva o dílo), not for hours: scope taken from the estimate,
-- a fixed price split into milestones with deadlines, an advance, his own invoices and their payment. No shifts, no payroll.
-- Status moves are checked here (trigger), so the app and the bot cannot skip a step.

create table if not exists public.subcontracts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  member_id uuid not null references public.crew_members(id) on delete restrict,
  title text not null check (length(title) between 1 and 160),
  scope_rows jsonb not null default '[]'::jsonb,               -- stableIds of estimate work rows handed over
  price_cents bigint not null default 0 check (price_cents >= 0 and price_cents <= 100000000000),
  advance_cents bigint not null default 0 check (advance_cents >= 0),
  vat_mode text not null default 'unknown' check (vat_mode in ('unknown', 'reverse_charge', 'no_vat', 'standard')),
  warranty_months integer not null default 24 check (warranty_months between 0 and 120),
  penalty_per_day_cents bigint not null default 0 check (penalty_per_day_cents >= 0),
  status text not null default 'draft' check (status in ('draft', 'sent', 'agreed', 'in_progress', 'done', 'cancelled')),
  agreed_at timestamptz, done_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (advance_cents <= price_cents)
);
create index if not exists subcontracts_project on public.subcontracts (tenant_id, project_id);
create index if not exists subcontracts_member on public.subcontracts (member_id);

create table if not exists public.subcontract_milestones (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  subcontract_id uuid not null references public.subcontracts(id) on delete cascade,
  position integer not null default 0,
  title text not null check (length(title) between 1 and 160),
  due_date date,
  price_cents bigint not null default 0 check (price_cents >= 0),
  status text not null default 'planned' check (status in ('planned', 'submitted', 'accepted', 'rejected')),
  note text check (note is null or length(note) <= 1000),
  submitted_at timestamptz, accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists subcontract_milestones_sc on public.subcontract_milestones (subcontract_id, position);

create table if not exists public.subcontract_invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  subcontract_id uuid not null references public.subcontracts(id) on delete cascade,
  milestone_id uuid references public.subcontract_milestones(id) on delete set null,
  kind text not null check (kind in ('advance', 'milestone', 'final', 'extra')),
  number text check (number is null or length(number) <= 40),
  amount_cents bigint not null check (amount_cents > 0),
  issued_on date, due_on date,
  status text not null default 'received' check (status in ('received', 'approved', 'paid', 'rejected')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists subcontract_invoices_sc on public.subcontract_invoices (subcontract_id);

-- the project, the member and the subcontract must all be of the same company
create or replace function public.subcontract_same_tenant() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'subcontracts' then
    if not exists (select 1 from projects p where p.id = new.project_id and p.tenant_id = new.tenant_id)
       or not exists (select 1 from crew_members m where m.id = new.member_id and m.tenant_id = new.tenant_id) then
      raise exception 'subcontract_tenant' using errcode = '42501';
    end if;
  elsif not exists (select 1 from subcontracts s where s.id = new.subcontract_id and s.tenant_id = new.tenant_id) then
    raise exception 'subcontract_tenant' using errcode = '42501';
  end if;
  return new;
end $$;

-- allowed moves; anything else is refused
create or replace function public.subcontract_status_guard() returns trigger language plpgsql set search_path = public as $$
declare ok boolean;
begin
  if new.status = old.status then new.updated_at := now(); return new; end if;
  ok := (old.status, new.status) in (('draft','sent'), ('draft','cancelled'), ('sent','agreed'), ('sent','draft'), ('sent','cancelled'),
    ('agreed','in_progress'), ('agreed','cancelled'), ('in_progress','done'), ('in_progress','cancelled'), ('done','in_progress'));
  if not ok then raise exception 'subcontract_status % -> %', old.status, new.status using errcode = '22023'; end if;
  if new.status = 'agreed' then
    if new.price_cents <= 0 then raise exception 'subcontract_no_price' using errcode = '22023'; end if;
    if not exists (select 1 from subcontract_milestones m where m.subcontract_id = new.id) then raise exception 'subcontract_no_milestones' using errcode = '22023'; end if;
    new.agreed_at := now();
  end if;
  if new.status = 'done' then
    if exists (select 1 from subcontract_milestones m where m.subcontract_id = new.id and m.status <> 'accepted') then raise exception 'subcontract_open_milestones' using errcode = '22023'; end if;
    new.done_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.subcontract_milestone_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = old.status then return new; end if;
  if not ((old.status, new.status) in (('planned','submitted'), ('submitted','accepted'), ('submitted','rejected'), ('rejected','submitted'), ('accepted','submitted'))) then
    raise exception 'milestone_status % -> %', old.status, new.status using errcode = '22023';
  end if;
  if new.status = 'submitted' then new.submitted_at := now(); end if;
  if new.status = 'accepted' then new.accepted_at := now(); end if;
  return new;
end $$;

create or replace function public.subcontract_invoice_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status <> old.status and not ((old.status, new.status) in (('received','approved'), ('received','rejected'), ('approved','paid'), ('approved','received'), ('rejected','received'))) then
    raise exception 'sc_invoice_status % -> %', old.status, new.status using errcode = '22023';
  end if;
  if new.status = 'paid' and new.paid_at is null then new.paid_at := now(); end if;
  -- an advance cannot be more than agreed in the contract
  if new.kind = 'advance' and new.amount_cents > (select s.advance_cents from subcontracts s where s.id = new.subcontract_id) then
    raise exception 'sc_advance_over' using errcode = '22023';
  end if;
  return new;
end $$;

drop trigger if exists subcontracts_tenant on public.subcontracts;
create trigger subcontracts_tenant before insert or update of tenant_id, project_id, member_id on public.subcontracts for each row execute function public.subcontract_same_tenant();
drop trigger if exists subcontract_milestones_tenant on public.subcontract_milestones;
create trigger subcontract_milestones_tenant before insert or update of tenant_id, subcontract_id on public.subcontract_milestones for each row execute function public.subcontract_same_tenant();
drop trigger if exists subcontract_invoices_tenant on public.subcontract_invoices;
create trigger subcontract_invoices_tenant before insert or update of tenant_id, subcontract_id on public.subcontract_invoices for each row execute function public.subcontract_same_tenant();
drop trigger if exists subcontracts_status on public.subcontracts;
create trigger subcontracts_status before update on public.subcontracts for each row execute function public.subcontract_status_guard();
drop trigger if exists subcontract_milestones_status on public.subcontract_milestones;
create trigger subcontract_milestones_status before update on public.subcontract_milestones for each row execute function public.subcontract_milestone_guard();
drop trigger if exists subcontract_invoices_status on public.subcontract_invoices;
create trigger subcontract_invoices_status before insert or update on public.subcontract_invoices for each row execute function public.subcontract_invoice_guard();

alter table public.subcontracts enable row level security;
alter table public.subcontract_milestones enable row level security;
alter table public.subcontract_invoices enable row level security;
drop policy if exists subcontracts_owner on public.subcontracts;
create policy subcontracts_owner on public.subcontracts for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = subcontracts.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = subcontracts.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'));
drop policy if exists subcontract_milestones_owner on public.subcontract_milestones;
create policy subcontract_milestones_owner on public.subcontract_milestones for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = subcontract_milestones.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = subcontract_milestones.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'));
drop policy if exists subcontract_invoices_owner on public.subcontract_invoices;
create policy subcontract_invoices_owner on public.subcontract_invoices for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = subcontract_invoices.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = subcontract_invoices.tenant_id and m.user_id = auth.uid() and m.role = 'OWNER'));

grant select, insert, update, delete on public.subcontracts, public.subcontract_milestones, public.subcontract_invoices to authenticated;
revoke all on public.subcontracts, public.subcontract_milestones, public.subcontract_invoices from anon;
revoke execute on function public.subcontract_same_tenant(), public.subcontract_status_guard(), public.subcontract_milestone_guard(), public.subcontract_invoice_guard() from public, anon, authenticated;
