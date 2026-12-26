-- Crew member profile (P12): skills from the approved specializations, hourly rate, speed,
-- engagement form (OSVČ / DPP / fuška) and the daily hours limit (12 by default, security 24).
-- Owner-only access is unchanged (crew_members_owner policy).

alter table public.crew_members
  add column if not exists skills text[] not null default '{}',
  add column if not exists hourly_rate_cents integer,
  add column if not exists speed numeric(3,2) not null default 1.00,
  add column if not exists engagement text,
  add column if not exists daily_hours_limit smallint not null default 12;

alter table public.crew_members drop constraint if exists crew_members_rate_range;
alter table public.crew_members add constraint crew_members_rate_range check (hourly_rate_cents is null or hourly_rate_cents between 0 and 1000000);
alter table public.crew_members drop constraint if exists crew_members_speed_range;
alter table public.crew_members add constraint crew_members_speed_range check (speed between 0.30 and 2.00);
alter table public.crew_members drop constraint if exists crew_members_engagement_kind;
alter table public.crew_members add constraint crew_members_engagement_kind check (engagement is null or engagement in ('osvc', 'dpp', 'fuska'));
alter table public.crew_members drop constraint if exists crew_members_daily_limit_range;
alter table public.crew_members add constraint crew_members_daily_limit_range check (daily_hours_limit between 1 and 24);
alter table public.crew_members drop constraint if exists crew_members_skills_size;
alter table public.crew_members add constraint crew_members_skills_size check (cardinality(skills) <= 30);

-- Skills must be approved specializations of the same company.
create or replace function public.crew_member_skills_valid() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if cardinality(new.skills) > 0 and exists (
    select 1 from unnest(new.skills) as s(code)
    where not exists (select 1 from public.tenant_specializations t
      where t.tenant_id = new.tenant_id and t.code = s.code and t.status = 'APPROVED')
  ) then
    raise exception 'Unknown or unapproved specialization' using errcode = '23514';
  end if;
  new.skills := array(select distinct s from unnest(new.skills) as s order by s);
  return new;
end $$;
revoke all on function public.crew_member_skills_valid() from public, anon;
drop trigger if exists crew_member_skills_valid on public.crew_members;
create trigger crew_member_skills_valid before insert or update of skills, tenant_id on public.crew_members
  for each row execute function public.crew_member_skills_valid();
