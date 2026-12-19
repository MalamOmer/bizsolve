-- Multi-tenancy, second line of defence.
-- Every query already filters by the business_id inside the login token.
-- On top of that, PostgreSQL row level security makes the database itself refuse
-- to show or change another business's rows when the API works as bizsolve_app.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bizsolve_app') THEN
    CREATE ROLE bizsolve_app NOLOGIN;
  END IF;
END
$$;

-- Let the API's own database user switch into bizsolve_app.
DO $$
BEGIN
  EXECUTE format('GRANT bizsolve_app TO %I', current_user);
EXCEPTION WHEN OTHERS THEN
  NULL; -- already granted, or the user is a superuser
END
$$;

GRANT USAGE, SELECT, UPDATE ON SEQUENCE sync_seq TO bizsolve_app;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['items', 'stock_moves', 'customers', 'sales', 'sale_items', 'payments', 'expenses'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO bizsolve_app', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (business_id = NULLIF(current_setting(''app.business_id'', true), '''')::uuid)
         WITH CHECK (business_id = NULLIF(current_setting(''app.business_id'', true), '''')::uuid)',
      t);
  END LOOP;
END
$$;
