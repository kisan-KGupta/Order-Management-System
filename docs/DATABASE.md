# Database Design

## 1. Technology & Conventions
- **Engine**: PostgreSQL
- **Driver**: `node-postgres` (`pg`) with parameterized queries (`$1, $2, ...`) only.
- **IDs**: `BIGINT GENERATED ALWAYS AS IDENTITY` (or `UUID`—using `BIGINT` identity keys keeps joins fast, indexes compact, and deterministic `ORDER BY id` locking simple).
- **Money**: Stored as `NUMERIC(12, 2)` (`price`, `total_amount`, `unit_price`, `line_total`) rather than floating-point types to guarantee exact decimal arithmetic.
- **Timestamps**: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ sessions : "has"
    users ||--o{ products : "wholesaler owns"
    users ||--o{ orders : "customer places"
    users ||--o{ orders : "wholesaler fulfills"
    users ||--o{ stock_movements : "actor"
    users ||--o{ order_status_history : "changed by"
    users ||--o{ audit_logs : "actor"

    orders ||--|{ order_items : "contains"
    products ||--o{ order_items : "referenced by"
    products ||--o{ stock_movements : "tracks"
    orders ||--o{ stock_movements : "causes"
    orders ||--|{ order_status_history : "logs"

    users {
        bigint id PK
        text email UK
        text password_hash
        text full_name
        text role
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    sessions {
        text sid PK
        bigint user_id FK
        jsonb data
        timestamptz expires_at
        timestamptz created_at
    }

    products {
        bigint id PK
        bigint wholesaler_id FK
        text sku
        text name
        text description
        numeric price
        integer stock_quantity
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    orders {
        bigint id PK
        bigint customer_id FK
        bigint wholesaler_id FK
        text status
        numeric total_amount
        text idempotency_key
        timestamptz created_at
        timestamptz updated_at
    }

    order_items {
        bigint id PK
        bigint order_id FK
        bigint product_id FK
        integer quantity
        numeric unit_price
        numeric line_total
    }

    stock_movements {
        bigint id PK
        bigint product_id FK
        bigint order_id FK
        bigint actor_user_id FK
        text movement_type
        integer quantity_delta
        integer balance_after
        text reason
        timestamptz created_at
    }

    order_status_history {
        bigint id PK
        bigint order_id FK
        text from_status
        text to_status
        bigint changed_by_user_id FK
        text note
        timestamptz created_at
    }

    audit_logs {
        bigint id PK
        bigint actor_user_id FK
        text action
        text entity_type
        bigint entity_id
        jsonb metadata
        text ip_address
        timestamptz created_at
    }
```

---

## 3. Table Definitions, Constraints & Indexes

### 3.1 `users`
Stores Admins, Wholesalers, and Customers.
- `id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
- `email TEXT NOT NULL UNIQUE` (normalized lowercase on write, `CHECK (email = LOWER(email))`)
- `password_hash TEXT NOT NULL` (Argon2id)
- `full_name TEXT NOT NULL`
- `role TEXT NOT NULL CHECK (role IN ('ADMIN', 'WHOLESALER', 'CUSTOMER'))`
- `is_active BOOLEAN NOT NULL DEFAULT TRUE`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Indexes**: `UNIQUE (email)`, `INDEX idx_users_role (role)`
- **Deletion Behavior**: Users are deactivated (`is_active = FALSE`), not hard-deleted, to preserve order, stock movement, and audit history (`ON DELETE RESTRICT`).

### 3.2 `sessions`
PostgreSQL-backed session storage.
- `sid TEXT PRIMARY KEY` (cryptographically random session token/ID)
- `user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- `data JSONB NOT NULL DEFAULT '{}'::jsonb`
- `expires_at TIMESTAMPTZ NOT NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Indexes**: `INDEX idx_sessions_user_id (user_id)`, `INDEX idx_sessions_expires_at (expires_at)` (for expired session cleanup).
- **Deletion Behavior**: `ON DELETE CASCADE` when a user is removed; expired sessions cleaned periodically or on read.

### 3.3 `products`
Inventory items owned by a single wholesaler.
- `id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
- `wholesaler_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT`
- `sku TEXT NOT NULL`
- `name TEXT NOT NULL`
- `description TEXT NOT NULL DEFAULT ''`
- `price NUMERIC(12, 2) NOT NULL CHECK (price > 0)`
- `stock_quantity INTEGER NOT NULL CHECK (stock_quantity >= 0)`
- `deleted_at TIMESTAMPTZ NULL` (Soft deletion)
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Constraints & Indexes**:
  - Partial unique index: `UNIQUE (wholesaler_id, sku) WHERE deleted_at IS NULL` (allows SKU reuse only after soft-delete).
  - `INDEX idx_products_wholesaler_active (wholesaler_id) WHERE deleted_at IS NULL`
- **Deletion Behavior**: Soft delete only (`SET deleted_at = NOW()`). Hard deletes are blocked if referenced by `order_items` (`ON DELETE RESTRICT`).

### 3.4 `orders`
Order header linking one customer and one wholesaler.
- `id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
- `customer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT`
- `wholesaler_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT`
- `status TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'))`
- `total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0)`
- `idempotency_key TEXT NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Constraints & Indexes**:
  - `UNIQUE (customer_id, idempotency_key)` (PostgreSQL treats multiple `NULL`s as distinct, while non-null keys deduplicate retries).
  - `INDEX idx_orders_customer_created (customer_id, created_at DESC)`
  - `INDEX idx_orders_wholesaler_created (wholesaler_id, created_at DESC)`
  - `INDEX idx_orders_status (status)`
- **Deletion Behavior**: Never deleted (`ON DELETE RESTRICT`); cancelled via status transition.

### 3.5 `order_items`
Line items with historical unit price snapshots.
- `id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
- `order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE`
- `product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE RESTRICT`
- `quantity INTEGER NOT NULL CHECK (quantity > 0)`
- `unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price > 0)`
- `line_total NUMERIC(12, 2) NOT NULL CHECK (line_total = ROUND(quantity * unit_price, 2))`
- **Constraints & Indexes**:
  - `UNIQUE (order_id, product_id)` (prevents duplicate product lines in the same order).
  - `INDEX idx_order_items_order_id (order_id)`
  - `INDEX idx_order_items_product_id (product_id)`

### 3.6 `stock_movements`
Immutable append-only ledger of every inventory change.
- `id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
- `product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE RESTRICT`
- `order_id BIGINT NULL REFERENCES orders(id) ON DELETE RESTRICT`
- `actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT`
- `movement_type TEXT NOT NULL CHECK (movement_type IN ('INITIAL', 'ADJUSTMENT', 'ORDER_DEDUCTION', 'ORDER_CANCELLATION'))`
- `quantity_delta INTEGER NOT NULL CHECK (quantity_delta <> 0)`
- `balance_after INTEGER NOT NULL CHECK (balance_after >= 0)`
- `reason TEXT NOT NULL DEFAULT ''`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Indexes**: `INDEX idx_stock_movements_product_created (product_id, created_at DESC)`, `INDEX idx_stock_movements_order_id (order_id)`

### 3.7 `order_status_history`
Immutable audit trail of order state transitions.
- `id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
- `order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE`
- `from_status TEXT NULL CHECK (from_status IN ('PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'))`
- `to_status TEXT NOT NULL CHECK (to_status IN ('PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'))`
- `changed_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT`
- `note TEXT NOT NULL DEFAULT ''`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Indexes**: `INDEX idx_order_status_history_order_created (order_id, created_at ASC)`

### 3.8 `audit_logs`
System-wide security and administrative audit trail.
- `id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
- `actor_user_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL`
- `action TEXT NOT NULL` (e.g., `USER_LOGIN`, `WHOLESALER_CREATED`, `USER_DEACTIVATED`, `PRODUCT_SOFT_DELETED`)
- `entity_type TEXT NOT NULL` (e.g., `user`, `product`, `order`)
- `entity_id BIGINT NULL`
- `metadata JSONB NOT NULL DEFAULT '{}'::jsonb` (never store passwords or secrets here)
- `ip_address TEXT NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Indexes**: `INDEX idx_audit_logs_created (created_at DESC)`, `INDEX idx_audit_logs_actor (actor_user_id, created_at DESC)`
