# Requirements & Workflows

## 1. Overview
An **Inventory and Order Management System** built as a three-day technical interview assignment. Backend correctness, security, data integrity, maintainability, and automated testing take priority over UI polish.

---

## 2. Functional Requirements

### 2.1 Authentication & User Management
- **FR-1**: Customers can self-register (`customer` role only; any client-supplied role is ignored or rejected).
- **FR-2**: Users (Admin, Wholesaler, Customer) can log in with email and password, receiving an HTTP-only PostgreSQL-backed session cookie.
- **FR-3**: Authenticated users can log out (destroying the server-side session) and inspect their current session profile (`GET /api/auth/me`).
- **FR-4**: Only Admins can create Wholesaler accounts.
- **FR-5**: Admin accounts are provisioned through a secure initial bootstrap/CLI setup script (no public admin registration).
- **FR-6**: Admins can view users, deactivate/activate user accounts, and cannot accidentally deactivate their own active admin account.

### 2.2 Product & Inventory Management
- **FR-7**: Every product belongs to exactly one Wholesaler (`wholesaler_id`).
- **FR-8**: Wholesalers can create, view, update, and soft-delete (`deleted_at`) only their own products.
- **FR-9**: Wholesalers can adjust stock levels of their own products using **relative quantity adjustments** (e.g., `+50`, `-10`, with a reason) rather than blind stock overwrites.
- **FR-10**: Every stock change (manual adjustment, order deduction, cancellation restoration) is recorded in an immutable `stock_movements` ledger.
- **FR-11**: Customers and Wholesalers (and Admins) can browse active, non-deleted products.
- **FR-12**: Soft-deleted products cannot be ordered in new orders, but remain linked to historical orders.

### 2.3 Order Management & Stock Synchronization
- **FR-13**: Customers can place an order containing one or more items.
- **FR-14**: Every order must contain products from **one** Wholesaler only; mixed-wholesaler orders are rejected.
- **FR-15**: Prices and order totals are calculated exclusively by the backend from current product prices in PostgreSQL.
- **FR-16**: Historical unit prices are snapshotted in `order_items.unit_price_cents` at order creation time so future product price changes do not alter past orders.
- **FR-17**: Stock is deducted immediately and atomically when an order is created, using database transactions and row-level locking (`SELECT ... FOR UPDATE`).
- **FR-18**: Duplicate order submissions (e.g., network retries or double-clicks) are prevented via an idempotency key per customer.
- **FR-19**: Order states follow a strict state machine: `PENDING`, `CONFIRMED`, `SHIPPED`, `DELIVERED`, `CANCELLED`.
- **FR-20**: Every state change is recorded in `order_status_history`.
- **FR-21**: Cancelling an order before `SHIPPED` (`PENDING` or `CONFIRMED`) restores product stock **exactly once** within a transaction.
- **FR-22**: Customers can view and cancel (while `PENDING`/`CONFIRMED`) only their own orders.
- **FR-23**: Wholesalers can view orders for their own products, transition valid order states (`PENDING` -> `CONFIRMED` -> `SHIPPED` -> `DELIVERED`, or cancel before `SHIPPED`), and view minimal customer details (name, email) **only** for customers who have placed orders with them.
- **FR-24**: Admins can view all orders, audit logs, and user accounts.

---

## 3. Non-Functional Requirements
- **NFR-1 (Data Integrity)**: Stock can never go negative (`CHECK (stock_quantity >= 0)`). Concurrent orders for the last available units must serialize safely without overselling.
- **NFR-2 (Security)**: Passwords hashed with Argon2id; parameterized SQL queries (`pg`); Zod validation on all inputs; strict server-side RBAC and record ownership; no leakage of password hashes, secrets, or stack traces.
- **NFR-3 (Maintainability)**: Simple modular monolithic architecture (`routes` -> `controllers` -> `services` -> `repositories`) in TypeScript.
- **NFR-4 (Auditability)**: Sensitive actions (account creation, role/status changes, stock adjustments, order status transitions) recorded in `audit_logs`.
- **NFR-5 (Testability)**: Automated Vitest + Supertest suite covering business logic, RBAC/ownership boundaries, validation, and concurrent ordering.

---

## 4. Business Assumptions
1. **Currency**: Stored as integer cents (`INTEGER` / `BIGINT`) to avoid floating-point rounding errors (e.g., `$12.50` = `1250`).
2. **No Payment Gateway**: Order creation represents confirmed intent without external payment processing.
3. **Single Wholesaler Per Order**: If a customer wants items from two wholesalers, they place two separate orders.
4. **Order Cancellation Authority**:
   - Customers can cancel their own order while it is `PENDING` or `CONFIRMED`.
   - Wholesalers can cancel an order for their products while it is `PENDING` or `CONFIRMED`.
   - Once `SHIPPED` or `DELIVERED`, orders cannot be cancelled.
   - `CANCELLED` and `DELIVERED` are terminal states.
