-- The front end on main saves only through the 5-argument signature (with p_expected_version).
-- The 4-argument signature has no version fence: drop it so a stale client cannot bypass the fence.
drop function if exists public.save_project_working_estimate(uuid, uuid, integer, jsonb);
