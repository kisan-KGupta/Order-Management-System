# REST API Specification

## 1. Conventions
- **Base Path**: `/api`
- **Format**: JSON (`Content-Type: application/json`)
- **Authentication**: HTTP-only session cookie (`sid`) backed by PostgreSQL `sessions` table.
- **Validation**: All `body`, `params`, and `query` inputs are validated with Zod before controllers run.
- **Money**: Represented as decimal strings backed by PostgreSQL `NUMERIC(12, 2)` in **Nepalese Rupees (NPR)** (`price`, `unitPrice`, `lineTotal`, `totalAmount`, formatted in the UI as `Rs. 1,450.00`). *(Note: earlier planning docs used `$`/USD placeholders; all backend `NUMERIC(12, 2)` columns store currency-agnostic decimal amounts and the application standardizes on NPR.)*

## 2. Standard Error Contract
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable error description",
    "details": [
      { "field": "quantity", "message": "Must be a positive integer" }
    ]
  }
}
```
- Never include `stack`, raw SQL errors, or `passwordHash`.

---

## 3. Health Check
### `GET /api/health`
- **Auth**: Public
- **Response (`200 OK`)**: `{ "status": "ok", "database": "connected" }`

---

## 4. Authentication (`/api/auth`)

### `POST /api/auth/register` (Customer Self-Registration)
- **Auth**: Public
- **Request**: `{ "email": "alice@example.com", "password": "StrongPassword123!", "fullName": "Alice Smith" }`
  *(Any client-supplied `role` is rejected by Zod `.strict()` or ignored; role is hardcoded to `CUSTOMER`.)*
- **Response (`201 Created`)**: `{ "user": { "id": 1, "email": "alice@example.com", "fullName": "Alice Smith", "role": "CUSTOMER" } }`
- **Errors**: `400` validation, `409` email already exists.

### `POST /api/auth/login`
- **Auth**: Public
- **Request**: `{ "email": "alice@example.com", "password": "StrongPassword123!" }`
- **Response (`200 OK`)**: Sets `HttpOnly` session cookie; returns `{ "user": { "id": 1, "email": "...", "fullName": "...", "role": "..." } }`
- **Errors**: `400` validation, `401` invalid credentials or deactivated account.

### `POST /api/auth/logout`
- **Auth**: Authenticated
- **Response (`204 No Content`)**: Deletes session from PostgreSQL and clears cookie.

### `GET /api/auth/me`
- **Auth**: Authenticated
- **Response (`200 OK`)**: `{ "user": { "id": 1, "email": "...", "fullName": "...", "role": "..." } }`

---

## 5. Products & Inventory (`/api/products`)

### `GET /api/products`
- **Auth**: Authenticated (`CUSTOMER`, `WHOLESALER`, `ADMIN`)
- **Query**: `?wholesalerId=2&search=widget&inStock=true&page=1&limit=20`
  *(Excludes soft-deleted products `deleted_at IS NOT NULL` and products belonging to disabled wholesalers `u.is_active = FALSE`. Returns `wholesalerName` from `users.full_name`.)*
- **Response (`200 OK`)**:
  ```json
  {
    "items": [
      { "id": 10, "wholesalerId": 2, "sku": "WDG-01", "name": "Widget", "description": "...", "priceCents": 1500, "stockQuantity": 40 }
    ],
    "page": 1,
    "limit": 20,
    "total": 1
  }
  ```

### `GET /api/products/:id`
- **Auth**: Authenticated
- **Response (`200 OK`)**: `{ "product": { ... } }`
- **Errors**: `404` if not found or soft-deleted.

### `POST /api/products`
- **Auth**: `WHOLESALER` only (`wholesalerId` derived from `req.session.userId`)
- **Request**: `{ "sku": "WDG-01", "name": "Widget", "description": "Steel widget", "priceCents": 1500, "initialStock": 50 }`
- **Response (`201 Created`)**: `{ "product": { ... } }`
- **Errors**: `400` validation, `403` wrong role, `409` duplicate SKU for this wholesaler.

### `PATCH /api/products/:id`
- **Auth**: `WHOLESALER` (must own product)
- **Request**: `{ "name": "Widget Pro", "description": "...", "priceCents": 1800 }` *(stock cannot be overwritten here)*
- **Response (`200 OK`)**: `{ "product": { ... } }`
- **Errors**: `403` not owner, `404` not found/deleted.

### `DELETE /api/products/:id` (Soft Delete)
- **Auth**: `WHOLESALER` (must own product)
- **Response (`204 No Content`)**: Sets `deleted_at = NOW()`.

### `POST /api/products/:id/stock-adjustments`
- **Auth**: `WHOLESALER` (must own product)
- **Request**: `{ "quantityDelta": 25, "reason": "Restock shipment #42" }` (`quantityDelta` non-zero integer)
- **Response (`200 OK`)**: `{ "product": { "id": 10, "stockQuantity": 65 }, "movement": { "id": 5, "quantityDelta": 25, "balanceAfter": 65 } }`
- **Errors**: `409` if negative delta would result in `stock_quantity < 0`.

### `GET /api/products/:id/stock-movements`
- **Auth**: `WHOLESALER` (must own product) or `ADMIN`
- **Response (`200 OK`)**: `{ "movements": [ ... ] }`

---

## 6. Orders (`/api/orders`)

### `POST /api/orders`
- **Auth**: `CUSTOMER` only (`customerId` derived from `req.session.userId`)
- **Headers**: `Idempotency-Key: <uuid-or-unique-string>` (optional or recommended; deduplicates retries)
- **Request**:
  ```json
  {
    "items": [
      { "productId": 10, "quantity": 3 },
      { "productId": 12, "quantity": 1 }
    ]
  }
  ```
- **Response (`201 Created` or `200 OK` on idempotent replay)**:
  ```json
  {
    "order": {
      "id": 101,
      "customerId": 1,
      "wholesalerId": 2,
      "status": "PENDING",
      "totalAmountCents": 6000,
      "items": [
        { "productId": 10, "quantity": 3, "unitPriceCents": 1500, "lineTotalCents": 4500 },
        { "productId": 12, "quantity": 1, "unitPriceCents": 1500, "lineTotalCents": 1500 }
      ],
      "createdAt": "2026-12-02T17:00:00.000Z"
    }
  }
  ```
- **Errors**: `400` empty items / mixed wholesalers / invalid quantity, `404` product missing or soft-deleted, `409` insufficient stock.

### `GET /api/orders`
- **Auth**: Authenticated
  - `CUSTOMER`: returns only orders where `customer_id = req.session.userId`.
  - `WHOLESALER`: returns only orders where `wholesaler_id = req.session.userId` (includes minimal customer info: `id`, `fullName`, `email`).
  - `ADMIN`: returns all orders (filterable by `status`, `wholesalerId`, `customerId`).
- **Response (`200 OK`)**: `{ "items": [ ... ], "page": 1, "limit": 20, "total": 1 }`

### `GET /api/orders/:id`
- **Auth**: Authenticated (Owner Customer, Owner Wholesaler, or `ADMIN`)
- **Response (`200 OK`)**: `{ "order": { ... }, "statusHistory": [ ... ] }`
- **Errors**: `403` / `404` if not authorized.

### `PATCH /api/orders/:id/status`
- **Auth**: `WHOLESALER` (must own `order.wholesaler_id`)
- **Request**: `{ "status": "CONFIRMED", "note": "Packed and ready" }`
  *(Allowed transitions: `PENDING -> CONFIRMED`, `CONFIRMED -> SHIPPED`, `SHIPPED -> DELIVERED`. Use `/cancel` for cancellations.)*
- **Response (`200 OK`)**: `{ "order": { ... } }`
- **Errors**: `409` invalid state transition.

### `POST /api/orders/:id/cancel`
- **Auth**: `CUSTOMER` (own order), `WHOLESALER` (own order), or `ADMIN`
- **Request**: `{ "reason": "Customer requested cancellation" }` (optional)
- **Response (`200 OK`)**: `{ "order": { "id": 101, "status": "CANCELLED", ... } }`
- **Errors**: `409` order already `SHIPPED`, `DELIVERED`, or `CANCELLED`.

---

## 7. Wholesaler Customer Details (`/api/wholesaler/customers`)
### `GET /api/wholesaler/customers`
- **Auth**: `WHOLESALER` only
- **Behavior**: Returns distinct customers (`id`, `fullName`, `email`) who have at least one order with `orders.wholesaler_id = req.session.userId`. Never exposes `password_hash`, `role`, or orders with other wholesalers.

---

## 8. Admin Endpoints (`/api/admin`)

### `POST /api/admin/wholesalers`
- **Auth**: `ADMIN` only
- **Request**: `{ "email": "wholesale@example.com", "password": "TempStrongPassword123!", "fullName": "Acme Wholesale" }`
- **Response (`201 Created`)**: `{ "user": { "id": 2, "email": "...", "fullName": "...", "role": "WHOLESALER", "isActive": true } }`

### `GET /api/admin/users`
- **Auth**: `ADMIN` only
- **Query**: `?role=WHOLESALER&isActive=true`
- **Response (`200 OK`)**: `{ "users": [ ... ] }` *(never includes `passwordHash`)*

### `PATCH /api/admin/users/:id/status`
- **Auth**: `ADMIN` only
- **Request**: `{ "isActive": false }`
- **Response (`200 OK`)**: `{ "user": { ... } }`
- **Errors**: `400` if Admin tries to deactivate themselves.

### `GET /api/admin/audit-logs`
- **Auth**: `ADMIN` only
- **Query**: `?actorUserId=1&action=ORDER_CANCELLED&page=1&limit=50`
- **Response (`200 OK`)**: `{ "items": [ ... ], "page": 1, "limit": 50, "total": 10 }`
