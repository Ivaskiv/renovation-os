-- Work terms (P11c): the owner's choices per person (facts for the engagement advisor, who provides tools and clothing)
-- and per company (travel compensation policy). Values are validated by the app's domain parsers; here only the shape.

alter table public.crew_members add column if not exists work_facts jsonb not null default '{}'::jsonb;
alter table public.crew_members add column if not exists equipment jsonb not null default '{}'::jsonb;
alter table public.crew_members drop constraint if exists crew_members_work_terms_shape;
alter table public.crew_members add constraint crew_members_work_terms_shape
  check (jsonb_typeof(work_facts) = 'object' and jsonb_typeof(equipment) = 'object' and pg_column_size(work_facts) < 4000 and pg_column_size(equipment) < 2000);

create table if not exists public.tenant_payroll_settings (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  travel jsonb not null default '{}'::jsonb check (jsonb_typeof(travel) = 'object' and pg_column_size(travel) < 2000),
  updated_at timestamptz not null default pg_catalog.now()
);
alter table public.tenant_payroll_settings enable row level security;
revoke all on public.tenant_payroll_settings from public, anon, authenticated;
grant select, insert, update on public.tenant_payroll_settings to authenticated;
drop policy if exists tenant_payroll_settings_owner on public.tenant_payroll_settings;
create policy tenant_payroll_settings_owner on public.tenant_payroll_settings for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = tenant_payroll_settings.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = tenant_payroll_settings.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));
