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
- [ ] Implement Argon2id password hashing and PostgreSQL-backed `sessions` middleware
- [ ] Implement `POST /api/auth/register` (Customer only), `login`, `logout`, `me`
- [ ] Implement `requireAuth` and `requireRole` middleware
- [ ] Implement Admin endpoints (`POST /api/admin/wholesalers`, `GET /api/admin/users`, `PATCH /api/admin/users/:id/status`, `GET /api/admin/audit-logs`)
- [ ] Write Vitest + Supertest tests for auth flows, privilege escalation prevention, and RBAC

## Phase 4: Products & Inventory Management (Day 2 — Morning)
- [ ] Implement `products` repository, service, controller, routes, and Zod schemas
- [ ] Enforce wholesaler ownership on create, update, soft-delete, and stock adjustments
- [ ] Implement atomic relative stock adjustments (`+/- delta`) with `stock_movements` logging
- [ ] Write automated tests for product CRUD, soft delete, ownership boundaries, and negative stock prevention

## Phase 5: Orders, Transactions & Concurrency Control (Day 2 — Afternoon/Evening)
- [ ] Implement `POST /api/orders` with single-client transaction, `ORDER BY id FOR UPDATE`, single-wholesaler check, server-side pricing, `idempotency_key`, `stock_movements`, and `order_status_history`
- [ ] Implement `GET /api/orders`, `GET /api/orders/:id`, and `GET /api/wholesaler/customers` with strict ownership/data minimization
- [ ] Implement `PATCH /api/orders/:id/status` (state machine) and `POST /api/orders/:id/cancel` (locked, exactly-once stock restoration)
- [ ] Write comprehensive tests: business logic, BOLA/ownership boundaries, state machine, idempotency, and concurrent ordering (`Promise.all`)

## Phase 6: Basic React + Vite Frontend (Day 3 — Morning/Afternoon)
- [ ] Initialize `frontend/` (React + Vite + TypeScript)
- [ ] Implement login/register views and session context
- [ ] Implement basic role-based views (Customer catalog/orders, Wholesaler products/stock/orders/customers, Admin users/orders/audit logs)

## Phase 7: Final Verification & Documentation Sync (Day 3 — Late Afternoon)
- [ ] Run full Vitest + Supertest suite and TypeScript (`tsc --noEmit`) checks
- [ ] Verify `docs/` matches implemented routes, schemas, and test results
- [ ] Finalize `AI_USAGE.md` and `PROGRESS.md`
