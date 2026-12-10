-- Synthetic fixture only; never run against existing production project rows.
set role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false);
do $$
declare project_id uuid; before_state text; first_archive timestamptz;
begin
  foreach project_id in array array['10000000-0000-0000-0000-000000000000'::uuid,'30000000-0000-0000-0000-000000000000'::uuid,'40000000-0000-0000-0000-000000000000'::uuid] loop
    select state into before_state from public.projects where id=project_id;
    perform * from public.change_project_lifecycle(project_id,'archive',0);
    select archived_at into first_archive from public.projects where id=project_id;
    if first_archive is null then raise exception 'archive failed'; end if;
    perform * from public.change_project_lifecycle(project_id,'archive',0);
    if not exists(select 1 from public.projects where id=project_id and state=before_state and archived_at=first_archive and archive_revision=1) then raise exception 'archive not idempotent'; end if;
    perform * from public.change_project_lifecycle(project_id,'restore',1);
    perform * from public.change_project_lifecycle(project_id,'restore',1);
    if not exists(select 1 from public.projects where id=project_id and state=before_state and archived_at is null and archive_revision=2) then raise exception 'restore failed'; end if;
    begin perform * from public.change_project_lifecycle(project_id,'archive',0); raise exception 'stale archive allowed'; exception when serialization_failure then null; end;
    perform * from public.change_project_lifecycle(project_id,'archive',2);
    begin perform * from public.change_project_lifecycle(project_id,'restore',1); raise exception 'stale restore allowed'; exception when serialization_failure then null; end;
  end loop;
end $$;
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false);
do $$ begin
  begin perform * from public.change_project_lifecycle('10000000-0000-0000-0000-000000000000','restore',3); raise exception 'cross-tenant allowed'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','cccccccc-cccc-cccc-cccc-cccccccccccc',false);
do $$ begin
  begin perform * from public.change_project_lifecycle('10000000-0000-0000-0000-000000000000','restore',3); raise exception 'member allowed'; exception when insufficient_privilege then null; end;
  begin update public.projects set state='DRAFT'; raise exception 'direct update allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if not exists(select 1 from public.project_source_imports where project_id='10000000-0000-0000-0000-000000000000' and payload='source') or not exists(select 1 from public.project_working_estimates where project_id='10000000-0000-0000-0000-000000000000' and document='estimate') then raise exception 'dependent data changed'; end if;
end $$;
