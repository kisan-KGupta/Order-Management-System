-- Creates the dedicated test database (inventory_orders_test) for fresh Docker volumes
-- and restricts access exclusively to test_user (plus owner postgres).
SELECT 'CREATE DATABASE inventory_orders_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'inventory_orders_test')\gexec

REVOKE CONNECT ON DATABASE inventory_orders_test FROM PUBLIC;
REVOKE ALL ON DATABASE inventory_orders_test FROM app_user;
GRANT CONNECT ON DATABASE inventory_orders_test TO test_user;

\connect inventory_orders_test

GRANT USAGE ON SCHEMA public TO test_user;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO test_user;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO test_user;
