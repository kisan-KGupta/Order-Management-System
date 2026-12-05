# Technical Interview & Architecture Guide

- **System**: Inventory & Order Management System (`backend/`, `frontend/`, `docker/`)
- **Pre-redesign verified status**: 6/6 test files (22/22 tests) passing against isolated `inventory_orders_test` (`app_db=false`, `test_db=true`); `npm audit` & `npm audit --omit=dev` both report `0` vulnerabilities.

---

## A. Project Overview

- **Problem Statement**: Multi-wholesaler B2B/B2C order management systems require strict inventory consistency under concurrent requests, clear ownership boundaries between wholesalers and customers, and tamper-proof server-side pricing.
- **Business Requirements**:
  - Three roles: `ADMIN`, `WHOLESALER`, `CUSTOMER`.
  - Wholesalers manage their own product catalog, adjust stock with relative deltas, fulfill incoming orders, and view minimal details of customers who ordered from them.
  - Customers self-register, browse active products (with NPR `Rs.` pricing and wholesaler names), place single-wholesaler orders, track status timelines, and cancel before shipping.
  - Admins create Wholesaler accounts, enable/disable user accounts (excluding self-deactivation), view all orders, and inspect audit logs.
- **Technology Stack**:
  - **Backend**: Node.js `v22.18.0`, Express `4.21.2`, TypeScript `5.7.3`, Zod `4.6.7`, `@node-rs/argon2` `2.2.2`, `pg` `8.13.3`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, Vitest `5.1.2` + Supertest `7.0.0`.
  - **Frontend**: React `19.0.0`, Vite `6.1.0`, TypeScript `5.7.3`.
  - **Database**: PostgreSQL 16 (`postgres:16-alpine` via Docker Compose).
- **Important Architectural Decisions**:
  - **Modular Monolith**: Feature modules (`routes` → `controllers` → `services` → `repositories`) in a single Express app so multi-table operations (`orders`, `order_items`, `products`, `stock_movements`, `order_status_history`, `audit_logs`) run inside one ACID PostgreSQL transaction.
  - **Custom PostgreSQL Session Store**: `sessions` table includes `user_id NOT NULL REFERENCES users(id) ON DELETE CASCADE`, enabling instant session revocation when an Admin disables an account.
  - **Exact Monetary Arithmetic**: PostgreSQL `NUMERIC(12, 2)` paired with `BigInt`-cents helpers ([money.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/utils/money.ts))—zero IEEE-754 floating-point math.

---

## B. Architecture & Request Lifecycle

### Actual Folder Structure
```text
backend/
  migrations/                  # 001..004 SQL schema migrations
  src/
    config/                    # env.ts (Zod env + test DB isolation), database.ts (pg Pool)
    controllers/               # authController.ts, adminUserController.ts, productController.ts, orderController.ts
    db/                        # migrate.ts, migrateTest.ts, setupTestDb.ts, testDbGuard.ts, provisionAdmin.ts, resetAdminPassword.ts, seedDev.ts
    middleware/                # auth.ts, csrf.ts, errorHandler.ts, rateLimit.ts, validate.ts
    repositories/              # userRepository.ts, sessionRepository.ts, productRepository.ts, stockMovementRepository.ts, orderRepository.ts, auditLogRepository.ts
    routes/                    # authRoutes.ts, adminUserRoutes.ts, productRoutes.ts, orderRoutes.ts, wholesalerRoutes.ts
    services/                  # authService.ts, adminUserService.ts, productService.ts, orderService.ts
    types/                     # auth.ts, express.d.ts, product.ts, order.ts
    utils/                     # cookies.ts, errors.ts, money.ts, password.ts
    validators/                # authSchemas.ts, adminUserSchemas.ts, productSchemas.ts, orderSchemas.ts
    app.ts                     # Express app wiring
    server.ts                  # HTTP server + graceful shutdown
  tests/                       # health.test.ts, auth.test.ts, products.test.ts, db-constraints.test.ts, orders.integration.test.ts, test-db-guard.test.ts
frontend/
  src/
    api/client.ts              # Centralized fetch client (credentials: 'include', X-CSRF-Token, 401 handler)
    components/                # AuthViews.tsx, AdminDashboard.tsx, WholesalerDashboard.tsx, CustomerDashboard.tsx, OrderDetailPanel.tsx, ui/*
    types/api.ts               # API DTOs
    utils/currency.ts          # NPR formatCurrency ("Rs. 1,450.00")
    App.tsx, main.tsx, styles.css
```

