# Project Progress

## Current Status
- **Completed Phase**: Phase 6 — Basic React + Vite Frontend
- **Next Phase (Awaiting Approval)**: Phase 7 — Final Verification & Documentation Sync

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
  - **SEC-10 (Implemented)**: Isolated Vitest and integration tests to dedicated `inventory_orders_test` database and restricted `test_user` role; added `TEST_DATABASE_URL` & `TEST_MIGRATION_DATABASE_URL`, `setupTestDb.ts` (`db:test-setup`), `migrateTest.ts` (`db:test-migrate`), `testDbGuard.ts`, `test-db-guard.test.ts`, and `README.md`.
  - Updated `backend/package.json` (`zod@^4.6.7`, `vitest@^5.1.2`) and migrated Zod v4 breaking APIs (`ZodType`, `z.flattenError()`).
  - Restricted `docker-compose.yml` PostgreSQL port binding to `127.0.0.1:5432:5432`.
  - Documented dependency remediation in `docs/DEPENDENCY_SECURITY.md`.
  - Pending host execution of `npm run db:test-setup`, `npm run db:test-migrate`, `npm install`, `typecheck`, `lint`, `build`, `npm test`, and `npm audit` in `backend/`.

## Pending Work
- Host verification of `zod@^4.6.7` and `vitest@^5.1.2` (`npm install`, `typecheck`, `lint`, `build`, `npm test`, `npm audit`).
- Remediate approved `SEC-01`–`SEC-09` findings from `docs/SECURITY_AUDIT.md`.
- Phase 7: Final Verification & Documentation Sync

## Known Blockers
- None.
