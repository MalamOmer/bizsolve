-- The Bizsolve team console reads across businesses. Row level security is forced on every
-- business table, so it gets its own read-only role with a policy of its own.
-- The API switches into bizsolve_admin only inside the console's read queries.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bizsolve_admin') THEN
    CREATE ROLE bizsolve_admin NOLOGIN;
  END IF;
END
$$;

DO $$
BEGIN
  EXECUTE format('GRANT bizsolve_admin TO %I', current_user);
EXCEPTION WHEN OTHERS THEN
  NULL; -- already granted, or the user is a superuser
END
$$;

GRANT SELECT ON businesses, users TO bizsolve_admin;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN SELECT DISTINCT tablename FROM pg_policies WHERE policyname = 'tenant_isolation' AND schemaname = current_schema() LOOP
    EXECUTE format('GRANT SELECT ON %I TO bizsolve_admin', t);
    EXECUTE format('DROP POLICY IF EXISTS admin_read ON %I', t);
    EXECUTE format('CREATE POLICY admin_read ON %I FOR SELECT TO bizsolve_admin USING (true)', t);
  END LOOP;
END
$$;
