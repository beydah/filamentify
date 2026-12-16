# Changelog

All notable changes to **Filamentify** are documented here.

---

## [2.0.0] — Print Farm OS Release

### Added
- **Multi-Brand Printer Adapter Hub (`apps/server/src/services/printer-adapters.ts`):**
  - Native **Bambu Lab LAN MQTT over TLS (`:8883`)** telemetry subscriber (`device/{serial}/report`) and command publisher (`pause`, `resume`, `stop`, `pushall`).
  - **Klipper / Moonraker (`:7125`)**, **OctoPrint**, and **PrusaLink** HTTP REST adapters.
  - Zero-setup 4-printer **Virtual Farm Simulator** (`Bambu X1-Carbon #01`, `Bambu P1S Combo #02`, `Bambu A1 Mini #03`, `Voron 2.4 R2 #04`) with live thermal/progress ticks (`SEED_DEMO_FARM=true`).
- **Real-Time Print Farm Dashboard (`apps/client/src/routes/admin/machines.tsx`):**
  - Live Server-Sent Events (`/api/farm/stream`) via `useFarmStream` hook with automatic polling fallback.
  - Left-accent SCADA status cards (`Printing`, `Ready`, `Bed Clear Needed`, `Paused`, `Fault`, `Offline`), Full/Compact density toggle, filter pills, visual **4-slot AMS tray rack (`A1–A4`)** with inline tray editor, 1-click **`Clear Bed → Ready`**, and **`+ Connect Printer`** modal.
- **2D Shelf-Bin Plate Batcher & CIELAB ΔE Auto-Dispatch (`plate-batcher.ts`, `color-matcher.ts`, `orders.tsx`):**
  - Best-Fit Decreasing 2D build-plate packing grouping orders by material, nozzle, and color cluster ($\Delta E \le 12$).
  - Perceptual CIELAB ΔE AMS slot scoring and priority-weighted **$S_j$** auto-dispatch across idle printers.
  - 4-column **Kanban Print Queue Board** (`Queued`, `Printing`, `Bed Clear`, `Completed`) plus customer order intake table.
- **Industrial 3D Print Cost & Profit Engine (`pricing-engine.ts`, `farm-pricing-local.mjs`, `stats.tsx`):**
  - Calculates net material, AMS purge/support waste, kWh power, hourly machine depreciation, amortized bench labor, failure buffer %, grossed-up marketplace fees (Etsy/Shopify), target margin, and automatic volume tiers (`5+: -6%`, `15+: -12%`, `50+: -18%`), with 1-click **Create Order from Quote**.
- **Farm Command Center (`apps/client/src/routes/admin/dashboard.tsx`):**
  - 6 live KPI cards, Management-by-Exception operator alert strip (finished beds, faults, low-stock spools), fleet snapshot, and active queue preview.
- **Brand & Documentation Overhaul:**
  - New Matte Carbon isometric spool logo (`docs/assets/logo.svg`, `favicon.svg`), upgraded `banner.svg`, `architecture.svg`, and 1280×640 `social-preview.png`.
  - Consolidated documentation into 5 canonical files under `docs/`.

### Security & Fixes
- Fixed critical STL upload validation bypass in `apps/server/src/security.ts` (now enforces exact binary STL triangle byte-length invariant, ASCII STL syntax checks, `.3mf` ZIP magic bytes, and executable header rejection).
- Upgraded `apps/server/src/auth.ts` to constant-time SHA-256 `crypto.timingSafeEqual` token comparison.
- Masked stored printer `AccessCode` and `ApiKey` secrets in all API responses and SSE streams.
- Resolved all **5 GitHub Dependabot security alerts → 0** (`cross-spawn`, `minimatch`, `i18next`, plus server `semver`).
- Expanded automated test coverage to **13 backend tests** (`api.test.mjs` + `farm.test.mjs`) and **23 frontend tests** (`runtime-config`, `admin-logic`, `farm-pricing`).

---

## [1.0.0] — Initial Catalog & Inventory Release
- Initial React + Vite + Express + SQLite 3D model library, Three.js STL previewer, filament inventory tracker, hardware material stocks, and product BOM relations.
