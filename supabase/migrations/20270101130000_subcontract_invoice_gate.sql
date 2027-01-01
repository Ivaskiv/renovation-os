-- SUBCONTRACT-02: the database, not only the screen, refuses to approve a subcontractor's invoice too early:
-- a milestone invoice only after that milestone is accepted, the final one only after all are, and nothing before agreement.
create or replace function public.subcontract_invoice_guard() returns trigger language plpgsql set search_path = public as $$
declare sc_status text;
begin
  if tg_op = 'UPDATE' and new.status <> old.status and not ((old.status, new.status) in (('received','approved'), ('received','rejected'), ('approved','paid'), ('approved','received'), ('rejected','received'))) then
    raise exception 'sc_invoice_status % -> %', old.status, new.status using errcode = '22023';
  end if;
  if new.status = 'paid' and new.paid_at is null then new.paid_at := now(); end if;
  if new.kind = 'advance' and new.amount_cents > (select s.advance_cents from subcontracts s where s.id = new.subcontract_id) then
    raise exception 'sc_advance_over' using errcode = '22023';
  end if;
  if new.status in ('approved', 'paid') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    select s.status into sc_status from subcontracts s where s.id = new.subcontract_id;
    if sc_status not in ('agreed', 'in_progress', 'done') then raise exception 'sc_not_agreed' using errcode = '22023'; end if;
    if new.kind = 'milestone' and not exists (select 1 from subcontract_milestones m where m.id = new.milestone_id and m.status = 'accepted') then
      raise exception 'sc_milestone_not_accepted' using errcode = '22023';
    end if;
    if new.kind = 'final' and exists (select 1 from subcontract_milestones m where m.subcontract_id = new.subcontract_id and m.status <> 'accepted') then
      raise exception 'sc_open_milestones' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.subcontract_invoice_guard() from public, anon, authenticated;
