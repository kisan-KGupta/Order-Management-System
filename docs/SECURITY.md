# Security Design & Initial Threat Model

## 1. Security Controls Summary
- **Password Hashing**: Argon2id (`argon2`) with secure memory/time defaults. Plaintext passwords are never stored or logged.
- **Session Management**: Cryptographically random session IDs (`crypto.randomBytes(32).toString('hex')`) stored in PostgreSQL `sessions` table and delivered via `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies.
- **Session Invalidation**: On logout or user deactivation (`is_active = FALSE`), sessions are deleted/rejected.
- **SQL Injection Prevention**: 100% parameterized queries (`$1, $2, ...`) via `pg`.
- **Input Validation**: Zod schemas on `req.body`, `req.params`, and `req.query` with strict types and bounds.
- **Server-Side Authority**: Roles, `userId`, `wholesalerId`, `priceCents`, `totalAmountCents`, and ownership are always derived from the authenticated session and database—never from client payloads.
- **Least Privilege & Data Minimization**: APIs never return `password_hash`, secrets, stack traces, or unrelated customer PII.

---

## 2. Initial Threat Model

| Threat | Attack Vector / Risk | Mitigation |
| :--- | :--- | :--- |
| **Privilege Escalation on Registration** | Attacker sends `{ "role": "ADMIN" }` to `POST /api/auth/register`. | Registration Zod schema omits `role` (or rejects unknown fields); service hardcodes `role = 'CUSTOMER'`. Only `ADMIN` can create `WHOLESALER`; `ADMIN` is bootstrapped via CLI only. |
| **Broken Object Level Authorization (BOLA / IDOR)** | Customer A requests `GET /api/orders/105` belonging to Customer B, or Wholesaler A edits Wholesaler B's product. | Every query/service checks `customer_id = session.userId` or `wholesaler_id = session.userId` (unless `ADMIN`). Unauthorized access returns `403` or `404`. |
| **Price / Total Tampering** | Attacker sends `{ "priceCents": 1, "totalAmountCents": 1 }` in `POST /api/orders`. | Order creation schema accepts only `{ productId, quantity }`. Backend reads `price_cents` from `products` inside the transaction and computes totals server-side. |
| **Inventory Overselling (Race Condition)** | Two customers concurrently order the last 5 units of a product (`stock = 5`). | Transaction acquires `SELECT ... FOR UPDATE` on `products` ordered by `id`, checks `stock_quantity >= qty`, deducts atomically, and enforces `CHECK (stock_quantity >= 0)` in PostgreSQL. |
| **Double Stock Restoration (Cancel Race)** | Customer clicks cancel twice, or Customer cancels while Wholesaler ships. | Both operations acquire `SELECT ... FOR UPDATE` on `orders` first, verify current status (`PENDING`/`CONFIRMED`), and transition to `CANCELLED` once. |
| **Duplicate Order Submission** | Network timeout retry sends `POST /api/orders` twice. | `UNIQUE (customer_id, idempotency_key)` on `orders` returns the original order without deducting stock again. |
| **SQL Injection** | Malicious strings in search query, email, or route params. | All SQL uses `pg` parameterized queries (`$1, $2`), plus Zod validation on route params (positive integer IDs). |
| **Credential Stuffing / Brute Force** | Automated login attempts against `/api/auth/login`. | Generic `401 Invalid credentials` message (no user enumeration), Argon2id slow hashing, and basic rate limiting on auth endpoints. |
| **Wholesaler Accessing Unrelated Customers** | Wholesaler queries customer details for customers who never ordered from them. | Wholesaler customer endpoint joins `orders` filtered strictly by `orders.wholesaler_id = session.userId`, projecting only `id`, `full_name`, `email`. |
| **Secret & Stack Trace Exposure** | Unhandled DB error leaks table names, credentials, or stack traces. | Centralized error handler logs full error internally (redacting secrets/passwords) and returns sanitized `{ error: { code, message } }` to clients. |
