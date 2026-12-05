# Independent Application Security Audit Report (Phase 8)

- **System**: Inventory & Order Management System (`backend/` + `frontend/` + PostgreSQL)
- **Audit Mode**: Read-only independent review (no application code modified, no commits, no destructive DB operations)
- **Standards Referenced**: OWASP API Security Top 10 (2023), PostgreSQL least-privilege & transaction safety practices

---

## 1. Executive Summary Across All 7 Audit Areas

| Audit Area | Assessment Summary |
| :--- | :--- |
| **1. Authentication** | Strong `@node-rs/argon2` (Argon2id) hashing, timing-equalized dummy verification on unknown emails, PostgreSQL-backed `sessions`, session regeneration on login, immediate session revocation on logout and deactivation, `HttpOnly`/`SameSite=Lax`/prod-`Secure` cookies. **Gap**: `POST /api/auth/register` lacks rate limiting and leaks `409` account existence (`SEC-01`); `trust proxy` is unset (`SEC-02`); expired sessions lack periodic cleanup (`SEC-06`). |
| **2. Authorization** | `requireAuth` and `requireRole` enforce RBAC; product updates/deletes/stock adjustments enforce `wholesaler_id = $2` in SQL; order reads/updates/cancellations check ownership/`ADMIN`; `/api/wholesaler/customers` joins `orders` strictly by `wholesaler_id`. |
| **3. API Security** | 100% parameterized SQL; Zod `.strict()` schemas block mass assignment; `X-CSRF-Token` verified with `crypto.timingSafeEqual`; React auto-escaping prevents XSS; Helmet, restricted CORS, `100kb` JSON limit, and sanitized `errorHandler`. **Gaps**: Unbounded `GET /api/admin/users` and `GET /api/wholesaler/customers` (`SEC-03`); unescaped `ILIKE` wildcards (`SEC-04`); 32-bit PG integer overflow on `initialStock`/`quantityDelta` (`SEC-05`). |
| **4. PostgreSQL Security** | Separate `app_user` (`NOSUPERUSER`, DML-only) and migration owner (`MIGRATION_DATABASE_URL`); `CHECK` constraints (`price > 0`, `stock_quantity >= 0`, `quantity > 0`, `line_total = ROUND(quantity * unit_price, 2)`), `FOREIGN KEY`s, `.env` gitignored and not tracked. **Gap**: `docker/postgres/init-roles.sql` contains a placeholder password `change_me_app_password` (`SEC-07` Potential Risk if reused outside local dev). |
| **5. Inventory & Order Integrity** | Single-client transactions, ascending `productId` `SELECT ... FOR UPDATE` locking, `orders` row `FOR UPDATE` locking, `BigInt`-cents exact arithmetic, race-safe `23505` idempotency fallback, atomic cancellation with once-only stock restoration, strict state machine. **Gap**: `Idempotency-Key` is optional for non-UI API clients (`SEC-08` Potential Risk). |
| **6. Repository security** | `.gitignore` excludes `.env`, `node_modules/`, `dist/`; `git ls-files .env*` confirms only `.env.example` is tracked; `docker-compose.yml` now binds PostgreSQL to `127.0.0.1:5432:5432`. **Dependency Remediation**: `zod` (`^4.6.7`) and `vitest` (`^5.1.2`) updated in `backend/package.json` (see [DEPENDENCY_SECURITY.md](file:///d:/Inventory_&_Orders_Management_System/docs/DEPENDENCY_SECURITY.md)); pending host `npm install` + `npm audit`. |
| **7. Testing & Verification** | `backend` and `frontend` `typecheck`, `lint`, and `build` all pass (`0` errors). `vitest` (`npm test`) could not execute in the sandbox due to `EACCES 127.0.0.1` socket restrictions (last host-terminal run prior to `GET /api/admin/audit-logs` passed 5/5 suites, 17/17 tests). |

---

## 2. Confirmed Vulnerabilities & Weaknesses

### SEC-10: Integration Tests Executed Destructive `DELETE`s Against Application Database (High — Verified & Resolved)
- **Severity**: High
- **Affected File and Line**: [backend/vitest.config.ts](file:///d:/Inventory_&_Orders_Management_System/backend/vitest.config.ts), [backend/src/config/env.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/config/env.ts), [backend/tests/orders.integration.test.ts](file:///d:/Inventory_&_Orders_Management_System/backend/tests/orders.integration.test.ts), [backend/tests/db-constraints.test.ts](file:///d:/Inventory_&_Orders_Management_System/backend/tests/db-constraints.test.ts)
- **Root Cause**: `vitest.config.ts` defaulted `DATABASE_URL` to `inventory_orders` and `orders.integration.test.ts` ran `DELETE FROM` across all 8 tables in `beforeEach` without verifying `current_database()`.
- **Impact**: Running `npm test` wiped application users (including provisioned Admins), products, sessions, orders, and audit logs in `inventory_orders` and left test accounts (`*@test.local`) behind.
- **Remediation Applied**:
  - Added dedicated `inventory_orders_test` database and restricted `test_user` role (revoked from `inventory_orders`; `app_user` revoked from `inventory_orders_test`) in `docker/postgres/init-roles.sql`, `docker/postgres/02-init-test-db.sql`, and `backend/src/db/setupTestDb.ts` (`npm run db:test-setup`).
  - Configured `TEST_DATABASE_URL` and `TEST_MIGRATION_DATABASE_URL` in `.env.example`; updated `vitest.config.ts` (`fileParallelism: false`) and `env.ts` so `NODE_ENV=test` strictly requires `TEST_DATABASE_URL` targeting `inventory_orders_test` and never falls back to `DATABASE_URL`.
  - Added `backend/src/db/migrateTest.ts` (`npm run db:test-migrate`) and `assertSafeTestDatabase()` in `backend/src/db/testDbGuard.ts`, enforced before migrations and destructive `DELETE` operations in `orders.integration.test.ts` and `db-constraints.test.ts`.
  - Added unit tests in `backend/tests/test-db-guard.test.ts`.

### SEC-01: Unthrottled Registration Endpoint Enables Account Enumeration & Resource Abuse
- **Severity**: Medium
- **Affected File and Line**: [backend/src/routes/authRoutes.ts:L13](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/authRoutes.ts#L13), [backend/src/middleware/errorHandler.ts:L55-L63](file:///d:/Inventory_&_Orders_Management_System/backend/src/middleware/errorHandler.ts#L55-L63)
- **Vulnerable Code**:
  ```ts
  router.post('/register', validate({ body: registerSchema }), authController.register);
  router.post('/login', loginRateLimiter, validate({ body: loginSchema }), authController.login);
  ```
- **Why It Is a Problem**: `POST /api/auth/login` is protected by `loginRateLimiter`, but `POST /api/auth/register` has no rate limiter and returns `409 UNIQUE_VIOLATION` when an email is already registered.
- **How the Vulnerability Could Occur**: An unauthenticated script sends thousands of `POST /api/auth/register` requests with candidate emails; `409` responses reveal which emails have accounts (including Admin and Wholesaler emails), while valid unused emails trigger expensive Argon2id hashes and `users` table inserts.
- **Potential Business Impact**: User/admin email enumeration for targeted phishing or credential stuffing, plus CPU/DB exhaustion from unthrottled Argon2id hashing.
- **Recommended Solution**: Add an IP-based rate limiter (`createRegisterRateLimiter`) to `POST /api/auth/register` in `authRoutes.ts` (e.g., 5–10 requests per 15 minutes per IP).
- **How to Verify the Fix**: Add an integration test sending `> max` `POST /api/auth/register` requests from the same IP and asserting `429 TOO_MANY_REQUESTS`.
- **Beginner-Friendly Explanation**: Login has a "bouncer" that stops someone from guessing passwords too fast, but registration does not. Because registration says "409 already exists" for taken emails, an attacker can test a list of emails at full speed to learn who has an account on your site.

---

### SEC-02: Missing `trust proxy` Configuration Breaks IP Rate Limiting Behind Reverse Proxies
- **Severity**: Medium
- **Affected File and Line**: [backend/src/app.ts:L16-L19](file:///d:/Inventory_&_Orders_Management_System/backend/src/app.ts#L16-L19), [backend/src/middleware/rateLimit.ts:L5-L15](file:///d:/Inventory_&_Orders_Management_System/backend/src/middleware/rateLimit.ts#L5-L15)
- **Vulnerable Code**:
  ```ts
  export function createApp() {
    const app = express();
    app.use(helmet());
  ```
- **Why It Is a Problem**: Without `app.set('trust proxy', ...)`, Express reads `req.ip` from the TCP socket. Behind Nginx, ALB, or Cloudflare, every user shares the reverse proxy's internal IP.
- **How the Vulnerability Could Occur**: In production behind a proxy, an attacker sends 10 failed login requests; `express-rate-limit` blocks the proxy's IP, locking out all legitimate users for 15 minutes.
- **Potential Business Impact**: Platform-wide login denial of service (`429`) triggered by a single attacker.
- **Recommended Solution**: Add `TRUST_PROXY` (e.g., boolean or hop count, default `false`) to `env.ts` and call `app.set('trust proxy', env.TRUST_PROXY)` in `app.ts`.
- **How to Verify the Fix**: Enable `TRUST_PROXY=1` in a test, send requests with distinct `X-Forwarded-For` headers, and verify each client IP has an independent rate-limit counter.
- **Beginner-Friendly Explanation**: When your app runs behind a web server like Nginx, Nginx forwards requests on behalf of users. Without `trust proxy`, Express thinks every visitor has Nginx's IP address, so one attacker failing to log in 10 times locks everyone else out too.

---

### SEC-03: Unbounded Queries on `GET /api/admin/users` and `GET /api/wholesaler/customers`
- **Severity**: Medium
- **Affected File and Line**: [backend/src/repositories/userRepository.ts:L75-L106](file:///d:/Inventory_&_Orders_Management_System/backend/src/repositories/userRepository.ts#L75-L106), [backend/src/repositories/orderRepository.ts:L326-L343](file:///d:/Inventory_&_Orders_Management_System/backend/src/repositories/orderRepository.ts#L326-L343)
- **Vulnerable Code**:
  ```ts
  const result = await db.query<UserRow>(
    `SELECT id, email, full_name, role, is_active, created_at
     FROM users ${whereClause} ORDER BY id ASC`,
    values,
  );
  ```
- **Why It Is a Problem**: Both endpoints return all matching rows without `LIMIT` or `OFFSET` pagination (OWASP API4:2023 Unrestricted Resource Consumption).
- **How the Vulnerability Could Occur**: As the `users` or `orders` table grows to tens of thousands of records, calling either endpoint loads and serializes the entire result set into Node.js memory.
- **Potential Business Impact**: High memory usage, slow responses, or process out-of-memory crashes under load.
- **Recommended Solution**: Add `page` and `limit` (capped at `100`) query validation and `LIMIT`/`OFFSET` SQL pagination to both endpoints.
- **How to Verify the Fix**: Test `GET /api/admin/users?page=1&limit=10` and `limit=101` (assert `400 VALIDATION_ERROR`).
- **Beginner-Friendly Explanation**: Products, orders, and audit logs return 20–50 items per page, but the user list and wholesaler customer list return *every* row in the database at once. With thousands of users, one click could overload the server.

---

### SEC-04: Unescaped `ILIKE` Wildcards in Product Search
- **Severity**: Low
- **Affected File and Line**: [backend/src/repositories/productRepository.ts:L164-L167](file:///d:/Inventory_&_Orders_Management_System/backend/src/repositories/productRepository.ts#L164-L167)
- **Vulnerable Code**:
  ```ts
  if (filters.search !== undefined && filters.search.length > 0) {
    values.push(`%${filters.search}%`);
    conditions.push(`(name ILIKE $${values.length} OR sku ILIKE $${values.length})`);
  }
  ```
- **Why It Is a Problem**: User-supplied `%` and `_` characters are not escaped before wrapping in `%...%`. (SQL injection is **not** possible because `$n` is parameterized.)
- **How the Vulnerability Could Occur**: An authenticated user sends `GET /api/products?search=%%%%%%%%%%` or searches for literal `%` (e.g., `100%`) and gets unintended wildcard matches.
- **Potential Business Impact**: Minor CPU/query overhead on large catalogs and inaccurate search results when searching for `%` or `_`.
- **Recommended Solution**: Escape `\`, `%`, and `_` in `filters.search` (`filters.search.replace(/[\\%_]/g, '\\$&')`) and append `ESCAPE '\'` to `ILIKE`.
- **How to Verify the Fix**: Create `100% Cotton` and `1000 Cotton`; search `100%` and assert only `100% Cotton` is returned.
- **Beginner-Friendly Explanation**: In SQL `ILIKE`, `%` means "match anything." Because `%` isn't escaped, searching for `100%` matches `1000` too, and searching `%%%%%` makes the database do extra pattern matching work.

---

### SEC-05: 32-Bit PostgreSQL `INTEGER` Overflow on `initialStock` and `quantityDelta`
- **Severity**: Low
- **Affected File and Line**: [backend/src/validators/productSchemas.ts:L42-L46](file:///d:/Inventory_&_Orders_Management_System/backend/src/validators/productSchemas.ts#L42-L46), [backend/src/validators/productSchemas.ts:L65-L70](file:///d:/Inventory_&_Orders_Management_System/backend/src/validators/productSchemas.ts#L65-L70)
- **Vulnerable Code**:
  ```ts
  initialStock: z.number().int('Initial stock must be an integer').min(0, 'Initial stock cannot be negative'),
  ```
- **Why It Is a Problem**: JavaScript safe integers go up to `9e15`, while PostgreSQL `INTEGER` maxes out at `2,147,483,647`. Values above `2,147,483,647` pass Zod and trigger PostgreSQL error `22003` (`500 INTERNAL_SERVER_ERROR`).
- **How the Vulnerability Could Occur**: A wholesaler submits `initialStock: 999999999999` or `quantityDelta: 999999999999`.
- **Potential Business Impact**: Unhandled `500` server errors and noisy error logs instead of a clean `400 VALIDATION_ERROR`.
- **Recommended Solution**: Add `.max(1_000_000_000)` to `initialStock` and `.min(-1_000_000_000).max(1_000_000_000)` to `quantityDelta`.
- **How to Verify the Fix**: Send `initialStock: 2147483648` to `POST /api/products` and assert `400 VALIDATION_ERROR`.
- **Beginner-Friendly Explanation**: PostgreSQL's `INTEGER` column can't hold numbers above ~2.14 billion. Because Zod didn't set a maximum, a huge number slips past validation and crashes the database insert with a `500` error instead of a friendly `400` message.

---

### SEC-06: Expired Sessions Accumulate Without Periodic Cleanup
- **Severity**: Low
- **Affected File and Line**: [backend/src/middleware/auth.ts:L26-L31](file:///d:/Inventory_&_Orders_Management_System/backend/src/middleware/auth.ts#L26-L31)
- **Vulnerable Code**:
  ```ts
  if (record.session.expiresAt.getTime() <= Date.now()) {
    await sessionRepository.deleteSessionBySid(sid);
    clearSessionCookie(res);
  ```
- **Why It Is a Problem**: Expired sessions are only deleted lazily when a client sends the expired cookie back. Abandoned sessions remain in `sessions` forever.
- **How the Vulnerability Could Occur**: Users log in and close their browser without logging out.
- **Potential Business Impact**: Gradual `sessions` table growth over time.
- **Recommended Solution**: Add `deleteExpiredSessions()` in `sessionRepository.ts` and invoke it on a periodic interval (e.g., hourly, `.unref()`'d timer) or scheduled job.
- **How to Verify the Fix**: Insert an expired session row, call `deleteExpiredSessions()`, and assert it is deleted while active sessions remain.
- **Beginner-Friendly Explanation**: If a user logs in and never clicks "Sign Out," their expired session row stays in PostgreSQL forever unless a periodic cleanup deletes old rows.

---

## 3. Potential Risks (Unconfirmed / Context-Dependent)

### SEC-07: Default Placeholder Credentials in `docker/postgres/init-roles.sql` and `.env.example`
- **Severity**: Informational / Potential High if Misdeployed
- **Affected File and Line**: [docker/postgres/init-roles.sql:L13](file:///d:/Inventory_&_Orders_Management_System/docker/postgres/init-roles.sql#L13), [.env.example:L17-L28](file:///d:/Inventory_&_Orders_Management_System/.env.example#L17-L28)
- **Why It Is a Risk**: `init-roles.sql` hardcodes `PASSWORD 'change_me_app_password'` for local Docker initialization. If reused in a shared or staging environment without rotating the password, `app_user` has a known password.
- **Recommended Solution**: Document password rotation clearly for any non-local environment and use managed secrets in production.
- **Beginner-Friendly Explanation**: Sample passwords in setup scripts are fine on your own laptop, but if someone deploys that exact script to a real server without changing the password, attackers could guess it immediately.

### SEC-08: Optional `Idempotency-Key` on `POST /api/orders`
- **Severity**: Medium
- **Affected File and Line**: [backend/src/controllers/orderController.ts:L16-L20](file:///d:/Inventory_&_Orders_Management_System/backend/src/controllers/orderController.ts#L16-L20)
- **Why It Is a Risk**: The React frontend always sends a UUID `Idempotency-Key`, but non-browser API clients can omit it (`idempotencyKey = null`). PostgreSQL `UNIQUE (customer_id, idempotency_key)` allows multiple `NULL` rows, so a client that omits the header and retries on a timeout can create duplicate orders.
- **Recommended Solution**: Require `Idempotency-Key` on `POST /api/orders` (return `400` if missing).
- **Beginner-Friendly Explanation**: Your React app always sends a unique order key so double-clicks don't create two orders, but if another app calls the API directly without that header, retries could still place duplicate orders.

### SEC-09: No Centralized Redaction Guard on `audit_logs.metadata`
- **Severity**: Low
- **Affected File and Line**: [backend/src/repositories/auditLogRepository.ts:L6-L27](file:///d:/Inventory_&_Orders_Management_System/backend/src/repositories/auditLogRepository.ts#L6-L27)
- **Why It Is a Risk**: Current callers only pass safe fields (`email`, `sku`, `isActive`, `totalAmount`), but `metadata` accepts arbitrary objects without stripping keys like `password`, `passwordHash`, or `sid`.
- **Recommended Solution**: Add a small key-redaction helper inside `createAuditLog` as defense-in-depth.
- **Beginner-Friendly Explanation**: Today nothing sensitive is saved in audit logs, but adding an automatic filter ensures a future developer can't accidentally log a password or token there.

---

## 4. Verification, Test Results & Blockers

### Executed & Verified
- `git ls-files .env*`: Only `.env.example` is tracked (`.env` is properly ignored).
- `backend/`:
  - `npm run typecheck` — **Passed (0 errors)**
  - `npm run lint` — **Passed (0 errors)**
  - `npm run build` — **Passed**
  - `npm run db:test-setup` & `npm run db:test-migrate` — **Passed** (`app_db = false`, `test_db = true`)
  - `npm test` — **Passed (6/6 test files, 22/22 tests)** against isolated `inventory_orders_test` (all 11 `inventory_orders` user accounts remained intact)
  - `npm audit` & `npm audit --omit=dev` — **Passed (0 vulnerabilities)**
- `frontend/`:
  - `npm run typecheck`, `npm run lint`, `npm run build` — **Passed (0 errors)**
  - `npm audit` — **0 vulnerabilities**

### Missing Security Test Cases
1. Registration rate limiting (`429 TOO_MANY_REQUESTS` on `POST /api/auth/register`).
2. `GET /api/admin/audit-logs` RBAC test (`401` unauthenticated, `403` non-admin, `200` admin).
3. Request size limit (`413 PAYLOAD_TOO_LARGE` when JSON > `100kb`).
4. Expired session rejection (`expires_at <= NOW()` returns `401` and deletes the row).
5. `Secure` cookie attribute when `NODE_ENV=production`.
6. 32-bit PostgreSQL integer boundary validation on `initialStock` and `quantityDelta`.
7. Reverse-proxy `trust proxy` rate-limit isolation test (`X-Forwarded-For`).

---

## 5. Recommended Remediation Order

1. **SEC-01** (`POST /api/auth/register` rate limiter) — prevents unauthenticated email enumeration and Argon2id CPU abuse.
2. **SEC-02** (`TRUST_PROXY` env configuration) — prevents single-attacker rate-limit DoS behind proxies.
3. **SEC-03** (Pagination on `GET /api/admin/users` and `GET /api/wholesaler/customers`) — prevents unbounded DB/memory queries.
4. **SEC-08** (Optional: require `Idempotency-Key` on `POST /api/orders`, if API contract allows).
5. **SEC-05** (Integer upper/lower bounds in `productSchemas.ts`) — prevents `500` DB overflow errors.
6. **SEC-04** (Escape `ILIKE` wildcards in `productRepository.ts`) & **SEC-06** (Periodic expired session cleanup) & **SEC-09** (Audit metadata redaction guard).
7. **Add the 7 missing security tests** and run `npm test` + `npm audit` on your host terminal.

## Redesign security review

Account editing takes the user ID from the authenticated session. A strict schema permits only the display name. Password changes compare the current Argon2id hash inside a transaction, write the new hash, revoke all sessions and record a metadata-free audit event. A login can create a session only for an active user with the hash it verified. Inactive catalogue reads and reactivation use the current supplier ID. Restoration retains stock and respects the existing unique active-SKU constraint.

The fixture runner calls the database guard, verifies the test role cannot connect to the application database, and binds its API to loopback. Screenshots use generated fixture identities. Product images are local allowlisted filename keys. No upload or email recovery service is configured. The existing masked Admin recovery utility remains available locally.

The earlier SEC findings remain recorded above. Local regression evidence and database access results are in [UI QA](UI_QA_REPORT.md).
