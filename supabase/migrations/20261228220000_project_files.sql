-- FILES-01: photos and receipts of an object (předávací protokol, defects; later receipts from Telegram).
-- Private bucket project-files, path "<tenant_id>/<project_id>/<file>"; only the company owner reads and writes.
-- project_files keeps what each file is and where it belongs; receipts get amount/vendor/date (confirmed by the owner).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-files', 'project-files', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists project_files_owner_read on storage.objects;
drop policy if exists project_files_owner_write on storage.objects;
drop policy if exists project_files_owner_delete on storage.objects;
create policy project_files_owner_read on storage.objects for select to authenticated using (
  bucket_id = 'project-files' and exists (select 1 from public.tenant_members m where m.user_id = (select auth.uid()) and m.role = 'OWNER'
    and m.tenant_id::text = (storage.foldername(objects.name))[1]));
create policy project_files_owner_write on storage.objects for insert to authenticated with check (
  bucket_id = 'project-files' and exists (select 1 from public.tenant_members m where m.user_id = (select auth.uid()) and m.role = 'OWNER'
    and m.tenant_id::text = (storage.foldername(objects.name))[1])
  and exists (select 1 from public.projects p where p.id::text = (storage.foldername(objects.name))[2] and p.tenant_id::text = (storage.foldername(objects.name))[1]));
create policy project_files_owner_delete on storage.objects for delete to authenticated using (
  bucket_id = 'project-files' and exists (select 1 from public.tenant_members m where m.user_id = (select auth.uid()) and m.role = 'OWNER'
    and m.tenant_id::text = (storage.foldername(objects.name))[1]));

create table if not exists public.project_files (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  kind text not null check (kind in ('photo', 'receipt')),
  path text not null unique check (pg_catalog.length(path) between 10 and 300),
  handover_id uuid references public.project_handovers(id) on delete set null,
  defect_id text check (defect_id is null or pg_catalog.length(defect_id) <= 40),
  caption text not null default '' check (pg_catalog.length(caption) <= 300),
  amount_cents bigint check (amount_cents is null or amount_cents between 0 and 100000000000),
  vendor text check (vendor is null or pg_catalog.length(vendor) <= 160),
  receipt_date date,
  confirmed boolean not null default false,
  source text not null default 'web' check (source in ('web', 'telegram')),
  member_id uuid references public.crew_members(id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  check (path like tenant_id::text || '/' || project_id::text || '/%')
);
create index if not exists project_files_project on public.project_files (tenant_id, project_id, created_at);
create index if not exists project_files_handover on public.project_files (handover_id) where handover_id is not null;

create or replace function public.project_file_guard() returns trigger
language plpgsql set search_path to '' as $$
begin
  if not exists (select 1 from public.projects p where p.id = new.project_id and p.tenant_id = new.tenant_id) then
    raise exception 'Project of another company' using errcode = '23514';
  end if;
  if new.handover_id is not null and not exists (select 1 from public.project_handovers h where h.id = new.handover_id and h.project_id = new.project_id) then
    raise exception 'Protocol of another object' using errcode = '23514';
  end if;
  if new.member_id is not null and not exists (select 1 from public.crew_members c where c.id = new.member_id and c.tenant_id = new.tenant_id) then
    raise exception 'Worker of another company' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (new.tenant_id <> old.tenant_id or new.project_id <> old.project_id or new.path <> old.path) then
    raise exception 'file_identity_fixed' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists project_file_guard on public.project_files;
create trigger project_file_guard before insert or update on public.project_files for each row execute function public.project_file_guard();

alter table public.project_files enable row level security;
revoke all on public.project_files from public, anon, authenticated;
grant select, insert, update, delete on public.project_files to authenticated;
drop policy if exists project_files_owner on public.project_files;
create policy project_files_owner on public.project_files for all to authenticated
  using (exists (select 1 from public.tenant_members m where m.tenant_id = project_files.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'))
  with check (exists (select 1 from public.tenant_members m where m.tenant_id = project_files.tenant_id and m.user_id = (select auth.uid()) and m.role = 'OWNER'));
