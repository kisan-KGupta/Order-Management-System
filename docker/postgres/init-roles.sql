-- Creates least-privilege application and test database roles.
-- Note: For local Docker development, update passwords to match .env if customized.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user WITH
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION
      PASSWORD 'change_me_app_password';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'test_user') THEN
    CREATE ROLE test_user WITH
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION
      PASSWORD 'change_me_test_password';
  END IF;
END
$$;

REVOKE CONNECT ON DATABASE inventory_orders FROM PUBLIC;
REVOKE ALL ON DATABASE inventory_orders FROM test_user;
GRANT CONNECT ON DATABASE inventory_orders TO app_user;
GRANT USAGE ON SCHEMA public TO app_user;

-- Ensure future tables and sequences created by migrations in inventory_orders are accessible to app_user only.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_user;