### Layer Responsibilities & Complete Request Lifecycle
1. **Frontend (`client.ts:L33-L79`)**: Sends `fetch` with `credentials: 'include'` and `X-CSRF-Token` on unsafe methods.
2. **Global Express Middleware (`app.ts:L19-L30`)**: `helmet()` → `cors({ origin: env.CORS_ORIGIN, credentials: true })` → `express.json({ limit: '100kb' })` → `cookieParser()` → `authenticateSession`.
3. **Route Guards**: `requireAuth` (`auth.ts:L48`) → `requireRole(...)` (`auth.ts:L56`) → `requireCsrf` (`csrf.ts:L7`) → `validate(...)` (`validate.ts:L10`).
4. **Controller (`*Controller.ts`)**: Extracts validated `req.body` / `req.params` / `req.query` and `req.user!.id`, calls service, returns JSON. Zero SQL.
5. **Service (`*Service.ts`)**: Manages `pool.connect()` transactions (`BEGIN`/`COMMIT`/`ROLLBACK`), ownership checks, business rules, and state transitions.
6. **Repository (`*Repository.ts`)**: Executes 100% parameterized SQL (`$1, $2, ...`) using `pool` or the transaction's `PoolClient`.
7. **Error Handler (`errorHandler.ts:L15-L106`)**: Maps `ZodError` (`400`), `AppError` (`400/401/403/404/409/429`), body-parser `413/400`, and PostgreSQL `23505/23503/23514/40001/40P01` to sanitized JSON `{ error: { code, message } }`.

---

