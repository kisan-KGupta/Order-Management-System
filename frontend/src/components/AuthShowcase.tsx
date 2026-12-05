import { Brand } from './ui/Brand.tsx';

export function AuthShowcase() {
  return (
    <aside className="auth-showcase" aria-hidden="true">
      <div className="auth-showcase-grid" />
      <div className="auth-showcase-inner">
        <div className="auth-showcase-top">
          <Brand />
          <span className="auth-eyebrow">The journey of an order</span>
        </div>

        <div className="auth-showcase-head">
          <h2 className="auth-showcase-title">From shelf to doorstep.</h2>
          <p className="auth-showcase-copy">
            Manage your inventory, connect with suppliers and keep every order moving.
          </p>
        </div>

        <div className="journey-stage">
          <svg className="journey-svg" viewBox="0 0 480 230" fill="none">
            {/* Architectural horizon & route line */}
            <line x1="20" y1="188" x2="460" y2="188" stroke="#E5E5E8" strokeWidth="1.5" />
            <path
              d="M148 156 H286"
              stroke="#B9BAC2"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />

            {/* Warehouse Shelving Unit */}
            <g className="journey-shelves">
              <rect x="28" y="42" width="120" height="146" rx="6" fill="#FFFFFF" stroke="#E5E5E8" strokeWidth="1.5" />
              <line x1="28" y1="90" x2="148" y2="90" stroke="#E5E5E8" strokeWidth="1.5" />
              <line x1="28" y1="138" x2="148" y2="138" stroke="#E5E5E8" strokeWidth="1.5" />
              {/* Top shelf packages */}
              <rect x="42" y="56" width="28" height="34" rx="3" fill="#EEEEF0" stroke="#D4D4D8" />
              <rect x="76" y="62" width="32" height="28" rx="3" fill="#B9BAC2" />
              <rect x="114" y="58" width="20" height="32" rx="3" fill="#EEEEF0" stroke="#D4D4D8" />
              {/* Middle shelf packages */}
              <rect x="42" y="106" width="36" height="32" rx="3" fill="#34343A" />
              <rect x="50" y="114" width="20" height="4" rx="1" fill="#B9BAC2" />
              <rect x="84" y="108" width="26" height="30" rx="3" fill="#EEEEF0" stroke="#D4D4D8" />
              <rect x="116" y="112" width="18" height="26" rx="3" fill="#B9BAC2" />
              {/* Bottom shelf packages */}
              <rect x="42" y="152" width="44" height="36" rx="3" fill="#EEEEF0" stroke="#D4D4D8" />
              <rect x="92" y="156" width="42" height="32" rx="3" fill="#B9BAC2" />
            </g>

            {/* Moving parcel on dock */}
            <g className="journey-parcel">
              <rect x="182" y="138" width="28" height="24" rx="3" fill="#FFFFFF" stroke="#34343A" strokeWidth="1.5" />
              <line x1="182" y1="146" x2="210" y2="146" stroke="#B9BAC2" strokeWidth="1.5" />
            </g>

            {/* Modern Graphite Delivery Van */}
            <g className="journey-van">
              <ellipse cx="352" cy="191" rx="76" ry="5" fill="#E5E5E8" />
              <rect x="264" y="102" width="118" height="72" rx="7" fill="#FFFFFF" stroke="#34343A" strokeWidth="1.8" />
              <rect x="272" y="112" width="16" height="52" rx="2" fill="#EEEEF0" />
              <text
                x="332"
                y="142"
                textAnchor="middle"
                fill="#18181B"
                fontSize="14"
                fontWeight="600"
                letterSpacing="0.12em"
                fontFamily="Geist, system-ui, sans-serif"
              >
                IOMS
              </text>
              <path d="M382 118h34l20 18v38h-54V118Z" fill="#EEEEF0" stroke="#34343A" strokeWidth="1.8" />
              <path d="M390 126h20l13 13h-33v-13Z" fill="#FFFFFF" stroke="#D4D4D8" strokeWidth="1.2" />
              <circle cx="300" cy="178" r="13" fill="#18181B" />
              <circle cx="300" cy="178" r="5" fill="#B9BAC2" />
              <circle cx="408" cy="178" r="13" fill="#18181B" />
              <circle cx="408" cy="178" r="5" fill="#B9BAC2" />
            </g>
          </svg>

          <div className="journey-milestones">
            <span>Products</span>
            <span>Suppliers</span>
            <span>Orders</span>
            <span>Deliveries</span>
          </div>
        </div>

        <div className="auth-showcase-caption">Inventory. Orders. Deliveries.</div>
      </div>
    </aside>
  );
}
