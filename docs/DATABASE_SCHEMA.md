# Database Schema — Filamentify v2.0

Filamentify runs on **SQLite 3 in WAL mode** (`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`) managed automatically at startup in `apps/server/src/db.ts`.

---

## 1. Print Farm Operations Tables (New in v2.0)

### `Printer_TB`
Stores connected physical LAN printers (`bambu_mqtt`, `moonraker`, `octoprint`, `prusalink`) and virtual simulation nodes.

| Column | Type | Notes |
| --- | --- | --- |
| `ID` | `INTEGER PK` | Auto-increment printer node ID |
| `Name`, `Brand`, `Model` | `TEXT` | Display identity (`bambulab`, `klipper`, `octoprint`, `prusalink`, `simulator`) |
| `Protocol`, `Host`, `Port` | `TEXT / INTEGER` | Transport binding (e.g., `bambu_mqtt`, `192.168.1.50`, `8883`) |
| `SerialNumber`, `AccessCode`, `ApiKey` | `TEXT` | Stored locally; `AccessCode` and `ApiKey` are masked (`••••••••`) in API responses |
| `NozzleMm`, `BedX`, `BedY`, `BedZ` | `REAL / INTEGER` | Physical envelope used by 2D plate batcher & auto-dispatch |
| `PowerWatts`, `HourlyDepreciation` | `REAL` | Cost parameters for energy & wear calculations |
| `Status`, `Progress`, `CurrentJobId`, `CurrentTaskName` | `TEXT / REAL / INTEGER` | `idle`, `printing`, `paused`, `bed_clear`, `error`, `offline` |
| `LayerNum`, `TotalLayers`, `RemainingMinutes` | `INTEGER` | Live print progress counters |
| `NozzleTemp`, `NozzleTarget`, `BedTemp`, `BedTarget`, `ChamberTemp` | `REAL` | Live thermal telemetry (°C) |
| `AmsJson` | `TEXT (JSON)` | Array of `AmsTray` (`slot`, `material`, `colorHex`, `colorName`, `remainPercent`, `active`) |
| `CameraUrl`, `LastError`, `TotalPrintHours`, `LastSeenAt` | `TEXT / REAL` | Diagnostics & lifetime utilization |

### `Order_TB`
Customer production orders from Etsy, Shopify, Direct, or B2B channels.

| Column | Type | Notes |
| --- | --- | --- |
| `ID`, `OrderCode` | `INTEGER PK / TEXT UNIQUE` | Unique order reference (`ORD-2026-...`) |
| `CustomerName`, `CustomerEmail`, `Channel` | `TEXT` | Customer metadata & sales channel |
| `ProductName`, `Material`, `ColorHex`, `ColorName` | `TEXT` | Target material & perceptual color target |
| `Quantity`, `PartWidthMm`, `PartDepthMm`, `PartHeightMm` | `INTEGER / REAL` | 2D shelf-bin geometry inputs |
| `GramsPerUnit`, `PurgeGramsPerUnit`, `MinutesPerUnit`, `NozzleMm` | `REAL` | Filament consumption, AMS purge, cycle time & nozzle |
| `Priority`, `DueAt` | `INTEGER / TEXT` | `1–5` priority & ISO deadline for $S_j$ dispatch scoring |
| `UnitPrice`, `TotalPrice`, `EstimatedCost`, `EstimatedProfit` | `REAL` | Unit & order economics |
| `Status`, `Notes`, `CreatedAt` | `TEXT` | `new`, `queued`, `printing`, `post_processing`, `completed`, `cancelled` |

### `PrintJob_TB`
Batched 2D build plates queued or printing across the farm.

| Column | Type | Notes |
| --- | --- | --- |
| `ID`, `JobCode`, `OrderIdsJson`, `BatchName` | `INTEGER / TEXT` | Linked source orders & batch label |
| `Material`, `ColorHex`, `ColorName`, `NozzleMm` | `TEXT / REAL` | Shared plate compatibility key |
| `RequiredBedX`, `RequiredBedY`, `PartCount`, `PlateUtilizationPct` | `INTEGER / REAL` | 2D packing dimensions & fill percentage |
| `TotalGrams`, `EstimatedMinutes`, `Priority`, `DueAt` | `REAL / INTEGER / TEXT` | Production load & urgency |
| `Status`, `PrinterId`, `AmsSlotIndex`, `MatchDeltaE`, `MatchReason` | `TEXT / INTEGER / REAL` | Kanban status (`queued`, `printing`, `bed_clear`, `completed`) & CIELAB match audit |
| `StartedAt`, `CompletedAt`, `CreatedAt` | `TEXT` | Execution timestamps |

### `PricingProfile_TB`
Reusable industrial pricing presets (electricity, power, depreciation, labor, failure %, fees, target margin, purge %).

---

## 2. Catalog, Inventory & Product BOM Tables (10 Core Tables)

| Table | Purpose | Key Foreign Keys |
| --- | --- | --- |
| `Category_TB` | Unified categories scoped by `Type` (`Filament`, `Model`, `Material`, `Product`) | — |
| `Filament_TB` | Spool stock ledger (`Gram`, `Available_Gram`, `Color_Code`, `Price`) | `Category_ID → Category_TB` |
| `Model_TB` | 3D STL/3MF model metadata, piece count, weight & file path | `Category_ID → Category_TB` |
| `Material_TB` | Non-filament parts (magnets, screws, packaging) & unit usage | `Category_ID → Category_TB` |
| `Product_TB` | Sellable products with optional `Parent_Product_ID` sub-product variants | `Category_ID`, `Parent_Product_ID` |
| `Product_Model_TB` | Product ↔ 3D Model BOM join (`Quantity`) | `Product_ID`, `Model_ID` |
| `Product_Material_TB` | Product ↔ Hardware Material BOM join (`Quantity`) | `Product_ID`, `Material_ID` |
| `Product_Filament_TB` | Product ↔ Filament color/spool mapping | `Product_ID`, `Filament_ID` |
| `Product_Image_TB` | Product gallery image references | `Product_ID` |
| `Media_TB` | Uploaded image/model file index | — |

---

## 3. Indexes & Integrity

- Strict foreign keys (`ON DELETE RESTRICT` / `ON DELETE CASCADE` / `ON DELETE SET NULL`) enforced per connection.
- Indexes on `PrintJob_TB(Status, Priority DESC)`, `Order_TB(Status, DueAt)`, and `Printer_TB(Status)` keep queue ranking and SSE telemetry queries sub-millisecond.
- Idempotent startup seeding (`seedFarmDefaults()`) inserts demo farm records only when `Printer_TB` is empty and `SEED_DEMO_FARM !== "false"`.
