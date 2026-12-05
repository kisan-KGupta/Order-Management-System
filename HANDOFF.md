# Local handoff

The redesign lives on `feature/premium-ui-ux`. The application uses the existing PostgreSQL service, Express API, and Vite frontend. Full visual and accessibility verification is recorded in [UI QA](docs/UI_QA_REPORT.md).

## Current Status — COMPLETED AND VERIFIED

- **Backend Static Checks & Audits**: `npm run typecheck`, `npm run lint`, `npm run build`, `npm audit` (0 vulnerabilities), and `npm audit --omit=dev` (0 vulnerabilities) all passed.
- **Backend Test Suite (7/7 files, 24/24 tests passing against `inventory_orders_test`)**:
  - `tests/auth.test.ts` (5), `tests/products.test.ts` (3), `tests/health.test.ts` (3), `tests/test-db-guard.test.ts` (5), `tests/db-constraints.test.ts` (1), `tests/orders.integration.test.ts` (5), `tests/account.integration.test.ts` (2, including category+search+sort+inStock+pagination regression).
- **Frontend Static Checks & Audits**: `npm run typecheck`, `npm run lint`, `npm run build`, and `npm audit` (0 vulnerabilities) all passed.
- **Playwright + Axe Browser QA (`npm run test:browser`)**: **PASS** — 22 screens across 6 viewport widths (`360px`, `390px`, `768px`, `1024px`, `1440px`, `1920px`), `WCAG findings: []`, 0 console/page/5xx errors, Geist font loaded, and refreshed screenshots (including `"The Journey of an Order"` login/registration views) saved in `docs/screenshots/`.

## Start the application

From PowerShell in the repository root (with Docker Desktop running):

```powershell
docker compose up -d
Set-Location backend
npm ci
npm run db:migrate
npm run dev
```

In a second PowerShell window from the repository root:

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to http://localhost:4000. `IOMS_API_ORIGIN` can override the development proxy for isolated testing.

## Local credentials and demonstration products

This workstation already has the root `.env`, a provisioned Admin, and the populated catalogue. Sign in using `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the ignored local `.env`. The authorized repair aligned the configured email with the existing database account, verified the replacement Argon2id hash, revoked previous Admin sessions, and wrote `ADMIN_PASSWORD_RESET`. The Admin's database ID and email were preserved.

The seeded customer is `customer1@dev.local` and a seeded supplier is `ramesh.electronics@dev.local`. These accounts use the locally configured `DEV_SEED_PASSWORD` when first created. Repeating the seed preserves existing passwords. Public registration creates customers only. Administrators create wholesalers with an initial password and the recipient can change it in Account settings.

For a fresh development installation, copy `.env.example` to a private root `.env`, configure the application and test database URLs, and supply unique local passwords. From `backend`, use `npm run db:provision-admin` once, and `npm run db:seed-dev` with `NODE_ENV=development`. Re-running the catalogue seed preserves orders and existing stock, including archived listings. For owner-operated recovery use `npm run db:reset-admin-password` in an interactive terminal. No outbound recovery email service is configured.

## Repeat verification (Windows PowerShell)

Run database and browser suites sequentially because both use the dedicated `inventory_orders_test` database:

```powershell
docker compose up -d
Set-Location backend
npm run db:test-setup
npm run db:test-migrate
npm test
Set-Location ..\frontend
npm run test:browser
```

Run `npm run typecheck`, `npm run lint`, `npm run build`, and `npm audit` in each package. Also run `npm audit --omit=dev` in `backend`. Existing security findings are tracked in `docs/SECURITY_AUDIT.md`.
