-- The contract price is frozen when the customer approves: later edits of the working estimate
-- (costs, notes) never change what invoices are measured against. A new price needs "reopen" (new version).
alter table public.projects add column if not exists approved_contract_cents bigint;

-- Price as typed in the working estimate (cents, 0 when missing).
create or replace function public.project_document_cents(p_project_id uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when pg_catalog.replace(pg_catalog.replace(e.document->>'contractPrice', ' ', ''), ',', '.') ~ '^[0-9]+(\.[0-9]{1,2})?$'
      then pg_catalog.round(pg_catalog.replace(pg_catalog.replace(e.document->>'contractPrice', ' ', ''), ',', '.')::numeric * 100)::bigint end
    from public.project_working_estimates e where e.project_id = p_project_id), 0)
$$;
revoke all on function public.project_document_cents(uuid) from public, anon, authenticated;

-- Contract price used by lifecycle and invoices: the frozen price once approved, else the document price.
create or replace function public.project_contract_cents(p_project_id uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.approved_contract_cents from public.projects p where p.id = p_project_id),
    public.project_document_cents(p_project_id))
$$;
revoke all on function public.project_contract_cents(uuid) from public, anon, authenticated;

create or replace function public.freeze_approved_price() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.estimate_status = 'approved' and old.estimate_status is distinct from 'approved' then
    new.approved_contract_cents := public.project_document_cents(new.id);
  elsif new.estimate_status <> 'approved' then
    new.approved_contract_cents := null;
  end if;
  return new;
end $$;
revoke all on function public.freeze_approved_price() from public, anon, authenticated;
drop trigger if exists projects_freeze_approved_price on public.projects;
create trigger projects_freeze_approved_price before update of estimate_status on public.projects
  for each row execute function public.freeze_approved_price();
