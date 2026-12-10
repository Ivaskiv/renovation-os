-- Requires the existing public.tenants and public.tenant_members baseline.
-- Apply only after verifying that baseline and its membership RLS in an isolated environment.
CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  customer_name text,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status = 'DRAFT'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX projects_tenant_id_idx ON public.projects (tenant_id);
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.projects FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.projects TO authenticated;
GRANT INSERT (tenant_id, name, customer_name) ON public.projects TO authenticated;

CREATE POLICY projects_owner_read ON public.projects FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.tenant_members AS membership
  WHERE membership.tenant_id = projects.tenant_id
    AND membership.user_id = (SELECT auth.uid())
    AND membership.role = 'OWNER'
));

CREATE POLICY projects_owner_create ON public.projects FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.tenant_members AS membership
  WHERE membership.tenant_id = projects.tenant_id
    AND membership.user_id = (SELECT auth.uid())
    AND membership.role = 'OWNER'
));

-- No browser UPDATE privilege is granted in this slice. The trigger also protects
-- tenant ownership if a privileged future caller updates an existing project.
CREATE FUNCTION public.projects_before_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'project tenant cannot be changed' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.projects_before_update() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER projects_before_update BEFORE UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.projects_before_update();
