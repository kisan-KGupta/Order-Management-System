# Project Progress

## Earlier submission status
- **Completed Phase**: Phase 7 & SEC-10 — Final Verification, Documentation Sync & Test DB Isolation
- **Status**: Ready for technical interview demonstration and GitHub submission

## Completed Work
- **Phase 0**: Created `PROJECT_RULES.md`, `TASKS.md`, `PROGRESS.md`, `AI_USAGE.md`, and always-active `GEMINI.md`.
- **Phase 1**: Updated `docs/REQUIREMENTS.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`, `docs/SECURITY.md`, and `TASKS.md`.
- **Phase 2**: Set up `backend/` TypeScript, Express, Vitest, ESLint, Prettier, `pg` database pool, migrations (`001`–`004`), `provisionAdmin.ts`, `seedDev.ts`, and initial health/constraint tests.
- **Phase 3 (Verified — 5/5 tests passing)**: Authentication, Argon2id (`@node-rs/argon2`), PostgreSQL sessions, CSRF (`X-CSRF-Token`), Helmet, CORS, rate limiting, and Admin user management.
- **Phase 4 (Verified — 3/3 tests passing)**: Product CRUD, `BigInt`-cents money utilities, transactional stock adjustments, `stock_movements`, and DB-level ownership scoping.
- **Phase 5 (Verified — 5/5 real-PostgreSQL concurrency & integration tests passing)**: Order creation, deterministic `FOR UPDATE` locking, race-safe idempotency, status transitions, atomic cancellation, and scoped wholesaler customers.
- **Phase 6 (Completed — Frontend `typecheck`, `lint`, and `build` passing)**:
  - Added `GET /api/admin/audit-logs` to the backend so the Admin dashboard uses real API data.
  - Implemented centralized API client (`frontend/src/api/client.ts`) with `credentials: 'include'`, `X-CSRF-Token` injection, and global `401` handling.
  - Implemented `AuthViews.tsx` (login and customer registration), `AdminDashboard.tsx`, `WholesalerDashboard.tsx`, `CustomerDashboard.tsx` (with preserved `Idempotency-Key` on retries and stock conflict catalogue refresh), `OrderDetailPanel.tsx`, and `styles.css`.
  - Verified `frontend/` `npm run typecheck`, `npm run lint`, and `npm run build` (`vite build` succeeded).

- **Phase 8 (In Progress — SEC-10 Test Database Isolation & Dependency Remediation)**:
  - Completed read-only security audit in `docs/SECURITY_AUDIT.md` (`SEC-01`–`SEC-10`).
  - **SEC-10 (Verified & Resolved)**: Isolated Vitest and integration tests to dedicated `inventory_orders_test` database and restricted `test_user` role (`app_db=false`, `test_db=true`); added `loadEnv.ts`, `TEST_DATABASE_URL` & `TEST_MIGRATION_DATABASE_URL`, `setupTestDb.ts` (`db:test-setup`), `migrateTest.ts` (`db:test-migrate`), `testDbGuard.ts`, `test-db-guard.test.ts`, and `README.md`.
  - **Host Verification Complete**: `db:test-setup`, `db:test-migrate`, `npm test` (6/6 test files, 22/22 tests passing), `npm audit` (0 vulnerabilities), `npm audit --omit=dev` (0 vulnerabilities), and `typecheck`/`lint`/`build` for both `backend/` and `frontend/`.
  - Finalized `docs/INTERVIEW_GUIDE.md` and `docs/FINAL_REVIEW.md`.

## Pending Work
- Deactivate the 4 legacy `*@test.local` accounts in `inventory_orders` via the Admin Dashboard.
- Untrack `frontend/*.tsbuildinfo` and push final commit.

## Known Blockers
- None.

## Modern Graphite redesign

The role interfaces, collapsible sidebar, `"The Journey of an Order"` authentication & opening intro (`IntroSplash.tsx`, `AuthShowcase.tsx`), `DepotOrderButton` checkout flow, secure product image upload (`006_product_images.sql`), and idempotent wholesaler demo seed (`db:seed-wholesaler-demo`) are implemented and verified on `feature/premium-ui-ux` / `main`.
- Verified static checks (`typecheck`, `lint`, `build`, `npm audit`) across `backend/` and `frontend/`.
- Verified 25/25 backend tests (8/8 files, including real PostgreSQL concurrency, account, category filter, product image upload/security, and DB constraint tests on `inventory_orders_test`).
- Verified `frontend/npm run test:browser`: 22 screens across 6 widths (`360px`–`1920px`), `WCAG findings: []`, 0 console/5xx errors, and refreshed screenshots in `docs/screenshots/`. See [UI QA](docs/UI_QA_REPORT.md) and [Handoff](HANDOFF.md).
