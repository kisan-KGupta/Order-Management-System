# Independent Application Security Audit Report

- **Scope**: Backend (`backend/src/**`, `backend/migrations/**`, `backend/package.json`), Frontend (`frontend/src/**`), Infrastructure (`docker-compose.yml`, `.env.example`)
- **Framework Alignment**: OWASP API Security Top 10 (2023)
- **Audit Type**: Read-only code, configuration, and test coverage review (no source files modified during audit)

---

## 1. Executive Summary & Verified Controls

The application implements strong foundational controls across authentication, authorization, SQL parameterization, and transactional concurrency:

| Control Area | Verified Implementation |
| :--- | :--- |
| **Broken Object-Level Authorization (API1)** | Product mutations enforce `wholesaler_id = $2` in SQL (`productRepository.ts`); order reads/updates/cancellations verify `customerId`/`wholesalerId`/`ADMIN` (`orderService.ts`); `/api/wholesaler/customers` joins `orders` filtered by `orders.wholesaler_id`. |
| **Broken Function-Level Authorization (API5)** | `requireAuth` and `requireRole(...)` (`auth.ts`) guard all privileged endpoints. |
| **Mass Assignment / Privilege Escalation (API3)** | Zod `.strict()` schemas reject `role` on registration (`authSchemas.ts`), `wholesalerId` on product creation (`productSchemas.ts`), and `unitPrice`/`totalAmount` on orders (`orderSchemas.ts`). |
| **SQL Injection** | 100% parameterized queries (`$1, $2, ...`) via `pg`. |
| **Session Fixation & CSRF** | Login deletes any prior `sid` and generates a new 32-byte random `sid` + `csrfToken` (`authService.ts`); unsafe methods require `X-CSRF-Token` verified with `crypto.timingSafeEqual` (`csrf.ts`). |
| **XSS** | React JSX auto-escaping used throughout `frontend/src/`; zero uses of `dangerouslySetInnerHTML`. |
| **Concurrency & Stock Integrity** | Single-client transactions, ascending `productId` `SELECT ... FOR UPDATE` locking, `orders` row `FOR UPDATE` locking, `CHECK (stock_quantity >= 0)`, and race-safe `23505` idempotency fallback (`orderService.ts`). |
| **Secret & Stack Trace Leakage** | `password_hash` is excluded from all public projections; `errorHandler.ts` strips internal errors and stack traces in `500` responses. |

---

## 2. Confirmed Findings

