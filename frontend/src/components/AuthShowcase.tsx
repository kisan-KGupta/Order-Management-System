export function AuthShowcase() {
  return (
    <aside className="auth-showcase" aria-hidden="true">
      <div className="auth-showcase-grid" />
      <div className="auth-showcase-inner">
        <div className="auth-showcase-head">
          <span className="auth-eyebrow">Operations ledger</span>
          <h2 className="auth-showcase-title">
            Inventory, supplier stock, and order fulfillment.
          </h2>
          <p className="auth-showcase-copy">
            Transactional stock control, role-scoped catalogues, and end-to-end order tracking.
          </p>
        </div>

        <div className="auth-ecosystem">
          <div className="auth-flow-card">
            <div className="auth-card-top">
              <span className="auth-mono">ORDER #1042</span>
              <span className="auth-pill">
                <span className="auth-pulse-dot" />
                Shipped
              </span>
            </div>
            <div className="auth-flow-steps">
              <div className="auth-flow-track">
                <div className="auth-flow-progress" />
              </div>
              <div className="auth-flow-labels">
                <span className="done">Placed</span>
                <span className="done">Confirmed</span>
                <span className="active">Shipped</span>
                <span>Delivered</span>
              </div>
            </div>
          </div>

          <div className="auth-stock-stack">
            <div className="auth-stock-card auth-float-a">
              <img src="/images/products/keyboard.webp" alt="" loading="eager" />
              <div className="auth-stock-info">
                <span className="auth-mono">KB-001 · BIN A-04</span>
                <strong>Wireless Keyboard</strong>
                <span className="auth-stock-meta">45 units on hand</span>
              </div>
              <svg className="auth-barcode" viewBox="0 0 44 24" fill="none">
                <path
                  d="M2 2v20M6 2v20M9 2v20M14 2v20M17 2v20M22 2v20M25 2v20M28 2v20M33 2v20M37 2v20M41 2v20"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
              </svg>
            </div>

            <div className="auth-stock-card auth-float-b">
              <img src="/images/products/hub.webp" alt="" loading="eager" />
              <div className="auth-stock-info">
                <span className="auth-mono">HB-001 · BIN B-12</span>
                <strong>USB-C Multiport Hub</strong>
                <span className="auth-stock-meta">28 units · Ready to pack</span>
              </div>
              <span className="auth-delta">+12</span>
            </div>

            <div className="auth-stock-card auth-float-c">
              <img src="/images/products/ssd.webp" alt="" loading="eager" />
              <div className="auth-stock-info">
                <span className="auth-mono">SSD-001 · BIN C-02</span>
                <strong>Portable NVMe SSD</strong>
                <span className="auth-stock-meta">64 units · Verified</span>
              </div>
              <span className="auth-delta">Synced</span>
            </div>
          </div>
        </div>

        <div className="auth-showcase-footer">
          <div>
            <strong>44 SKUs</strong>
            <span>Catalogued</span>
          </div>
          <div>
            <strong>3 Roles</strong>
            <span>Admin · Supplier · Buyer</span>
          </div>
          <div>
            <strong>ACID</strong>
            <span>Row-locked stock</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
