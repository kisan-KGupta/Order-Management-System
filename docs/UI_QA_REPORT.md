# UI & Visual QA Report — Modern Graphite Redesign

**Branch**: `feature/premium-ui-ux`  
**Theme**: Modern Graphite (`#F5F5F5`, `#FFFFFF`, `#18181B`, `#71717A`, `#34343A`, `#EEEEF0`, `#B9BAC2`, `#E5E5E8`, Geist Variable)

## 1. Automated Browser & Accessibility Verification

Executed via `frontend/npm run test:browser` (`backend/scripts/browser-qa.mjs`) against a loopback-only Express + Vite production build backed by the isolated `inventory_orders_test` PostgreSQL database (`test_user` confirmed restricted from `inventory_orders`).

- **Screens verified (22/22)**:
  - Auth: `login`, `registration`
  - Admin: `admin-overview`, `admin-users`, `admin-wholesalers`, `admin-orders`, `admin-audit`, `admin-account`
  - Customer: `customer-catalogue`, `product-details`, `customer-cart`, `checkout`, `customer-orders`, `customer-tracking`, `customer-account`
  - Wholesaler: `wholesaler-overview`, `wholesaler-products`, `wholesaler-inventory`, `wholesaler-orders`, `wholesaler-customers`, `wholesaler-movements`, `wholesaler-account`
- **Viewports checked on every screen (6/6)**: `360px`, `390px`, `768px`, `1024px`, `1440px`, `1920px`
  - Horizontal overflow (`scrollWidth <= clientWidth`): **PASS** (0 overflows across all 22 × 6 = 132 checks)
  - Geist font loaded (`document.fonts.check('14px Geist')`): **PASS**
- **WCAG 2.0/2.1/2.2 A & AA (`@axe-core/playwright`)**: **PASS** (`WCAG findings: []`)
- **Console / Page / 5xx errors**: **PASS** (0 errors)

## 2. Implemented UI/UX & Functional Upgrades

> **Note**: The Unslop skill is not installed in this environment; its design principles (removing visual clutter, improving typography/alignment, fixing awkward copy, and verifying actual rendered screens) were applied directly.

1. **Authentication Redesign — "The Journey of an Order" (`IntroSplash.tsx`, `AuthShowcase.tsx`, `AuthViews.tsx`, `App.tsx`, `styles.css`)**:
   - Added a ~2.0s Modern Graphite opening intro (`IntroSplash.tsx`) showing the IOMS brand reveal, warehouse shelves, parcel loading, and delivery van departure with `"Everything in motion."` / `"Your workspace is getting ready."` (gated to initial tab entry via `sessionStorage`, skipped under `prefers-reduced-motion: reduce`, and never flashing login to authenticated users).
   - Replaced the technical left panel with `"The Journey of an Order"` (*"From shelf to doorstep."* / `"Inventory. Orders. Deliveries."`) featuring architectural warehouse shelving, a dock parcel, and a Modern Graphite IOMS delivery van.
   - Refined `AuthViews.tsx` (`"Welcome back."` / `"Let's get started."`, `420px` form width, `48px` input heights, `ArrowRight` hover glide, mobile-first layout).
2. **Shared Collapsible Sidebar (`AppShell.tsx`, `styles.css`)**:
   - Replaced the empty vertical icon rail and duplicate topbar links with a unified collapsible sidebar (`232px` expanded, `68px` collapsed, persisted in `localStorage` under `ioms.sidebar.collapsed`, Lucide icons, tooltips in collapsed mode, bottom profile/settings/logout, and mobile slide-over drawer).
3. **Wholesaler & Admin Dashboard Overviews (`WholesalerDashboard.tsx`, `AdminDashboard.tsx`, `ActivityChart.tsx`)**:
   - Added personalized welcome headers and contextual CTAs, 6 real-data Wholesaler KPIs, Order Status Distribution bars from `GET /api/auth/summary`, Stock Availability summary, Recent Orders table, and an empty state for `ActivityChart` when 0 orders exist.
4. **Secure Product Image Upload & Redesigned Forms (`ProductMediaManager.tsx`, `ProductImage.tsx`, `006_product_images.sql`, `imageStorage.ts`, `upload.ts`)**:
   - Multipart upload (`multer` memoryStorage + `sharp` decode/strip/re-encode to WebP, max 5 images/product, 5 MB/file, 4096px max, SVG/polyglot rejection, random UUID storage keys, path traversal guards, CSRF + rate limit + ownership checks, persistent `backend/uploads/` storage).
   - Upgraded Add/Edit Product modals into structured 2-column forms (`Product media`, `General information`, `Pricing and inventory`).
5. **Depot Animated Place Order Button (`DepotOrderButton.tsx`, `CustomerDashboard.tsx`)**:
   - Adapted from Code and Chill's Depot button into Modern Graphite (`#34343A` / `#27272A` / `#F5F5F5` / `#B9BAC2`, `IOMS` van, restrained `#2f5741` confirmation) with a real async API state machine (`idle`, `animating`, `awaiting`, `success`, `error`), `prefers-reduced-motion` support, `aria-live="polite"` announcements, and preserved `Idempotency-Key` on retries.
6. **Idempotent Wholesaler Demo Data (`seedWholesalerDemo.ts`)**:
   - Added `npm run db:seed-wholesaler-demo` (development-only, idempotent) populating 16 products, 8 demo buyers, and 22 service-layer orders for `whole@saler.com` ("Ramesh").
