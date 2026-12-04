# Dependency & Docker Security Remediation Report

- **Runtime Environment**: Node.js `v22.18.0`, npm `10.9.3`
- **Scope**: `backend/` dependencies and `docker-compose.yml` PostgreSQL port binding (`SEC-01` through `SEC-09` intentionally deferred).

---

## 1. Remediated Dependencies

| Dependency | Vulnerable Version (Locked) | Advisory ID(s) | Severity | Scope | Target Patched Version |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `zod` | `3.25.76` | `GHSA-mrhx-c7xc-m3w5` | High | Production (`dependencies`) | `^4.6.7` |
| `vitest` | `3.2.7` | Upgrades transitive `@vitest/mocker` & `tinypool` | Critical / Moderate | Development (`devDependencies`) | `^5.1.2` |
| `@vitest/mocker` *(transitive of `vitest`)* | `3.2.7` (`<=4.1.11`) | `GHSA-82fw-gwwq-j7x9`, `GHSA-qxg6-89mg-rqv8` | Moderate | Development (transitive) | Resolved via `vitest@^5.1.2` |
| `tinypool` *(transitive of `vitest`)* | `1.1.1` (`<=2.1.1`) | `GHSA-5gmw-xhrv-c9v3`, `GHSA-85c8-ppgw-ccpr` | Critical | Development (transitive) | Resolved via `vitest@^5.1.2` |

### Compatibility Check
- **Vitest 5.1.2** requires **Node.js `>= 22.12.0`** and **Vite `>= 6.4.0`**.
  - Host Node.js is `v22.18.0` (compatible).
  - Locked `vite` in `backend/package-lock.json` is `7.3.8` (compatible).
  - `backend/vitest.config.ts` already sets `clearMocks: true` explicitly, matching Vitest 5's new default.

---

## 2. Migration Changes Applied

### Zod v3 → v4 (`zod@^4.6.7`)
1. **`ZodTypeAny` removed in Zod v4** ([backend/src/middleware/validate.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/middleware/validate.ts)):
   - Replaced `ZodTypeAny` with `ZodType`.
2. **Instance `.flatten()` replaced by top-level `z.flattenError()`** ([env.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/config/env.ts), [provisionAdmin.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/db/provisionAdmin.ts), [seedDev.ts](file:///d:/Inventory_&_Orders_Management_System/backend/src/db/seedDev.ts)):
   - Replaced `parsed.error.flatten().fieldErrors` with `z.flattenError(parsed.error).fieldErrors`.
3. **Preserved Strictness**:
   - All `.strict()` object schemas, `errorHandler.ts` (`err.issues`), email/password/quantity/price validations, and HTTP `400 VALIDATION_ERROR` contracts remain intact without weakening any rules.

### Vitest v3 → v5 (`vitest@^5.1.2`)
- Updated `vitest` in [backend/package.json](file:///d:/Inventory_&_Orders_Management_System/backend/package.json) to `^5.1.2`.
- All 5 test files (`health.test.ts`, `auth.test.ts`, `products.test.ts`, `db-constraints.test.ts`, `orders.integration.test.ts`) and all 17 test cases were preserved unchanged.

---

## 3. Docker PostgreSQL Network Hardening

- Updated [docker-compose.yml](file:///d:/Inventory_&_Orders_Management_System/docker-compose.yml):
  - Changed `'5432:5432'` to `'127.0.0.1:5432:5432'` so PostgreSQL is bound exclusively to the host loopback interface rather than `0.0.0.0` (all network interfaces).
  - Existing `pgdata` volume, `init-roles.sql`, and `localhost:5432` connection strings remain unchanged.

---

## 4. Verification Status & Remaining Limitations

- **Pending Host Execution**: `npm install` (to update `backend/node_modules` and `backend/package-lock.json` for `zod@^4.6.7` and `vitest@^5.1.2`), `npm run typecheck`, `npm run lint`, `npm run build`, `npm test`, `npm audit`, and `npm audit --omit=dev` could not be run in the offline/socket-restricted sandbox.
- **Remaining Limitations**:
  - `docker compose up -d` must be re-run to apply the `127.0.0.1:5432:5432` port binding to the running `ioms_postgres` container (non-destructive; preserves `pgdata`).
  - `SEC-01` through `SEC-09` from [SECURITY_AUDIT.md](file:///d:/Inventory_&_Orders_Management_System/docs/SECURITY_AUDIT.md) remain open for the next approved remediation phase.
