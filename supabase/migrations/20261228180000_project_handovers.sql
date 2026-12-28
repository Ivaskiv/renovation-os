-- HANDOVER-01: předávací protokol — the owner hands over the work (part or whole) to the customer.
-- works = snapshot of handed-over works [{name, qty, unit}]; defects = vady a nedodělky [{id, text, due_on, fixed_on}].
-- A signed protocol is frozen: only defects may change after signing (to mark them fixed). Owner-only.
create table if not exists public.project_handovers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  number integer not null check (number between 1 and 999),
  kind text not null default 'final' check (kind in ('partial', 'final')),
  status text not null default 'draft' check (status in ('draft', 'signed')),
  handed_on date not null default ((pg_catalog.now() at time zone 'Europe/Prague')::date),
  works jsonb not null default '[]'::jsonb check (pg_catalog.jsonb_typeof(works) = 'array' and pg_catalog.jsonb_array_length(works) <= 500),
  defects jsonb not null default '[]'::jsonb check (pg_catalog.jsonb_typeof(defects) = 'array' and pg_catalog.jsonb_array_length(defects) <= 200),
  note text not null default '' check (pg_catalog.length(note) <= 2000),
  signed_on date,
  signed_by text check (signed_by is null or pg_catalog.length(signed_by) between 1 and 160),
  signed_via text check (signed_via is null or signed_via in ('paper', 'portal')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (project_id, number),
  check ((status = 'signed') = (signed_on is not null and signed_by is not null and signed_via is not null))
);
create index if not exists project_handovers_tenant on public.project_handovers (tenant_id, project_id);

create or replace function public.project_handover_guard() returns trigger
language plpgsql set search_path to '' as $$
begin
  if not exists (select 1 from public.projects p where p.id = new.project_id and p.tenant_id = new.tenant_id) then
    raise exception 'Project of another company' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if new.tenant_id <> old.tenant_id or new.project_id <> old.project_id or new.number <> old.number then
      raise exception 'handover_identity_fixed' using errcode = '23514';
    end if;
    if old.status = 'signed' and (new.status <> 'signed' or new.kind <> old.kind or new.handed_on <> old.handed_on or new.works <> old.works
        or new.note <> old.note or new.signed_on <> old.signed_on or new.signed_by <> old.signed_by or new.signed_via <> old.signed_via) then
      raise exception 'handover_signed' using errcode = '55000';
    end if;
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end $$;
drop trigger if exists project_handover_guard on public.project_handovers;
create trigger project_handover_guard before insert or update on public.project_handovers for each row execute function public.project_handover_guard();

create or replace function public.project_handover_delete_guard() returns trigger
language plpgsql set search_path to '' as $$
begin
  if old.status = 'signed' and exists (select 1 from public.projects p where p.id = old.project_id) then
    raise exception 'handover_signed' using errcode = '55000';
  end if;
  return old;
end $$;
drop trigger if exists project_handover_delete_guard on public.project_handovers;
create trigger project_handover_delete_guard before delete on public.project_handovers for each row execute function public.project_handover_delete_guard();

alter table public.project_handovers enable row level security;
revoke all on public.project_handovers from public, anon, authenticated;
grant select, insert, update, delete on public.project_handovers to authenticated;
drop policy if exists project_handovers_owner on public.project_handovers;
create policy project_handovers_owner on public.project_handovers for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = project_handovers.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = project_handovers.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));
