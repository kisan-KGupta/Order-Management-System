# Development Tasks Checklist (3-Day Assignment Plan)

> **Note**: Do not start a phase without explicit approval. Before each phase, read `PROJECT_RULES.md` and `PROGRESS.md`.

## Phase 0: Project Rules & Persistent Context
- [x] Create `PROJECT_RULES.md`, `TASKS.md`, `PROGRESS.md`, `AI_USAGE.md`
- [x] Create `docs/` specification files
- [x] Configure always-active Antigravity workspace rule (`GEMINI.md`)

## Phase 1: Requirements Analysis & System Architecture (Day 1 — Morning)
- [x] Document functional/non-functional requirements, assumptions, RBAC matrix, and workflows (`docs/REQUIREMENTS.md`)
- [x] Design modular monolith, transaction stock deduction/cancellation, concurrency, and idempotency (`docs/ARCHITECTURE.md`)
- [x] Design PostgreSQL ER diagram, 8 tables (`users`, `sessions`, `products`, `orders`, `order_items`, `stock_movements`, `order_status_history`, `audit_logs`), constraints, and indexes (`docs/DATABASE.md`)
- [x] Define REST API endpoints and request/response contracts (`docs/API.md`)
- [x] Create initial threat model (`docs/SECURITY.md`)

## Phase 2: Backend Project Setup & Database Schema (Day 1 — Afternoon)
- [x] Initialize `backend/` (Node.js, Express, TypeScript, Zod, `pg`, Vitest, Supertest) and `frontend/` (React, Vite, TypeScript)
- [x] Configure `.gitignore`, `.env.example`, env validation, `pg` pool, Docker Compose, non-superuser `app_user` role, `/api/health`, ESLint, Prettier, and error handler
- [x] Write versioned SQL migrations for all 8 tables, constraints (`NUMERIC(12,2)`, non-negative stock, positive quantities, customer-scoped idempotency), and indexes
- [x] Write secure initial Admin bootstrap CLI script (`provisionAdmin.ts`) and optional development seed script (`seedDev.ts`)
- [x] Add and execute integration tests for database constraints and health endpoint

## Phase 3: Authentication, Sessions & Admin User Management (Day 1 — Evening)
- [x] Implement Argon2id password hashing and PostgreSQL-backed `sessions` middleware
- [x] Implement `POST /api/auth/register` (Customer only), `login`, `logout`, `me`
- [x] Implement `requireAuth` and `requireRole` middleware
- [x] Implement Admin endpoints (`POST /api/admin/wholesalers`, `GET /api/admin/users`, `PATCH /api/admin/users/:id/status`, `GET /api/admin/audit-logs`)
- [x] Write Vitest + Supertest tests for auth flows, privilege escalation prevention, and RBAC

## Phase 4: Products & Inventory Management (Day 2 — Morning)
- [x] Implement `products` repository, service, controller, routes, and Zod schemas
- [x] Enforce wholesaler ownership on create, update, soft-delete, and stock adjustments
- [x] Implement atomic relative stock adjustments (`+/- delta`) with `stock_movements` logging
- [x] Write automated tests for product CRUD, soft delete, ownership boundaries, and negative stock prevention

## Phase 5: Orders, Transactions & Concurrency Control (Day 2 — Afternoon/Evening)
- [x] Implement `POST /api/orders` with single-client transaction, `ORDER BY id FOR UPDATE`, single-wholesaler check, server-side pricing, `idempotency_key`, `stock_movements`, and `order_status_history`
- [x] Implement `GET /api/orders`, `GET /api/orders/:id`, and `GET /api/wholesaler/customers` with strict ownership/data minimization
- [x] Implement `PATCH /api/orders/:id/status` (state machine) and `POST /api/orders/:id/cancel` (locked, exactly-once stock restoration)
- [x] Write comprehensive tests: business logic, BOLA/ownership boundaries, state machine, idempotency, and concurrent ordering (`Promise.all`)

## Phase 6: Basic React + Vite Frontend (Day 3 — Morning/Afternoon)
- [x] Initialize `frontend/` (React + Vite + TypeScript)
- [x] Implement login/register views and session context
- [x] Implement basic role-based views (Customer catalog/orders, Wholesaler products/stock/orders/customers, Admin users/orders/audit logs)

## Phase 7: Final Verification & Documentation Sync (Day 3 — Late Afternoon)
- [x] Run full Vitest + Supertest suite against `inventory_orders_test` and TypeScript (`tsc --noEmit`) checks (22/22 tests, 6/6 files, 0 audit vulnerabilities)
- [x] Verify `docs/` matches implemented routes, schemas, and test results
- [x] Finalize `AI_USAGE.md` and `PROGRESS.md`

## Premium interface redesign

The phase record, acceptance checks and verified visual QA results are tracked in [UI QA](docs/UI_QA_REPORT.md) and [handoff](HANDOFF.md).
