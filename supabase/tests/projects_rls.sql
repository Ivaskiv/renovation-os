-- Run ONLY against a disposable isolated Supabase DB, after applying the migration.
-- Prerequisites: two distinct existing users, each OWNER of only its supplied tenant.
-- psql -X -v ON_ERROR_STOP=1 -v user_a=<uuid> -v tenant_a=<uuid> -v user_b=<uuid> -v tenant_b=<uuid> -f supabase/tests/projects_rls.sql <test-connection>
-- All created project rows are rolled back. Never use a production database.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('test.user_a', :'user_a', true), set_config('test.tenant_a', :'tenant_a', true),
       set_config('test.user_b', :'user_b', true), set_config('test.tenant_b', :'tenant_b', true);
DO $$ BEGIN
  IF current_setting('test.user_a')::uuid = current_setting('test.user_b')::uuid OR current_setting('test.tenant_a')::uuid = current_setting('test.tenant_b')::uuid THEN
    RAISE EXCEPTION 'test identities and tenants must differ';
  END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('test.user_a'), 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', current_setting('test.user_a'), true);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tenant_members WHERE user_id = auth.uid() AND tenant_id = current_setting('test.tenant_a')::uuid AND role = 'OWNER') OR
     EXISTS (SELECT 1 FROM public.tenant_members WHERE user_id = auth.uid() AND tenant_id = current_setting('test.tenant_b')::uuid AND role = 'OWNER') THEN
    RAISE EXCEPTION 'invalid owner A fixtures';
  END IF;
END $$;
INSERT INTO public.projects (tenant_id, name) VALUES (current_setting('test.tenant_a')::uuid, 'RLS project') RETURNING id AS project_a \gset
INSERT INTO public.projects (tenant_id, name) VALUES (current_setting('test.tenant_a')::uuid, 'RLS project') RETURNING id AS project_a2 \gset
SELECT set_config('test.project_a', :'project_a', true), set_config('test.project_a2', :'project_a2', true);
DO $$ BEGIN
  IF current_setting('test.project_a') = current_setting('test.project_a2') OR
     (SELECT count(*) FROM public.projects WHERE id IN (current_setting('test.project_a')::uuid, current_setting('test.project_a2')::uuid) AND name = 'RLS project' AND status = 'DRAFT') <> 2 THEN
    RAISE EXCEPTION 'create, distinct IDs, draft or reopen failed';
  END IF;
  BEGIN
    INSERT INTO public.projects (tenant_id, name) VALUES (current_setting('test.tenant_b')::uuid, 'forged');
    RAISE EXCEPTION 'forged tenant insertion succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.projects SET tenant_id = current_setting('test.tenant_b')::uuid WHERE id = current_setting('test.project_a')::uuid;
    RAISE EXCEPTION 'tenant reassignment succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('test.user_b'), 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', current_setting('test.user_b'), true);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tenant_members WHERE user_id = auth.uid() AND tenant_id = current_setting('test.tenant_b')::uuid AND role = 'OWNER') OR
     EXISTS (SELECT 1 FROM public.tenant_members WHERE user_id = auth.uid() AND tenant_id = current_setting('test.tenant_a')::uuid AND role = 'OWNER') THEN
    RAISE EXCEPTION 'invalid owner B fixtures';
  END IF;
  IF EXISTS (SELECT 1 FROM public.projects WHERE id = current_setting('test.project_a')::uuid) THEN RAISE EXCEPTION 'B read A project'; END IF;
  BEGIN
    INSERT INTO public.projects (tenant_id, name) VALUES (current_setting('test.tenant_a')::uuid, 'forged by B');
    RAISE EXCEPTION 'B inserted in A';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.projects SET name = 'unauthorized' WHERE id = current_setting('test.project_a')::uuid;
    RAISE EXCEPTION 'B updated A';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
INSERT INTO public.projects (tenant_id, name) VALUES (current_setting('test.tenant_b')::uuid, 'B project') RETURNING id AS project_b \gset
SELECT set_config('test.project_b', :'project_b', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('test.user_a'), 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', current_setting('test.user_a'), true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.projects WHERE id = current_setting('test.project_b')::uuid) THEN RAISE EXCEPTION 'A read B project'; END IF;
  BEGIN
    UPDATE public.projects SET name = 'unauthorized' WHERE id = current_setting('test.project_b')::uuid;
    RAISE EXCEPTION 'A updated B';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
  BEGIN
    UPDATE public.projects SET tenant_id = current_setting('test.tenant_b')::uuid WHERE id = current_setting('test.project_a')::uuid;
    RAISE EXCEPTION 'privileged reassignment succeeded';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true);
DO $$ BEGIN
  BEGIN PERFORM 1 FROM public.projects LIMIT 1; RAISE EXCEPTION 'anonymous read succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.projects (tenant_id, name) VALUES (current_setting('test.tenant_a')::uuid, 'anonymous'); RAISE EXCEPTION 'anonymous insert succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
