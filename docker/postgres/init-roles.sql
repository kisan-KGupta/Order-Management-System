-- Creates a non-superuser application role for least-privilege database access.
-- Note: For local Docker development, update the password to match APP_DB_PASSWORD in .env.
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
END
$$;

GRANT CONNECT ON DATABASE inventory_orders TO app_user;
GRANT USAGE ON SCHEMA public TO app_user;

-- Ensure future tables and sequences created by migrations are accessible to app_user
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_user;
