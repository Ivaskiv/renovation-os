-- SUB-CABINET: the worker page of an OSVČ subcontractor gets his money (price · paid · invoiced · left) and his requests
-- (changes he proposed, extra work) with their status. Added to portal_view's worker branch next to 'milestones'.
do $do$
declare d text; tail text := $t$where s.member_id = c.id and s.status in ('agreed', 'in_progress')), '[]'::jsonb))$t$;
begin
  d := pg_get_functiondef('public.portal_view(text)'::regprocedure);
  if position('''subs''' in d) > 0 then return; end if;
  if position(tail in d) = 0 then raise exception 'portal_view: worker milestones block not found'; end if;
  d := replace(d, tail, $n$where s.member_id = c.id and s.status in ('agreed', 'in_progress')), '[]'::jsonb),
    'subs', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', s.title, 'project', p.name, 'address', p.project_address, 'status', s.status,
        'price_cents', s.price_cents,
        'paid_cents', coalesce((select sum(i.amount_cents) from public.subcontract_invoices i where i.subcontract_id = s.id and i.status = 'paid'), 0),
        'invoiced_cents', coalesce((select sum(i.amount_cents) from public.subcontract_invoices i where i.subcontract_id = s.id and i.status in ('received', 'approved')), 0)) order by s.created_at)
      from public.subcontracts s join public.projects p on p.id = s.project_id
      where s.member_id = c.id and s.status in ('agreed', 'in_progress', 'done')), '[]'::jsonb),
    'requests', coalesce((select pg_catalog.jsonb_agg(q.r order by q.r->>'at' desc) from (select u.r from (
        select pg_catalog.jsonb_build_object('kind', 'change', 'text', coalesce(ch.description, ''), 'what', ch.kind, 'status', ch.status, 'at', ch.created_at) r
          from public.subcontract_changes ch join public.subcontracts s on s.id = ch.subcontract_id
          where s.member_id = c.id and ch.proposed_by = 'sub' and ch.created_at > pg_catalog.now() - interval '60 days'
        union all
        select pg_catalog.jsonb_build_object('kind', 'extra', 'text', a.title, 'what', 'D' || a.number, 'status', a.status, 'at', a.created_at)
          from public.estimate_addenda a where a.proposed_by_member = c.id and a.created_at > pg_catalog.now() - interval '60 days'
        ) u order by u.r->>'at' desc limit 12) q), '[]'::jsonb))$n$);
  execute d;
end $do$;
