-- Migration 002: Products (Wholesaler-owned, soft-deletable, NUMERIC monetary storage)

CREATE TABLE IF NOT EXISTS products (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  wholesaler_id BIGINT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price NUMERIC(12, 2) NOT NULL,
  stock_quantity INTEGER NOT NULL,
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_products_price_positive CHECK (price > 0),
  CONSTRAINT chk_products_stock_non_negative CHECK (stock_quantity >= 0)
);

-- Allow SKU reuse only after a product has been soft-deleted.
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_wholesaler_sku_active
  ON products (wholesaler_id, sku)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_wholesaler_active
  ON products (wholesaler_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_active_name
  ON products (name)
  WHERE deleted_at IS NULL;
