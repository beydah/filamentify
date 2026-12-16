<div align="center">

<img src="./assets/banner.svg" alt="Filamentify — Open-Source 3D Print Farm OS" width="100%" />

<br />

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg?style=flat-square)](../LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/beydah/filamentify/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/beydah/filamentify/actions)
[![Release](https://img.shields.io/github/v/release/beydah/filamentify?style=flat-square&color=38bdf8)](https://github.com/beydah/filamentify/releases)
[![React 19](https://img.shields.io/badge/React-19-131317?style=flat-square&logo=react&logoColor=61dafb)](https://react.dev)
[![Express 5](https://img.shields.io/badge/Express-5-131317?style=flat-square&logo=express&logoColor=ffffff)](https://expressjs.com)
[![SQLite WAL](https://img.shields.io/badge/SQLite-WAL-131317?style=flat-square&logo=sqlite&logoColor=38bdf8)](./DATABASE_SCHEMA.md)

**Self-hosted 3D Print Farm OS & Production Manager** — connect **Bambu Lab (LAN MQTT :8883)**, **Klipper/Moonraker**, **OctoPrint**, and **PrusaLink** printers, pack incoming orders onto 2D build plates, auto-dispatch via **CIELAB ΔE AMS matching**, and price every quote profitably.

[Architecture](./ARCHITECTURE.md) · [Database Schema](./DATABASE_SCHEMA.md) · [Security](./SECURITY.md) · [Changelog](./CHANGELOG.md)

</div>

---

## Live Product Tour

<div align="center">
  <img src="./assets/demo.gif" alt="Filamentify v2.0 Print Farm OS — 24s Live Walkthrough" width="100%" />
</div>

---

## Why Filamentify v2.0?

Commercial 3D print farm platforms lock telemetry, AMS color matching, plate batching, and unit-economics calculators behind per-printer SaaS subscriptions. **Filamentify v2.0** combines the best operational patterns of modern print farms into one fast, local-first TypeScript monorepo with zero cloud lock-in:

| Capability | What Ships Out of the Box |
| --- | --- |
| **Multi-Brand Fleet Telemetry** | Native **Bambu Lab LAN MQTT over TLS (`:8883`)**, **Klipper/Moonraker (`:7125`)**, **OctoPrint**, **PrusaLink**, plus a zero-setup 4-printer **Virtual Farm Simulator** (`X1-Carbon`, `P1S Combo`, `A1 Mini`, `Voron 2.4 R2`). |
| **SCADA Fleet Grid & AMS Rack** | Live Server-Sent Events (`/api/farm/stream`), left-accent color-coded status cards, Full/Compact toggle, visual **4-slot AMS tray rack (`A1–A4`)** with inline editor, and 1-click **`Clear Bed → Ready`** operator handoff. |
| **2D Shelf-Bin Plate Batching** | Groups open orders sharing material, nozzle diameter, and close perceptual color onto minimal 2D build plates using a Best-Fit Decreasing shelf packer with bed-utilization tracking. |
| **CIELAB ΔE Auto-Dispatch** | Matches queued plates against idle printers' loaded AMS trays by perceptual color distance (CIELAB ΔE), nozzle size, bed dimensions, and priority-weighted **$S_j$** deadline/setup scoring. |
| **Industrial Cost & Fee Engine** | Computes net filament + AMS purge waste + electricity (kWh) + hourly machine depreciation + bench labor + failure buffer % + grossed-up marketplace fees (Etsy/Shopify) + batch tier discounts (`5+: -6%`, `15+: -12%`, `50+: -18%`), with 1-click **Quote → Order**. |
| **3D Catalog & Stock Ledger** | Three.js interactive `.stl` previewer, filament weight ledger, sub-product BOM relations, TR/EN localization, and Dark/Light themes. |

---

## System Architecture

<img src="./assets/architecture.svg" alt="Filamentify v2.0 System Architecture" width="100%" />

Full protocol specifications, algorithms, and API contracts are documented in **[`ARCHITECTURE.md`](./ARCHITECTURE.md)**.

---

## Quick Start (60 Seconds)

```bash
git clone https://github.com/beydah/filamentify.git
cd filamentify
cp .env.example .env

# Install server & client dependencies
cd apps/server && npm ci
cd ../client && npm ci
cd .. && npm ci

# Start Express 5 API (:3001) + React 19 Vite Client (:5173)
npm run dev
```

Open **`http://localhost:5173`** — four live simulated printers (`X1-Carbon #01`, `P1S Combo #02`, `A1 Mini #03`, `Voron 2.4 R2 #04`), sample customer orders, queued plates, and pricing presets boot automatically (`SEED_DEMO_FARM=true`). Set `SEED_DEMO_FARM=false` in `.env` for a clean production database.

### Connect a Real Bambu Lab Printer (LAN Only Mode)

1. On your Bambu Lab printer screen, enable **Settings → Network → LAN Only Mode**.
2. Note the printer's **IP Address**, **Serial Number**, and **8-digit Access Code**.
3. In Filamentify, go to **Print Farm → Connect Printer → Bambu Lab LAN**, enter those fields, and click **Add Printer Node**.
4. Filamentify opens a local TLS MQTT session on port `8883` (`bblp` + Access Code), subscribes to `device/<serial>/report`, streams live temperatures, layer progress, and `A1–A4` AMS tray data, and keeps credentials masked in API responses.

---

## Ready-to-Use AI Agent Setup Prompt

Copy and paste this prompt into **Antigravity**, **Claude Code**, **Codex**, or **Cursor** to clone, verify, and run Filamentify automatically:

```text
Inspect https://github.com/beydah/filamentify (read docs/README.md and docs/ARCHITECTURE.md first).
Clone the repository, copy .env.example to .env with a secure random ADMIN_TOKEN (matching VITE_ADMIN_TOKEN),
install dependencies in apps/server, apps/client, and apps/, run both server and client test suites + builds,
and launch the local Print Farm OS dev server so I can open http://localhost:5173.
```

---

## Verification & Quality Gates

```bash
# Backend: TypeScript compile + 13 API, MQTT, CIELAB ΔE, 2D Batcher & Security tests
cd apps/server && npm test

# Frontend: ESLint + 23 unit/pricing tests + TypeScript & Vite production bundle
cd apps/client && npm run lint && npm test && npm run build
```

---

## Repository Structure

```text
filamentify/
├── apps/
│   ├── server/                 # Express 5 + TypeScript + SQLite WAL + MQTT :8883
│   │   ├── src/
│   │   │   ├── routes/farm.ts  # Fleet, SSE stream, Orders, Queue, Pricing REST API
│   │   │   ├── services/       # printer-adapters, color-matcher, plate-batcher, pricing-engine
│   │   │   ├── db.ts           # 14-table SQLite schema & idempotent farm seeder
│   │   │   ├── security.ts     # Strict binary STL/3MF validator & rate limiting
│   │   │   └── auth.ts         # crypto.timingSafeEqual admin authentication
│   │   └── tests/              # api.test.mjs + farm.test.mjs
│   └── client/                 # React 19 + Vite 8 + Tailwind + Radix + Three.js
│       ├── src/
│       │   ├── hooks/          # use-farm-stream.ts (SSE + polling fallback)
│       │   ├── lib/            # farm-api.ts, farm-types.ts, farm-pricing-local.mjs
│       │   └── routes/admin/   # dashboard, machines, orders, stats, filament, models, products
│       └── tests/              # runtime-config, admin-logic, farm-pricing tests
├── docs/                       # 5 canonical docs + Matte Carbon SVG/PNG assets
└── .env.example                # Shared runtime & farm seeder configuration
```

---

## Contributing & License

Pull requests that add printer protocol adapters, slicer metadata parsers (`.3mf` / `.gcode`), or farm metrics are welcome. Keep `apps/server` tests and `apps/client` lint/test/build green before opening a PR.

Released under the **[MIT License](../LICENSE)** by [@beydah](https://github.com/beydah).
