# AI Usage Log

This file maintains an honest, transparent record of AI assistance and the developer's own contributions throughout the assignment.

## Guidelines
- Never fabricate Git history or hide AI involvement.
- Record what the AI drafted or explained, and what the developer implemented, modified, reviewed, or verified.

## Log

### Phase 0: Project Rules & Persistent Context
- **AI Assistance**:
  - Structured and created `PROJECT_RULES.md`, `TASKS.md`, `PROGRESS.md`, `AI_USAGE.md`, `GEMINI.md`, and initial `docs/` files.
- **Developer Contributions**:
  - Defined assignment scope, technology stack, 24 engineering rules, and mentoring workflow.

### Phase 1: Requirements Analysis & System Architecture
- **AI Assistance**:
  - Drafted requirements, RBAC matrix, workflows, modular monolith architecture, Mermaid ER diagram, 8-table PostgreSQL schema, REST API contracts, initial threat model, and 3-day phased plan across `docs/` and `TASKS.md`.
  - Identified concurrency, deadlock, idempotency, and soft-deletion edge cases.
- **Developer Contributions**:
  - Provided core business decisions (multi-wholesaler model, single-wholesaler orders, soft delete, relative stock adjustments, order state machine, admin/wholesaler/customer boundaries).

### Phase 2: Project Foundation & PostgreSQL Database Layer
- **AI Assistance**:
  - Scaffolded `backend/` and `frontend/` TypeScript/ESLint/Prettier/Vitest configurations, Docker Compose with non-superuser `app_user`, Zod env validation, `pg` pool, centralized error handler, `/api/health`, versioned SQL migrations (`001`–`004`), `provisionAdmin.ts`, `seedDev.ts`, and constraint integration tests.
  - Resolved Windows `&` directory path `.cmd` shim issue by invoking Node CLI entrypoints directly in `package.json` scripts and using `@node-rs/argon2`.
- **Developer Contributions**:
  - Specified `NUMERIC(12, 2)` monetary storage, non-superuser DB role, customer-scoped idempotency key, and Docker/lint/test verification requirements.

### Phases 3–8: Core Modules, Frontend, Security Audit & SEC-10 Test DB Isolation
- **AI Assistance**:
  - Implemented Auth/RBAC/CSRF (Phase 3), Products/Inventory (Phase 4), Orders/Concurrency/Idempotency (Phase 5), React + Vite Frontend (Phase 6), read-only Security Audit (`docs/SECURITY_AUDIT.md`), Dependency Remediation (`docs/DEPENDENCY_SECURITY.md`), and **SEC-10** dedicated `inventory_orders_test` database isolation (`test_user`, `setupTestDb.ts`, `migrateTest.ts`, `testDbGuard.ts`, `test-db-guard.test.ts`, `README.md`).
- **Developer Contributions**:
  - Executed host PostgreSQL tests (`npm test`), identified the `inventory_orders` test-data leakage issue, approved **SEC-10** isolation first, and directed all security audit and remediation priorities.

## Premium interface redesign

Codex read the installed Unslop instructions, audited the initial UI and implemented the role workspaces, account APIs, expanded demo catalogue and browser checks. The user approved Modern Graphite and Geist, and explicitly authorized the local Admin credential correction. Product and dispatch photography use original built-in ImageGen outputs. [Image provenance](docs/PRODUCT_MEDIA.md) and [QA](docs/UI_QA_REPORT.md) document the assets, verification and remaining limits.

### Antigravity Continuation & Final Polish
- Resolved dashboard loading-state races and duplicate fetch loops (`WholesalerDashboard.tsx`, `AdminDashboard.tsx`, `CustomerDashboard.tsx`) and mobile order tracking wrapping (`styles.css`).
- Redesigned the authentication left panel with the animated Modern Graphite `AuthShowcase` (`AuthShowcase.tsx`, `AuthViews.tsx`) and verified live login/session/logout across all 3 roles.
- Implemented the shared collapsible sidebar (`AppShell.tsx`), expanded Wholesaler/Admin overview KPIs and order status distribution, `DepotOrderButton` (`DepotOrderButton.tsx`) with real async API confirmation, category-based store/rack product cards (`ProductShelfCard.tsx`, `ProductHoverPanel.tsx`, `CategoryDisplayVariantResolver.ts`), secure `multer` + `sharp` product image upload (`006_product_images.sql`, `imageStorage.ts`, `upload.ts`, `ProductMediaManager.tsx`), and idempotent wholesaler demo seeding (`seedWholesalerDemo.ts`).
- Verified `8/8` backend test files (`25/25` tests against `inventory_orders_test`), `0` dependency vulnerabilities, and `22/22` browser QA screens across `6` widths (`360px`–`1920px`) with `WCAG findings: []`.