## C. PostgreSQL Schema, Roles & ER Diagram

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ products : owns
  users ||--o{ orders : places_as_customer
  users ||--o{ orders : fulfills_as_wholesaler
  orders ||--|{ order_items : contains
  products ||--o{ order_items : ordered_in
  products ||--o{ stock_movements : tracks
  orders ||--o{ stock_movements : references
  orders ||--o{ order_status_history : records
  users ||--o{ audit_logs : performs
```

- **Tables (`backend/migrations/001`–`004`)**:
  - `users`: `id` (`BIGINT` PK), `email` (`TEXT` UNIQUE, lowercase `CHECK`), `password_hash` (`TEXT`), `full_name`, `role` (`ADMIN|WHOLESALER|CUSTOMER`), `is_active` (`BOOLEAN`), `created_at`, `updated_at`.
  - `sessions`: `sid` (`TEXT` PK), `user_id` (`FK -> users ON DELETE CASCADE`), `data` (`JSONB` storing `csrfToken`), `expires_at` (`TIMESTAMPTZ`), `created_at`.
  - `products`: `id` (`BIGINT` PK), `wholesaler_id` (`FK -> users`), `sku`, `name`, `description`, `price` (`NUMERIC(12,2) CHECK (price > 0)`), `stock_quantity` (`INTEGER CHECK (stock_quantity >= 0)`), `deleted_at`, `created_at`, `updated_at`. Partial unique index `uq_products_wholesaler_sku_active` on `(wholesaler_id, sku) WHERE deleted_at IS NULL`.
  - `orders`: `id` (`BIGINT` PK), `customer_id`, `wholesaler_id`, `status` (`PENDING|CONFIRMED|SHIPPED|DELIVERED|CANCELLED`), `total_amount` (`NUMERIC(12,2) >= 0`), `idempotency_key`, `created_at`, `updated_at`. Unique `uq_orders_customer_idempotency (customer_id, idempotency_key)`.
  - `order_items`: `id`, `order_id` (`FK -> orders ON DELETE CASCADE`), `product_id`, `quantity (> 0)`, `unit_price (> 0)`, `line_total (= ROUND(quantity * unit_price, 2))`, unique `(order_id, product_id)`.
  - `stock_movements`: `id`, `product_id`, `order_id` (nullable), `actor_user_id`, `movement_type` (`INITIAL|ADJUSTMENT|ORDER_DEDUCTION|ORDER_CANCELLATION`), `quantity_delta (<> 0)`, `balance_after (>= 0)`, `reason`, `created_at`.
  - `order_status_history`: `id`, `order_id`, `from_status`, `to_status`, `changed_by_user_id`, `note`, `created_at`.
  - `audit_logs`: `id`, `actor_user_id`, `action`, `entity_type`, `entity_id`, `metadata` (`JSONB`), `ip_address`, `created_at`.
- **Database Roles**:
  - `postgres`: Owner role used only for migrations (`MIGRATION_DATABASE_URL`, `TEST_MIGRATION_DATABASE_URL`).
  - `app_user`: `NOSUPERUSER` DML-only role for `inventory_orders` (revoked from `inventory_orders_test`).
  - `test_user`: `NOSUPERUSER` DML-only role for `inventory_orders_test` (revoked from `inventory_orders` and `PUBLIC` connect revoked).

---

## D. Implemented REST APIs

| Method & Path | Auth & Roles | Purpose & Ownership | Source |
| :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | DB connectivity check | [app.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/app.ts) |
| `POST /api/auth/register` | Public | Customer self-registration (`role` hardcoded `CUSTOMER`, `.strict()` rejects `role`) | [authRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/authRoutes.ts) |
| `POST /api/auth/login` | Public + RateLimit | Argon2id login, regenerates `sid`, sets `HttpOnly` cookie, returns `csrfToken` | [authRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/authRoutes.ts) |
| `POST /api/auth/logout` | Auth + CSRF | Deletes session in PG and clears cookie (`204`) | [authRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/authRoutes.ts) |
| `GET /api/auth/me` | Auth | Returns active `user` and `csrfToken` | [authRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/authRoutes.ts) |
| `POST /api/admin/wholesalers` | `ADMIN` + CSRF | Creates `WHOLESALER` account + `WHOLESALER_CREATED` audit log | [adminUserRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/adminUserRoutes.ts) |
| `GET /api/admin/users` | `ADMIN` | Lists users (no `passwordHash`), filterable by `role`, `isActive` | [adminUserRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/adminUserRoutes.ts) |
| `PATCH /api/admin/users/:id/status` | `ADMIN` + CSRF | Enables/disables user (blocks self-deactivation), revokes sessions on disable | [adminUserRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/adminUserRoutes.ts) |
| `GET /api/admin/audit-logs` | `ADMIN` | Paginated `audit_logs` (`actorUserId`, `action`, `page`, `limit`) | [adminUserRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/adminUserRoutes.ts) |
| `GET /api/products` | Auth | Active products (`deleted_at IS NULL AND u.is_active = TRUE`) with `wholesalerName`, `search`, `wholesalerId`, `inStock`, `page`, `limit` | [productRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/productRoutes.ts) |
| `GET /api/products/:id` | Auth | Single active product + `wholesalerName` | [productRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/productRoutes.ts) |
| `POST /api/products` | `WHOLESALER` + CSRF | Creates product (`wholesalerId` from `req.user.id`), `INITIAL` movement | [productRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/productRoutes.ts) |
| `PATCH /api/products/:id` | `WHOLESALER` + CSRF | Updates `name`/`description`/`price` only, SQL-scoped to `wholesaler_id` | [productRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/productRoutes.ts) |
| `DELETE /api/products/:id` | `WHOLESALER` + CSRF | Soft-deletes product (`deleted_at = NOW()`), SQL-scoped to `wholesaler_id` | [productRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/productRoutes.ts) |
| `POST /api/products/:id/stock-adjustments` | `WHOLESALER` + CSRF | Locks row (`FOR UPDATE`), checks `newStock >= 0`, records `ADJUSTMENT` | [productRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/productRoutes.ts) |
| `GET /api/products/:id/stock-movements` | `WHOLESALER` (owner) / `ADMIN` | Paginated `stock_movements` | [productRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/productRoutes.ts) |
| `POST /api/orders` | `CUSTOMER` + CSRF | Atomic order creation, `ORDER BY p.id ASC FOR UPDATE OF p`, `BigInt` pricing, `Idempotency-Key` | [orderRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/orderRoutes.ts) |
| `GET /api/orders` | Auth | Scoped by role (`customer_id`, `wholesaler_id`, or all for `ADMIN`) | [orderRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/orderRoutes.ts) |
| `GET /api/orders/:id` | Owner / `ADMIN` | Order items + `statusHistory` | [orderRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/orderRoutes.ts) |
| `PATCH /api/orders/:id/status` | `WHOLESALER` (owner) + CSRF | Enforces `PENDING -> CONFIRMED -> SHIPPED -> DELIVERED` under `FOR UPDATE` | [orderRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/orderRoutes.ts) |
| `POST /api/orders/:id/cancel` | Owner / `ADMIN` + CSRF | Locks order `FOR UPDATE`, restores stock once if `PENDING`/`CONFIRMED` | [orderRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/orderRoutes.ts) |
| `GET /api/wholesaler/customers` | `WHOLESALER` | Distinct customers (`id`, `fullName`, `email`) who ordered from this wholesaler | [wholesalerRoutes.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/wholesalerRoutes.ts) |

---

## E. Authentication & Security Controls

- **Password Hashing**: `@node-rs/argon2` (`Algorithm.Argon2id`) in [password.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/utils/password.ts), with `verifyDummyPassword` to equalize timing on unknown emails.
- **Sessions & Cookies**: 32-byte random `sid` in PostgreSQL `sessions`, `HttpOnly`, `SameSite=Lax`, `Secure` in production ([cookies.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/utils/cookies.ts)). Login regenerates `sid`; logout and account deactivation delete sessions.
- **CSRF**: Synchronizer token stored in `sessions.data.csrfToken`, validated via `X-CSRF-Token` + `crypto.timingSafeEqual` ([csrf.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/middleware/csrf.ts)).
- **Confirmed Limitations**: Tracked as `SEC-01`–`SEC-09` in [SECURITY_AUDIT.md](file:///d:/Inventory_&_Orders_Management_System/docs/SECURITY_AUDIT.md) (e.g., registration lacks rate limiting, `GET /api/admin/users` and `GET /api/wholesaler/customers` lack pagination).

---

## F. Order & Inventory Concurrency Workflow

1. **Duplicate Product Aggregation & Sorting**: `normalizeOrderItems` ([orderService.ts:L37](file:///d:/Inventory_&_Orders_Management_System/backend/src/services/orderService.ts#L37)) sums duplicate `productId` quantities and sorts by `BigInt(productId)` ascending.
2. **Deterministic Locking**: `lockProductsByIdsForUpdate` runs `ORDER BY p.id ASC FOR UPDATE OF p`, preventing multi-item circular deadlocks.
3. **Race-Safe Idempotency**: Checks `(customer_id, idempotency_key)` inside the transaction; if two concurrent requests race before commit, the loser catches PostgreSQL `23505` (`uq_orders_customer_idempotency`), rolls back its aborted transaction (zero stock deducted), reads the committed order, and returns `200` if payload matches or `409` if different.
4. **Once-Only Cancellation**: `cancelOrder` locks `orders` (`FOR UPDATE`) first, checks `PENDING`/`CONFIRMED`, locks `products` ascending, restores stock, writes `ORDER_CANCELLATION` movement, and sets `CANCELLED`.

---

## G. Frontend Architecture

- **API Client ([client.ts](file:///d:/Inventory_&_Orders_Management_System/frontend/src/api/client.ts))**: Sends cookies (`credentials: 'include'`), attaches `X-CSRF-Token` on mutations, clears state on `401`.
- **Shared UI (`frontend/src/components/ui/`)**: `AppShell` (graphite rail, horizontal workspace navigation, mobile dialog drawer), `DataTable`, `StatusBadge`, `Modal`, `ConfirmDialog`, `AlertBanner`, `Pagination`.
- **Currency ([currency.ts](file:///d:/Inventory_&_Orders_Management_System/frontend/src/utils/currency.ts))**: `formatCurrency` displays `Rs. 1,450.00` / `Rs. 16,500.00`.
- **Cart**: Preserves internal `idempotencyKey` across retries (hidden from UI), prompts `ConfirmDialog` before switching wholesalers, and refreshes catalogue on `409` stock conflicts.

---

## H. Interview Preparation (30 Q&As + 5-Minute Demo)

### 30 Likely Technical Interview Questions
1. **Why a modular monolith instead of microservices?** Single PostgreSQL ACID transactions across `orders`, `order_items`, `products`, `stock_movements`, and `order_status_history` without distributed 2PC complexity (`app.ts`, `orderService.ts`).
2. **Why store sessions in PostgreSQL instead of JWTs?** Immediate revocation on logout or Admin deactivation (`DELETE FROM sessions WHERE user_id = $1` in `adminUserService.ts`).
3. **Why Argon2id over bcrypt?** Memory-hard resistance against GPU/ASIC cracking (`@node-rs/argon2` in `password.ts`).
4. **How do you prevent email enumeration on login?** Identical `401 Invalid email or password` for missing email, wrong password, or disabled account, plus `verifyDummyPassword` (`authService.ts`).
5. **How do you prevent session fixation?** `login` deletes any existing `sid` cookie's DB row and generates a fresh 32-byte `sid` (`authService.ts:L52-L56`).
6. **How does CSRF protection work?** Synchronizer token in `sessions.data.csrfToken`, verified against `X-CSRF-Token` via `crypto.timingSafeEqual` (`csrf.ts`).
7. **Why `SameSite=Lax` + CSRF token?** Defense-in-depth: `SameSite=Lax` blocks cross-site POST cookies in modern browsers while `X-CSRF-Token` protects against any same-site/legacy bypass.
8. **How do you prevent mass assignment / role escalation on registration?** `registerSchema` uses `.strict()` (`authSchemas.ts`) and `authService.registerCustomer` hardcodes `role: 'CUSTOMER'`.
9. **How do you prevent BOLA/IDOR on products?** `WHERE id = $1 AND wholesaler_id = $2 AND deleted_at IS NULL` in SQL (`productRepository.ts`).
10. **How do you prevent BOLA/IDOR on orders?** `getOrderById`, `cancelOrder`, and `updateOrderStatus` verify `customerId`/`wholesalerId`/`ADMIN` (`orderService.ts`).
11. **Why separate `PATCH /api/products/:id` from `POST /api/products/:id/stock-adjustments`?** Relative stock deltas (`+25`, `-5`) prevent lost updates and enforce `stock_movements` auditability (`productSchemas.ts`).
12. **How do you prevent overselling under concurrent orders?** `SELECT ... FOR UPDATE OF p` locks product rows inside a transaction, combined with `CHECK (stock_quantity >= 0)` (`productRepository.ts`, `002_create_products.sql`).
13. **How do you prevent deadlocks in multi-item orders?** `normalizeOrderItems` sorts `productId`s ascending (`ORDER BY p.id ASC FOR UPDATE OF p`) so all transactions acquire locks in identical order.
14. **How do you handle a cancel-vs-ship race condition?** Both `cancelOrder` and `updateOrderStatus` acquire `SELECT ... FROM orders WHERE id = $1 FOR UPDATE` first (`orderService.ts`).
15. **How is idempotency race-safe?** Unique constraint `uq_orders_customer_idempotency`; if two requests race, the loser catches `23505`, rolls back, reads the committed order, and checks payload equivalence (`orderService.ts:L226-L242`).
16. **Why avoid floating-point math for money?** IEEE-754 floats lose precision (`0.1 + 0.2 !== 0.3`); backend uses `NUMERIC(12,2)` + `BigInt` cents (`money.ts`).
17. **What happens if a wholesaler soft-deletes a product that is in a `PENDING` order?** New orders are blocked (`isDeleted`), but `cancelOrder` uses `restoreProductStock` without filtering `deleted_at IS NULL` so stock still restores cleanly.
18. **What happens if an Admin disables a wholesaler?** Their sessions are deleted (`adminUserService.ts`), `listActiveProducts` hides their products (`u.is_active = TRUE`), and `placeOrder` rejects their products (`!product.wholesalerIsActive`).
19. **Why use a non-superuser `app_user` role?** Limits blast radius if SQLi ever occurred—`app_user` cannot `DROP TABLE` or `TRUNCATE` (`init-roles.sql`).
20. **How did you isolate the test database (`SEC-10`)?** Separate `inventory_orders_test` DB, `test_user` role revoked from `inventory_orders`, `vitest.config.ts` requires `TEST_DATABASE_URL`, and `assertSafeTestDatabase` checks `SELECT current_database()` before `DELETE`s (`testDbGuard.ts`).
21. **Why disable `fileParallelism` in Vitest?** Integration tests share `inventory_orders_test` and reset tables in `beforeEach`; sequential file execution prevents cross-file interference (`vitest.config.ts`).
22. **Why `order_items.unit_price` snapshot?** Future `PATCH /api/products/:id` price updates must not retroactively alter historical orders (`003_create_orders_and_order_items.sql`).
23. **How are `stock_movements` and `audit_logs` guaranteed consistent with mutations?** They use the same `PoolClient` inside the same `BEGIN`/`COMMIT` transaction.
24. **How do you prevent stack trace leakage?** `errorHandler.ts` maps known errors and logs only `err.message` on `500`, returning a generic message.
25. **How does `validate.ts` work?** Middleware parses `req.body`, `req.params`, and `req.query` with Zod before controllers run, forwarding `ZodError` to `errorHandler`.
26. **Why `ORDER BY ... LIMIT ... OFFSET` on browse endpoints?** Prevents unbounded memory/DB load (`listActiveProducts`, `listOrders`, `listAuditLogs`).
27. **How does the frontend preserve idempotency?** `CustomerDashboard.tsx` generates a UUID per cart state, keeps it on retries, and rotates it only on cart edit or order success.
28. **Why doesn't the frontend enforce permissions alone?** Role-based UI is UX only; every API endpoint enforces `requireAuth`, `requireRole`, and ownership on the server.
29. **What security gaps remain (`SEC-01`–`SEC-09`)?** Registration rate limiting (`SEC-01`), `trust proxy` (`SEC-02`), pagination on `/api/admin/users` & `/api/wholesaler/customers` (`SEC-03`), `ILIKE` wildcard escaping (`SEC-04`), 32-bit int bounds (`SEC-05`), expired session cleanup (`SEC-06`).
30. **What would you improve next in production?** Remediate `SEC-01`–`SEC-06`, add Redis-backed distributed rate limiting, structured JSON logging, and automated CI running `orders.integration.test.ts`.

### 5-Minute Project Demonstration Sequence
1. **Architecture & Security (1 min)**: Show `docker-compose.yml` (`127.0.0.1:5432`), `migrations/001`–`004`, and `orderService.ts` (`FOR UPDATE` + `BigInt` cents).
2. **Admin Flow (1 min)**: Sign in as Admin → Overview KPIs → User Management (create/toggle wholesaler) → Audit Logs.
3. **Wholesaler Flow (1 min)**: Sign in as `ramesh.electronics@dev.local` → Products & Inventory (`Rs.` NPR prices, stock adjustment + movement ledger).
4. **Customer Flow (1.5 min)**: Register/sign in as Customer → Browse Products (wholesaler names, search/filter) → Add to Cart → Place Order → Track visual timeline.
5. **Automated Concurrency Tests (0.5 min)**: Show `orders.integration.test.ts` + `testDbGuard.ts` (`inventory_orders_test` isolation).

## Redesign demonstration

Sign in as a customer, open a product, change quantity, review the cart and place one supplier order. In the supplier workspace, inspect that order and confirm the next status. The detail view keeps price snapshots and a chronological history. As Admin, create a wholesaler and inspect its account status. Finish with a password change and demonstrate that the previous session no longer authenticates.

The UI loads role dashboards on demand. Dashboard charts query seven days of persisted orders with role ownership in SQL. Native dialogs supply modal focus behavior. The catalogue filters and sorts before pagination. See [the QA record](UI_QA_REPORT.md) for actual checks.