### SEC-01: Unthrottled Registration Endpoint Enables Account Enumeration & Spam
- **Severity**: Medium
- **OWASP Category**: API4:2023 Unrestricted Resource Consumption / Account Enumeration
- **Affected File & Line**: [authRoutes.ts:L13](file:///d:/Inventory_&_Orders_Management_System/backend/src/routes/authRoutes.ts#L13), [errorHandler.ts:L55-L63](file:///d:/Inventory_&_Orders_Management_System/backend/src/middleware/errorHandler.ts#L55-L63)
- **Description**: `POST /api/auth/login` is protected by `createLoginRateLimiter`, but `POST /api/auth/register` has no rate limiter and returns `409 UNIQUE_VIOLATION` when an email already exists.
- **Reproduction Conditions**: Send repeated `POST /api/auth/register` requests with candidate emails from a single IP; existing accounts return `409`, non-existent accounts succeed with `201`.
- **Impact**: An unauthenticated attacker can enumerate registered user emails (including Admin/Wholesaler accounts) and flood the `users` table with Argon2id-hashed registrations.
- **Recommended Remediation**: Apply a dedicated rate limiter (`createRegisterRateLimiter`) on `POST /api/auth/register`.
- **Verification Test**: Integration test sending `> max` `POST /api/auth/register` requests from the same IP and asserting `429 TOO_MANY_REQUESTS`.

### SEC-02: Missing `trust proxy` Configuration Breaks IP Rate Limiting Behind Proxies
- **Severity**: Medium
- **OWASP Category**: API4:2023 Unrestricted Resource Consumption
- **Affected File & Line**: [app.ts:L16-L18](file:///d:/Inventory_&_Orders_Management_System/backend/src/app.ts#L16-L18), [rateLimit.ts:L5-L15](file:///d:/Inventory_&_Orders_Management_System/backend/src/middleware/rateLimit.ts#L5-L15)
- **Description**: Express `trust proxy` is not configured. Behind a reverse proxy or load balancer, `req.ip` resolves to the proxy's IP for all clients.
- **Reproduction Conditions**: Deploy behind Nginx/ALB and trigger `LOGIN_RATE_LIMIT_MAX` failed logins from one attacker IP.
- **Impact**: All users share a single rate-limit bucket, allowing an attacker to lock out legitimate users from logging in.
- **Recommended Remediation**: Add an optional `TRUST_PROXY` env setting in `env.ts` and call `app.set('trust proxy', env.TRUST_PROXY)` when configured.
- **Verification Test**: Supertest request with `X-Forwarded-For` when `trust proxy` is enabled verifying separate rate-limit buckets per client IP.

### SEC-03: Unbounded Queries on `GET /api/admin/users` and `GET /api/wholesaler/customers`
- **Severity**: Medium
- **OWASP Category**: API4:2023 Unrestricted Resource Consumption
- **Affected File & Line**: [userRepository.ts:L75-L106](file:///d:/Inventory_&_Orders_Management_System/backend/src/repositories/userRepository.ts#L75-L106), [orderRepository.ts:L326-L343](file:///d:/Inventory_&_Orders_Management_System/backend/src/repositories/orderRepository.ts#L326-L343)
- **Description**: `listUsers` and `listWholesalerCustomers` execute `SELECT` without `LIMIT`/`OFFSET` pagination, unlike `listActiveProducts`, `listOrders`, and `listAuditLogs`.
- **Reproduction Conditions**: Populate thousands of users or customer orders and call `GET /api/admin/users` or `GET /api/wholesaler/customers`.
- **Impact**: Large result sets can cause excessive memory usage and slow API responses.
- **Recommended Remediation**: Add `page` and `limit` (capped at `100`) pagination to both endpoints.
- **Verification Test**: Assert `page` and `limit` query parameters bound returned row counts and reject `limit > 100`.

### SEC-04: Unescaped `ILIKE` Wildcards in Product Search
- **Severity**: Low
- **OWASP Category**: API4:2023 Unrestricted Resource Consumption
- **Affected File & Line**: [productRepository.ts:L164-L167](file:///d:/Inventory_&_Orders_Management_System/backend/src/repositories/productRepository.ts#L164-L167)
- **Description**: `filters.search` is wrapped in `%...%` without escaping `%`, `_`, or `\`. (SQL injection is not possible because the query is parameterized.)
- **Reproduction Conditions**: Authenticated user requests `GET /api/products?search=%%%%%`.
- **Impact**: Minor query performance degradation on large catalogs via wildcard-heavy `ILIKE` scans.
- **Recommended Remediation**: Escape `\`, `%`, and `_` in `filters.search` before building the `ILIKE` pattern.
- **Verification Test**: Create products named `100% Cotton` and `1000 Cotton`; assert `search=100%` matches only `100% Cotton`.

### SEC-05: Unbounded Integer Inputs for `initialStock` and `quantityDelta` Cause `500` DB Overflow
- **Severity**: Low
- **OWASP Category**: API8:2023 Security Misconfiguration / Improper Error Handling
- **Affected File & Line**: [productSchemas.ts:L42-L46](file:///d:/Inventory_&_Orders_Management_System/backend/src/validators/productSchemas.ts#L42-L46), [productSchemas.ts:L65-L70](file:///d:/Inventory_&_Orders_Management_System/backend/src/validators/productSchemas.ts#L65-L70)
- **Description**: Zod `.int()` allows JavaScript integers larger than PostgreSQL's 32-bit `INTEGER` maximum (`2,147,483,647`), causing PostgreSQL error `22003` (`500 INTERNAL_SERVER_ERROR`).
- **Reproduction Conditions**: Wholesaler submits `POST /api/products` with `initialStock: 999999999999`.
- **Impact**: Unhandled `500` error instead of clean `400 VALIDATION_ERROR`.
- **Recommended Remediation**: Add `.max(1_000_000_000)` to `initialStock` and `.min(-1_000_000_000).max(1_000_000_000)` to `quantityDelta`.
- **Verification Test**: Submit out-of-range `initialStock` and `quantityDelta` and assert `400 VALIDATION_ERROR`.

### SEC-06: Expired Sessions Accumulate Without Periodic Cleanup
- **Severity**: Low
- **OWASP Category**: Session Lifecycle Hygiene
- **Affected File & Line**: [auth.ts:L26-L31](file:///d:/Inventory_&_Orders_Management_System/backend/src/middleware/auth.ts#L26-L31), [sessionRepository.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/repositories/sessionRepository.ts)
- **Description**: Expired rows in `sessions` are deleted only if a client presents that expired `sid`. Abandoned sessions remain in PostgreSQL indefinitely.
- **Reproduction Conditions**: Users log in and close their browser without calling `/api/auth/logout`.
- **Impact**: Gradual `sessions` table bloat over time.
- **Recommended Remediation**: Add a `deleteExpiredSessions()` cleanup task on a periodic interval or scheduled job.
- **Verification Test**: Insert expired and active sessions, invoke `deleteExpiredSessions()`, and assert only expired rows are removed.

---

## 3. Potential Risks

1. **Optional `Idempotency-Key` on `POST /api/orders`** ([orderController.ts:L16-L20](file:///d:/Inventory_&_Orders_Management_System/backend/src/controllers/orderController.ts#L16-L20), **Medium**):
   - The React frontend always generates and preserves a UUID `Idempotency-Key`, but non-browser API clients that omit the header will have `idempotency_key = NULL` (which PostgreSQL's `UNIQUE (customer_id, idempotency_key)` does not deduplicate across multiple `NULL`s). Requiring `Idempotency-Key` on `POST /api/orders` eliminates this gap.
2. **Audit Log Metadata Redaction Policy** ([auditLogRepository.ts:L6-L27](file:///d:/Inventory_&_Orders_Management_System/backend/src/repositories/auditLogRepository.ts#L6-L27), **Low**):
   - Current callers only log non-sensitive metadata (`email`, `sku`, `isActive`, `totalAmount`), but there is no centralized redaction helper if future features pass raw request objects into `metadata`.

---

## 4. Missing Security Test Coverage

1. Rate limiting on `POST /api/auth/register` (after adding `createRegisterRateLimiter`).
2. `GET /api/admin/audit-logs` RBAC boundary test (`401` unauthenticated, `403` for `CUSTOMER`/`WHOLESALER`, `200` for `ADMIN`).
3. Request body size limit (`413 PAYLOAD_TOO_LARGE` when JSON exceeds `100kb`).
4. Expired session rejection (`expires_at <= NOW()` returns `401` and deletes the row).
5. `Secure` cookie attribute verification when `NODE_ENV=production`.
6. 32-bit integer boundary validation on `initialStock` and `quantityDelta`.
