# Architecture — Filamentify v2.0 Print Farm OS

Filamentify is a local-first TypeScript monorepo structured around an **Express 5 + SQLite WAL** orchestration server (`apps/server`) and a **React 19 + Vite 8** real-time operations console (`apps/client`).

---

## 1. Multi-Brand Printer Adapter Layer (`apps/server/src/services/printer-adapters.ts`)

All fleet hardware connects through a unified `farmHub` singleton that normalizes live machine telemetry into the `Printer_TB` schema and broadcasts snapshots over Server-Sent Events (`/api/farm/stream`).

| Protocol | Transport | Endpoint / Topic | Supported Controls |
| --- | --- | --- | --- |
| **`bambu_mqtt`** | MQTT over TLS (`:8883`) | Sub: `device/{serial}/report`<br>Pub: `device/{serial}/request` | Live nozzle/bed/chamber temps, `mc_percent`, `layer_num/total_layer_num`, `ams.ams[].tray[]` (`A1–A4`), `pause`, `resume`, `stop`, `pushall` sync. |
| **`moonraker`** | HTTP REST (`:7125`) | `GET /printer/objects/query?extruder&heater_bed&print_stats&display_status` | Live telemetry polling + `/printer/print/{pause,resume,cancel}`. |
| **`octoprint`** | HTTP REST (`X-Api-Key`) | `GET /api/printer` & `/api/job` | Live thermal/job polling + `POST /api/job` (`pause`, `cancel`). |
| **`prusalink`** | HTTP REST (`X-Api-Key`) | `GET /api/v1/status` | Live state/progress polling + job pause/resume/stop. |
| **`virtual`** | In-process ticker | Deterministic 2.5s tick loop | Realistic thermal ramp, layer progression, `printing → bed_clear` completion, and 1-click `clear_bed → idle` transitions. |

### Bambu Lab LAN Payload Normalization
`parseBambuReportPayload()` handles both full (`pushall`) and incremental (`push_status`) JSON frames:
- Maps `gcode_state` (`RUNNING` → `printing`, `PAUSE` → `paused`, `FINISH` → `bed_clear`, `FAILED` → `error`, `IDLE` → `idle`).
- Normalizes Bambu 8-character RGBA hex codes (`RRGGBBAA`) to standard 6-digit `#RRGGBB` and extracts `tray_type`, `remain`, and `tray_now` active slot highlight.

---

## 2. CIELAB ΔE Color & AMS Slot Matching (`apps/server/src/services/color-matcher.ts`)

RGB Euclidean distance misrepresents human color perception. Filamentify converts both the order's target color and each loaded AMS tray (`A1–A4`) through **sRGB → Linear RGB → CIE XYZ (D65) → CIELAB ($L^*, a^*, b^*$)** and computes perceptual distance:

$$\Delta E^*_{76} = \sqrt{(L^*_1 - L^*_2)^2 + (a^*_1 - a^*_2)^2 + (b^*_1 - b^*_2)^2}$$

`evaluatePrinterForJob()` enforces hard constraints before scoring:
1. Printer status must be `idle` (finished beds in `bed_clear` are blocked until an operator confirms clearance).
2. Bed dimensions must satisfy `BedX >= RequiredBedX` and `BedY >= RequiredBedY`.
3. Nozzle diameter must match within `0.05 mm`.
4. At least one AMS tray must match the required `Material` (e.g., `PLA` / `PETG` / `ABS`) with `remainPercent >= 10%` and $\Delta E \le 32$.

---

## 3. 2D Shelf-Bin Plate Batching & $S_j$ Auto-Dispatch (`apps/server/src/services/plate-batcher.ts`)

### Plate Packing (`batchOrdersIntoPlates`)
1. Orders in `new` status are grouped into compatible buckets by `(Material, NozzleMm, ColorCluster)` where colors within $\Delta E \le 12$ share a bucket.
2. Each part footprint `(W + 8 mm margin, D + 8 mm margin)` is sorted descending by height/area and placed via a **2D Best-Fit Decreasing shelf algorithm** with optional $90^\circ$ rotation.
3. Each resulting plate records `RequiredBedX`, `RequiredBedY`, `PartCount`, `PlateUtilizationPct`, and aggregate print time (applying a 10% shared heating/calibration savings for multi-part plates).

### Priority-Weighted Auto-Dispatch (`computeDispatchScore`)
Queued plates are ranked by a composite dispatch priority score:

$$S_j = 30 \cdot \text{Priority} + \text{UrgencyBonus}(\text{DueAt}) + 1.5 \cdot \text{WaitHours} + 0.25 \cdot \text{PlateUtilizationPct}$$

The top-scoring plate is paired with the highest-fitness idle printer (minimizing $\Delta E$ color error and bed-size overhang).

---

## 4. Industrial 3D Print Pricing Engine (`apps/server/src/services/pricing-engine.ts`)

Mirrored deterministically on client (`apps/client/src/lib/farm-pricing-local.mjs`) and server (`POST /api/pricing/calculate`):

- **Material + AMS Purge:** `(modelGrams + purgeGrams) * (spoolPrice / spoolWeightGrams)`
- **Electricity:** `(printerWatts / 1000) * printHours * electricityKwhRate`
- **Machine Depreciation:** `(printerCost / printerLifespanHours) * printHours`
- **Bench Labor:** `effectiveLaborMinutes / 60 * laborHourlyRate` (28% setup amortization at `qty >= 5`)
- **Risk-Adjusted Cost:** `baseCost * (1 + failureRatePct / 100)`
- **Volume Tiers:** Automatic margin discount (`5+: -6%`, `15+: -12%`, `50+: -18%`)
- **Grossed-Up Marketplace Fees:** `suggestedPrice = netTarget / (1 - marketplaceFeePct / 100)` so platform commissions (Etsy/Shopify) never silently erode target net profit.

---

## 5. REST & SSE Surface (`apps/server/src/routes/farm.ts`)

All `/api/*` endpoints (except `/api/ping`) require `ADMIN_TOKEN` via `Authorization: Bearer`, `X-Admin-Token`, or `?token=` (for native browser `EventSource`).

| Method & Path | Purpose |
| --- | --- |
| `GET /api/farm/stream` | Live Server-Sent Events (`event: telemetry`) pushing full `FarmOverview` every tick/mutation. |
| `GET /api/farm/overview` | Fleet KPIs, printers, orders, and queue jobs snapshot. |
| `GET/POST/PATCH/DELETE /api/printers` | Printer CRUD with masked credentials and automatic live adapter attachment. |
| `POST /api/printers/:id/command` | `pause`, `resume`, `stop`, `clear_bed`, `sync`, `test_connection`. |
| `PATCH /api/printers/:id/ams` | Update `A1–A4` AMS filament slots live. |
| `GET/POST/DELETE /api/orders` & `POST /api/orders/:id/enqueue` | Order intake and single-order plate creation. |
| `POST /api/queue/optimize` | 2D shelf-bin batching across all open orders. |
| `POST /api/queue/auto-dispatch` | CIELAB ΔE + $S_j$ automatic fleet dispatch. |
| `GET/POST /api/pricing/profiles` & `POST /api/pricing/calculate` | Pricing preset management and deterministic cost/margin quotes. |
