# Inventory & Order Management System

The Modern Graphite interface includes role-specific workspaces, account settings, product photography and order tracking. See [local startup and demo access](HANDOFF.md) and the [redesign verification report](docs/UI_QA_REPORT.md).

A modular monolithic Inventory and Order Management System built with Node.js, Express.js, TypeScript, PostgreSQL (`pg`), Zod, `@node-rs/argon2`, PostgreSQL-backed sessions, Vitest + Supertest, and React + Vite.

---

## 1. Environment Setup

Copy `.env.example` to `.env` at the repository root and customize passwords before running in any shared environment:

```cmd
copy .env.example .env
```

Key database variables in `.env`:
- **Development / Application DB (`inventory_orders`)**:
  - `DATABASE_URL` (`app_user`, least-privilege DML only)
  - `MIGRATION_DATABASE_URL` (`postgres` owner, migrations only)
- **Dedicated Test DB (`inventory_orders_test`)**:
  - `TEST_DATABASE_URL` (`test_user`, least-privilege DML on `inventory_orders_test` only; cannot connect to `inventory_orders`)
  - `TEST_MIGRATION_DATABASE_URL` (`postgres` owner targeting `inventory_orders_test` only)

---

## 2. Development Database Setup

1. Start PostgreSQL (bound to `127.0.0.1:5432` only):
   ```cmd
   docker compose up -d
   ```
2. Install backend dependencies and run application migrations:
   ```cmd
   cd backend
   npm install
   npm run db:migrate
   ```
3. Provision the first Admin account securely (without storing real credentials in `.env`):
   ```cmd
   set "ADMIN_EMAIL=admin@yourdomain.com"
   set "ADMIN_PASSWORD=ReplaceWithStrongUniquePassword123!"
   set "ADMIN_FULL_NAME=System Administrator"
   npm run db:provision-admin
   set "ADMIN_PASSWORD="
   ```
   To securely reset an existing Admin account's password later (with masked interactive input, session revocation, and `ADMIN_PASSWORD_RESET` audit logging):
   ```cmd
   npm run db:reset-admin-password
   ```
4. *(Optional)* Seed realistic NPR demonstration wholesalers (`Ramesh Electronics`, `Everest IT Supplies`, `Lumbini Computer Traders`) and 44 demonstration products into `inventory_orders` (idempotent; preserves existing users, orders, and adjusted stock):
   ```powershell
   $env:NODE_ENV = "development"
   npm run db:seed-dev
   ```
   To populate a specific local demo wholesaler account (defaults to `whole@saler.com`) with 16 products, 8 demo buyers, and 22 service-layer orders across recent days (development-only, idempotent):
   ```powershell
   $env:NODE_ENV = "development"
   npm run db:seed-wholesaler-demo
   ```
5. **Product Image Storage (`006_product_images.sql`)**: Uploaded product photographs (JPEG, PNG, WebP; max 5 MB each, up to 5 per product) are decoded and re-encoded to WebP via `sharp` and stored under `backend/uploads/products/` (git-ignored) with metadata in `product_images`.
5. Start the backend and frontend dev servers:
   ```cmd
   npm run dev
   ```
   In a second terminal:
   ```cmd
   cd frontend
   npm install
   npm run dev
   ```

---

## 3. Dedicated Test Database Setup & Running Tests

Integration tests **never** fall back to `DATABASE_URL` (`inventory_orders`). They require `TEST_DATABASE_URL` pointing to `inventory_orders_test` and enforce `assertSafeTestDatabase()` (`SELECT current_database()`) before any migrations or `DELETE` cleanup.

On an **existing** Docker PostgreSQL volume (remember Docker init scripts only run on fresh volumes), run the idempotent test DB setup and test migration commands once:

```cmd
cd backend
npm run db:test-setup
npm run db:test-migrate
npm test
```

> **Verified on `feature/premium-ui-ux`**: `npm run db:test-setup`, `npm run db:test-migrate`, `npm test` (8/8 test files, 25/25 tests), `npm audit` & `npm audit --omit=dev` (0 vulnerabilities), and `frontend/npm run test:browser` (22/22 screens × 6 widths, `WCAG findings: []`).
> **Important**: Never run `docker compose down -v` unless you intentionally want to destroy all local PostgreSQL data and volumes.
