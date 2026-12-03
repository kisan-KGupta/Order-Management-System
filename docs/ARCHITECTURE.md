# System Architecture

## 1. Architectural Style: Modular Monolith
The backend is a **Modular Monolith** built with Node.js, Express.js, and TypeScript, paired with a separate basic React + Vite TypeScript frontend.

Why a Modular Monolith?
- **Simplicity & Speed**: Fits a 3-day timeline without microservice network overhead, distributed transactions, or deployment complexity.
- **Strong Consistency**: Single PostgreSQL database allows ACID transactions across `orders`, `order_items`, `products`, `stock_movements`, and `order_status_history`.
- **Clean Boundaries**: Code is organized by feature modules (`auth`, `products`, `orders`, `admin`) with strict layering inside each module.

## 2. Backend Layering & Directory Structure
```text
backend/
  src/
    config/          # Env validation (Zod), pg Pool setup
    db/              # Migrations, seed/bootstrap scripts, transaction helper
    middleware/      # requireAuth, requireRole, validateRequest, errorHandler
    modules/
      auth/          # routes, controller, service, repository, schemas
      products/      # routes, controller, service, repository, schemas
      orders/        # routes, controller, service, repository, schemas
      admin/         # routes, controller, service, repository, schemas
    utils/           # AppError classes, logger (redacting secrets)
    app.ts           # Express app wiring (testable with Supertest)
    server.ts        # HTTP server startup
  tests/             # Unit, integration, and concurrency tests (Vitest + Supertest)
```

### Layer Responsibilities
1. **Routes (`*.routes.ts`)**: Map HTTP paths to middleware (`requireAuth`, `requireRole`, `validateRequest`) and controller methods.
2. **Controllers (`*.controller.ts`)**: Extract validated data from `req`, call service methods, and send HTTP responses. **Zero SQL and zero business logic.**
3. **Services (`*.service.ts`)**: Enforce business rules, ownership checks, state transitions, and manage PostgreSQL transactions.
4. **Repositories (`*.repository.ts`)**: Execute parameterized SQL queries (`$1, $2, ...`) using either `pool` or a passed-in `PoolClient`.

---

## 3. Transaction-Based Stock Deduction & Cancellation

### 3.1 Order Creation (Atomic Stock Deduction)
Every step of order creation runs inside **one PostgreSQL transaction** using a **single `PoolClient`**:
1. **Validate & Deduplicate**: Validate items (`productId`, positive integer `quantity`) and `idempotency_key`.
2. **Begin Transaction**: `const client = await pool.connect(); await client.query('BEGIN');`
3. **Idempotency Check**: Check if `(customer_id, idempotency_key)` already exists in `orders`. If so, return the existing order without deducting stock again.
4. **Deterministic Row Locking**: Sort requested `productId`s in ascending order (prevents deadlocks) and run:
   `SELECT id, wholesaler_id, price_cents, stock_quantity, deleted_at FROM products WHERE id = ANY($1) ORDER BY id FOR UPDATE`
5. **Server-Side Verification**:
   - Verify all products exist and `deleted_at IS NULL`.
   - Verify all products belong to the **same** `wholesaler_id`.
   - Verify `stock_quantity >= requested_quantity` for every item.
   - Calculate `line_total_cents` and `total_amount_cents` on the server.
6. **Deduct Stock & Record Movements**:
   - `UPDATE products SET stock_quantity = stock_quantity - $1 WHERE id = $2` (also guarded by `CHECK (stock_quantity >= 0)`).
   - Insert into `orders` (`status = 'PENDING'`), `order_items` (with `unit_price_cents` snapshot), `stock_movements` (`type = 'ORDER_DEDUCTION'`, `quantity_delta = -qty`), and `order_status_history` (`NULL -> PENDING`).
7. **Commit / Rollback**: `COMMIT` on success; `ROLLBACK` on any error; `client.release()` in `finally`.

### 3.2 Order Cancellation (Exactly-Once Stock Restoration)
1. **Begin Transaction** with a single `PoolClient`.
2. **Lock Order Row**: `SELECT id, customer_id, wholesaler_id, status FROM orders WHERE id = $1 FOR UPDATE`.
3. **Verify Ownership & State**:
   - Customer must own `customer_id`; Wholesaler must own `wholesaler_id`; Admin allowed.
   - Status must be `PENDING` or `CONFIRMED`. If already `CANCELLED`, return `409 Conflict` (or idempotent state—never restore stock twice!). If `SHIPPED` or `DELIVERED`, return `409 Conflict`.
4. **Fetch Order Items & Lock Products**: Fetch `order_items` for `order_id`, sort by `product_id`, and `SELECT ... FOR UPDATE` on `products`.
5. **Restore Stock & Record Audit**:
   - Update `orders.status = 'CANCELLED'`.
   - `UPDATE products SET stock_quantity = stock_quantity + $1 WHERE id = $2`.
   - Insert `stock_movements` (`type = 'ORDER_CANCELLATION'`, `quantity_delta = +qty`).
   - Insert `order_status_history` (`old_status -> CANCELLED`).
6. **Commit** (or `ROLLBACK` on error).

---

## 4. Concurrency & Duplicate Request Handling
- **Lost Updates / Overselling**: Prevented by `SELECT ... FOR UPDATE` on `products` rows. Concurrent transactions wait for the row lock to release, then read the updated `stock_quantity`. Combined with `CHECK (stock_quantity >= 0)`, overselling is impossible.
- **Deadlocks**: Prevented by always acquiring `products` locks in ascending `id` order, and acquiring `orders` lock before `products` locks during cancellation.
- **Cancel vs. Ship Race**: Both `cancelOrder` and `updateOrderStatus` acquire `SELECT ... FOR UPDATE` on the `orders` row first, serializing them so an order cannot be both shipped and cancelled.
- **Duplicate Requests**: Handled via `idempotency_key` (`UNIQUE (customer_id, idempotency_key)` on `orders`). If two identical requests race, one inserts and the second hits the unique constraint or sees the committed row and returns the original order.
