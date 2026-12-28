-- PROFIT-01: day norms per kind of work, one list per company, reused on every object.
-- key = "<work name, lower case>|<unit>" (or "|lump" for a lump-sum work); per_day = what an ordinary worker (speed 1, 8 h)
-- makes in a day, or days for a whole lump-sum work. Only the owner reads and writes them.
create table if not exists public.work_norms (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  key text not null check (pg_catalog.length(key) between 2 and 200),
  per_day numeric(10,2) not null check (per_day > 0 and per_day < 100000),
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (tenant_id, key)
);
alter table public.work_norms enable row level security;
revoke all on public.work_norms from public, anon, authenticated;
grant select, insert, update, delete on public.work_norms to authenticated;
drop policy if exists work_norms_owner on public.work_norms;
create policy work_norms_owner on public.work_norms for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = work_norms.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = work_norms.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));