5. **Stock Adjustments**: Wholesalers adjust stock via delta (`+delta` / `-delta`), and negative adjustments cannot push `stock_quantity` below `0`.
6. **Customer Details Scope**: Wholesalers only need customer `id`, `full_name`, and `email` for fulfilling orders—never customer passwords, roles, or orders with other wholesalers.

---

## 5. Role-Permission Matrix

| Resource / Action | Customer | Wholesaler | Admin |
| :--- | :---: | :---: | :---: |
| Self-register (`customer`) | Yes | No | No |
| Login / Logout / View own profile (`/me`) | Yes | Yes | Yes |
| Create Wholesaler account | No | No | Yes |
| View all users / Activate or Deactivate users | No | No | Yes |
| Browse active products | Yes | Yes (All active) | Yes (All) |
| Create product | No | Yes (Own only) | No (or View all) |
| Edit / Soft-delete product | No | Yes (Own only) | No |
| Adjust product stock (`+/- delta`) | No | Yes (Own only) | No |
| View `stock_movements` | No | Yes (Own products) | Yes (All) |
| Place order (single wholesaler) | Yes | No | No |
| View orders | Own only | Orders for own wholesaler_id | All |
| Confirm / Ship / Deliver order | No | Yes (Own orders, valid transitions) | No (Oversee) |
| Cancel order (`PENDING` / `CONFIRMED`) | Own only | Own wholesaler orders | Yes (Oversee/Emergency) |
| View customer details | Own profile | Customers with orders for own products | All |
| View `audit_logs` | No | No | Yes |

*(Note: Restricting product creation/stock mutation to Wholesalers keeps ownership clear—every product has one `wholesaler_id`. Admins oversee users, orders, and audit logs.)*

---

## 6. Core Workflows

### 6.1 Customer Workflow
1. Register (`POST /api/auth/register`) or log in (`POST /api/auth/login`).
2. Browse active products (`GET /api/products`), optionally filtering by `wholesalerId`.
3. Select items from one wholesaler and submit order (`POST /api/orders`) with an `Idempotency-Key`.
4. Backend locks product rows, verifies stock, deducts stock, snapshots prices, creates `orders` (`PENDING`), `order_items`, `stock_movements`, and `order_status_history`.
5. Monitor order status (`GET /api/orders`, `GET /api/orders/:id`).
6. Optionally cancel order (`POST /api/orders/:id/cancel`) while `PENDING` or `CONFIRMED`, restoring stock once.

### 6.2 Wholesaler Workflow
1. Log in using Admin-provisioned credentials.
2. Create products (`POST /api/products`) and manage stock via adjustments (`POST /api/products/:id/stock-adjustments`).
3. View incoming orders (`GET /api/orders`) and associated customer contact details (`GET /api/wholesaler/customers` or embedded/scoped customer endpoint).
4. Transition orders along valid states: `PENDING` -> `CONFIRMED` -> `SHIPPED` -> `DELIVERED` (`PATCH /api/orders/:id/status`), or cancel before shipping.

### 6.3 Admin Workflow
1. Initial Admin account provisioned via secure CLI bootstrap script (reads from env or prompt, never hardcoded).
2. Log in and create Wholesaler accounts (`POST /api/admin/wholesalers`).
3. Monitor users (`GET /api/admin/users`), toggle active status (`PATCH /api/admin/users/:id/status`).
4. Oversee all orders (`GET /api/orders`) and review `audit_logs` (`GET /api/admin/audit-logs`).

---

## 7. Identified Design Risks & Contradictions (Pre-Implementation)
1. **Cancel vs. Ship Race Condition**: If a Customer cancels an order while a Wholesaler simultaneously ships it, both could read `CONFIRMED`. **Mitigation**: Lock the `orders` row with `SELECT ... FOR UPDATE` before checking/updating status.
2. **Multi-Item Deadlocks**: Concurrent orders locking products in different orders (`[A, B]` vs `[B, A]`) can deadlock. **Mitigation**: Always sort `product_id`s ascending before acquiring `SELECT ... FOR UPDATE`.
3. **Duplicate Order Requests**: Retries/double-clicks could deduct stock twice. **Mitigation**: Require/support `idempotency_key` unique per `(customer_id, idempotency_key)`.
4. **Soft-Deleted Products in Existing Orders**: Soft-deleting a product must block *new* orders but still allow cancelling an existing `PENDING`/`CONFIRMED` order and restoring its stock.
5. **Single-Wholesaler Order UX**: Customers must be clearly informed if they try to mix products from multiple wholesalers in one order.
