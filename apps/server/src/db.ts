import Database from "better-sqlite3"
import { config } from "./config.js"
import { ensureStorage } from "./security.js"

ensureStorage()

const db = new Database(config.databasePath)

db.pragma("journal_mode = WAL")
db.pragma("foreign_keys = ON")

db.exec(`
  CREATE TABLE IF NOT EXISTS Category_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    Name TEXT NOT NULL UNIQUE COLLATE NOCASE
  );

  CREATE TABLE IF NOT EXISTS Filament_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    CategoryID INTEGER,
    Name TEXT NOT NULL,
    Color TEXT NOT NULL,
    Price REAL NOT NULL,
    Gram INTEGER NOT NULL,
    Available_Gram INTEGER NOT NULL,
    PurchaseDate TEXT NOT NULL,
    Status TEXT DEFAULT 'Active',
    Refresh_Day TEXT DEFAULT CURRENT_TIMESTAMP,
    Score INTEGER DEFAULT 0,
    Link TEXT,
    FOREIGN KEY (CategoryID) REFERENCES Category_TB(ID) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS ModelCategory_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    Name TEXT NOT NULL UNIQUE COLLATE NOCASE
  );

  CREATE TABLE IF NOT EXISTS Model_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    CategoryID INTEGER,
    Name TEXT NOT NULL,
    Link TEXT,
    Gram REAL NOT NULL,
    FilePath TEXT,
    PieceCount INTEGER DEFAULT 1,
    PurchaseDate TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (CategoryID) REFERENCES ModelCategory_TB(ID) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS MaterialCategory_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    Name TEXT NOT NULL UNIQUE COLLATE NOCASE
  );

  CREATE TABLE IF NOT EXISTS Material_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    CategoryID INTEGER,
    Name TEXT NOT NULL,
    Quantity INTEGER DEFAULT 1,
    TotalPrice REAL DEFAULT 0,
    Link TEXT,
    PurchaseDate TEXT DEFAULT CURRENT_TIMESTAMP,
    UsagePerUnit INTEGER DEFAULT 0,
    FOREIGN KEY (CategoryID) REFERENCES MaterialCategory_TB(ID) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS ProductCategory_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    Name TEXT NOT NULL UNIQUE COLLATE NOCASE
  );

  CREATE TABLE IF NOT EXISTS Product_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    Name TEXT NOT NULL,
    Description TEXT,
    Price REAL NOT NULL,
    Stock INTEGER DEFAULT 0,
    ImageFront TEXT,
    ImageBack TEXT,
    ProfitMultiplier REAL DEFAULT 1.0,
    PurchaseDate TEXT DEFAULT CURRENT_TIMESTAMP,
    ParentID INTEGER,
    CategoryID INTEGER,
    FOREIGN KEY (ParentID) REFERENCES Product_TB(ID) ON DELETE SET NULL,
    FOREIGN KEY (CategoryID) REFERENCES ProductCategory_TB(ID) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS ProductMaterials_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    ProductID INTEGER NOT NULL,
    MaterialID INTEGER NOT NULL,
    Quantity INTEGER DEFAULT 1,
    FOREIGN KEY (ProductID) REFERENCES Product_TB(ID) ON DELETE CASCADE,
    FOREIGN KEY (MaterialID) REFERENCES Material_TB(ID)
  );

  CREATE TABLE IF NOT EXISTS ProductModels_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    ProductID INTEGER NOT NULL,
    ModelID INTEGER NOT NULL,
    Quantity INTEGER DEFAULT 1,
    FOREIGN KEY (ProductID) REFERENCES Product_TB(ID) ON DELETE CASCADE,
    FOREIGN KEY (ModelID) REFERENCES Model_TB(ID)
  );

  CREATE TABLE IF NOT EXISTS ProductFilaments_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    ProductID INTEGER NOT NULL,
    FilamentID INTEGER NOT NULL,
    Quantity INTEGER DEFAULT 1,
    FOREIGN KEY (ProductID) REFERENCES Product_TB(ID) ON DELETE CASCADE,
    FOREIGN KEY (FilamentID) REFERENCES Filament_TB(ID)
  );

  -- ==================== PRINT FARM v2.0 TABLES ====================

  CREATE TABLE IF NOT EXISTS Printer_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    Name TEXT NOT NULL,
    Brand TEXT NOT NULL DEFAULT 'bambulab',
    Model TEXT NOT NULL DEFAULT 'X1-Carbon',
    Protocol TEXT NOT NULL DEFAULT 'virtual',
    Host TEXT DEFAULT '',
    Port INTEGER DEFAULT 8883,
    SerialNumber TEXT DEFAULT '',
    AccessCode TEXT DEFAULT '',
    ApiKey TEXT DEFAULT '',
    NozzleMm REAL NOT NULL DEFAULT 0.4,
    BedX INTEGER NOT NULL DEFAULT 256,
    BedY INTEGER NOT NULL DEFAULT 256,
    BedZ INTEGER NOT NULL DEFAULT 256,
    PowerWatts INTEGER NOT NULL DEFAULT 140,
    HourlyDepreciation REAL NOT NULL DEFAULT 0.85,
    Status TEXT NOT NULL DEFAULT 'idle',
    Progress REAL NOT NULL DEFAULT 0,
    CurrentJobId INTEGER,
    CurrentTaskName TEXT DEFAULT '',
    LayerNum INTEGER NOT NULL DEFAULT 0,
    TotalLayers INTEGER NOT NULL DEFAULT 0,
    RemainingMinutes INTEGER NOT NULL DEFAULT 0,
    NozzleTemp REAL NOT NULL DEFAULT 26,
    NozzleTarget REAL NOT NULL DEFAULT 0,
    BedTemp REAL NOT NULL DEFAULT 24,
    BedTarget REAL NOT NULL DEFAULT 0,
    ChamberTemp REAL NOT NULL DEFAULT 25,
    AmsTraysJson TEXT NOT NULL DEFAULT '[]',
    CameraUrl TEXT DEFAULT '',
    LastError TEXT DEFAULT '',
    TotalPrintHours REAL NOT NULL DEFAULT 0,
    LastSeenAt TEXT DEFAULT CURRENT_TIMESTAMP,
    CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS Order_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    OrderCode TEXT NOT NULL UNIQUE,
    CustomerName TEXT NOT NULL,
    CustomerEmail TEXT DEFAULT '',
    Channel TEXT NOT NULL DEFAULT 'Direct',
    ProductName TEXT NOT NULL,
    ModelId INTEGER,
    Material TEXT NOT NULL DEFAULT 'PLA',
    ColorHex TEXT NOT NULL DEFAULT '#18181b',
    ColorName TEXT NOT NULL DEFAULT 'Matte Black',
    Quantity INTEGER NOT NULL DEFAULT 1,
    PartWidthMm REAL NOT NULL DEFAULT 65,
    PartDepthMm REAL NOT NULL DEFAULT 65,
    PartHeightMm REAL NOT NULL DEFAULT 40,
    GramsPerUnit REAL NOT NULL DEFAULT 45,
    PurgeGramsPerUnit REAL NOT NULL DEFAULT 8,
    MinutesPerUnit INTEGER NOT NULL DEFAULT 75,
    NozzleMm REAL NOT NULL DEFAULT 0.4,
    Priority INTEGER NOT NULL DEFAULT 3,
    DueAt TEXT NOT NULL,
    UnitPrice REAL NOT NULL DEFAULT 24.9,
    TotalPrice REAL NOT NULL DEFAULT 24.9,
    EstimatedCost REAL NOT NULL DEFAULT 9.2,
    EstimatedProfit REAL NOT NULL DEFAULT 15.7,
    Status TEXT NOT NULL DEFAULT 'new',
    Notes TEXT DEFAULT '',
    CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (ModelId) REFERENCES Model_TB(ID) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS PrintJob_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    JobCode TEXT NOT NULL UNIQUE,
    OrderIdsJson TEXT NOT NULL DEFAULT '[]',
    BatchName TEXT NOT NULL,
    Material TEXT NOT NULL DEFAULT 'PLA',
    ColorHex TEXT NOT NULL DEFAULT '#18181b',
    ColorName TEXT NOT NULL DEFAULT 'Matte Black',
    NozzleMm REAL NOT NULL DEFAULT 0.4,
    RequiredBedX REAL NOT NULL DEFAULT 80,
    RequiredBedY REAL NOT NULL DEFAULT 80,
    PartCount INTEGER NOT NULL DEFAULT 1,
    PlateUtilizationPct REAL NOT NULL DEFAULT 25,
    TotalGrams REAL NOT NULL DEFAULT 50,
    EstimatedMinutes INTEGER NOT NULL DEFAULT 90,
    Priority INTEGER NOT NULL DEFAULT 3,
    DueAt TEXT NOT NULL,
    Status TEXT NOT NULL DEFAULT 'queued',
    PrinterId INTEGER,
    AmsSlotIndex INTEGER,
    MatchDeltaE REAL,
    MatchReason TEXT DEFAULT '',
    StartedAt TEXT,
    CompletedAt TEXT,
    CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (PrinterId) REFERENCES Printer_TB(ID) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS PricingProfile_TB (
    ID INTEGER PRIMARY KEY AUTOINCREMENT,
    Name TEXT NOT NULL UNIQUE,
    ElectricityKwhRate REAL NOT NULL DEFAULT 0.18,
    PrinterWatts INTEGER NOT NULL DEFAULT 140,
    PrinterCost REAL NOT NULL DEFAULT 1199,
    PrinterLifespanHours INTEGER NOT NULL DEFAULT 3000,
    LaborHourlyRate REAL NOT NULL DEFAULT 22,
    PrepMinutes INTEGER NOT NULL DEFAULT 8,
    FailureRatePct REAL NOT NULL DEFAULT 8,
    MarketplaceFeePct REAL NOT NULL DEFAULT 12,
    TargetMarginPct REAL NOT NULL DEFAULT 45,
    PurgeWastePct REAL NOT NULL DEFAULT 15,
    IsDefault INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_filament_category ON Filament_TB(CategoryID);
  CREATE INDEX IF NOT EXISTS idx_model_category ON Model_TB(CategoryID);
  CREATE INDEX IF NOT EXISTS idx_material_category ON Material_TB(CategoryID);
  CREATE INDEX IF NOT EXISTS idx_product_category ON Product_TB(CategoryID);
  CREATE INDEX IF NOT EXISTS idx_product_parent ON Product_TB(ParentID);
  CREATE INDEX IF NOT EXISTS idx_printer_status ON Printer_TB(Status);
  CREATE INDEX IF NOT EXISTS idx_order_status ON Order_TB(Status);
  CREATE INDEX IF NOT EXISTS idx_job_status ON PrintJob_TB(Status);
  CREATE INDEX IF NOT EXISTS idx_job_printer ON PrintJob_TB(PrinterId);
`)

interface TableColumn {
  name: string
}

function hasColumn(tableName: string, columnName: string) {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all() as TableColumn[]
  return columns.some((column) => column.name === columnName)
}

function migrate() {
  if (!hasColumn("Filament_TB", "Link")) {
    db.exec("ALTER TABLE Filament_TB ADD COLUMN Link TEXT")
  }
  if (!hasColumn("Material_TB", "UsagePerUnit")) {
    db.exec("ALTER TABLE Material_TB ADD COLUMN UsagePerUnit INTEGER DEFAULT 0")
  }
  if (!hasColumn("Product_TB", "ImageFront")) {
    db.exec("ALTER TABLE Product_TB ADD COLUMN ImageFront TEXT")
  }
  if (!hasColumn("Product_TB", "ImageBack")) {
    db.exec("ALTER TABLE Product_TB ADD COLUMN ImageBack TEXT")
  }
  if (!hasColumn("Product_TB", "ProfitMultiplier")) {
    db.exec("ALTER TABLE Product_TB ADD COLUMN ProfitMultiplier REAL DEFAULT 1.0")
  }
  if (!hasColumn("Product_TB", "ParentID")) {
    db.exec("ALTER TABLE Product_TB ADD COLUMN ParentID INTEGER")
  }
  if (!hasColumn("Product_TB", "CategoryID")) {
    db.exec("ALTER TABLE Product_TB ADD COLUMN CategoryID INTEGER")
  }
}

function seedFarmDefaults() {
  if (process.env.SEED_DEMO_FARM === "false") {
    return
  }

  const profileCount = (db.prepare("SELECT COUNT(*) as c FROM PricingProfile_TB").get() as { c: number }).c
  if (profileCount === 0) {
    db.prepare(`
      INSERT INTO PricingProfile_TB
        (Name, ElectricityKwhRate, PrinterWatts, PrinterCost, PrinterLifespanHours, LaborHourlyRate, PrepMinutes, FailureRatePct, MarketplaceFeePct, TargetMarginPct, PurgeWastePct, IsDefault)
      VALUES
        ('Bambu CoreXY Standard', 0.18, 140, 1199, 3000, 22, 8, 8, 12, 45, 15, 1),
        ('Engineering ABS-CF / Nylon', 0.18, 220, 1499, 2500, 28, 14, 12, 10, 55, 18, 0),
        ('High-Volume Wholesale PLA', 0.16, 110, 699, 3500, 18, 5, 5, 4, 32, 10, 0)
    `).run()
  }

  const printerCount = (db.prepare("SELECT COUNT(*) as c FROM Printer_TB").get() as { c: number }).c
  if (printerCount === 0) {
    const insertPrinter = db.prepare(`
      INSERT INTO Printer_TB
        (Name, Brand, Model, Protocol, Host, Port, SerialNumber, NozzleMm, BedX, BedY, BedZ, PowerWatts, HourlyDepreciation,
         Status, Progress, CurrentTaskName, LayerNum, TotalLayers, RemainingMinutes, NozzleTemp, NozzleTarget, BedTemp, BedTarget,
         ChamberTemp, AmsTraysJson, TotalPrintHours)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    insertPrinter.run(
      "Bambu X1-Carbon #01",
      "bambulab",
      "X1-Carbon + AMS",
      "virtual",
      "192.168.1.101",
      8883,
      "00M09A380100101",
      0.4,
      256,
      256,
      256,
      155,
      0.95,
      "printing",
      68,
      "Batch #401 · Planetary Gear x4",
      142,
      210,
      46,
      220.4,
      220,
      60.1,
      60,
      36.2,
      JSON.stringify([
        { slot: 0, material: "PLA", colorHex: "#18181b", colorName: "Matte Obsidian", remainPercent: 78, active: false },
        { slot: 1, material: "PETG", colorHex: "#06b6d4", colorName: "Electric Cyan", remainPercent: 64, active: true },
        { slot: 2, material: "PLA", colorHex: "#f4f4f5", colorName: "Arctic White", remainPercent: 92, active: false },
        { slot: 3, material: "ABS", colorHex: "#3f3f46", colorName: "Graphite CF", remainPercent: 45, active: false },
      ]),
      842.5,
    )

    insertPrinter.run(
      "Bambu P1S Combo #02",
      "bambulab",
      "P1S + AMS",
      "virtual",
      "192.168.1.102",
      8883,
      "01P00A390200202",
      0.4,
      256,
      256,
      256,
      135,
      0.75,
      "idle",
      0,
      "",
      0,
      0,
      0,
      27.5,
      0,
      25.0,
      0,
      26.4,
      JSON.stringify([
        { slot: 0, material: "PLA", colorHex: "#18181b", colorName: "Matte Black", remainPercent: 88, active: false },
        { slot: 1, material: "PLA", colorHex: "#f59e0b", colorName: "Signal Amber", remainPercent: 71, active: false },
        { slot: 2, material: "PETG", colorHex: "#06b6d4", colorName: "Cyan Pulse", remainPercent: 54, active: false },
        { slot: 3, material: "TPU", colorHex: "#10b981", colorName: "Emerald 95A", remainPercent: 95, active: false },
      ]),
      518.2,
    )

    insertPrinter.run(
      "Bambu A1 Mini #03",
      "bambulab",
      "A1 Mini + AMS Lite",
      "virtual",
      "192.168.1.103",
      8883,
      "0309BA410300303",
      0.4,
      180,
      180,
      180,
      95,
      0.45,
      "bed_clear",
      100,
      "Cable Dock v3 x6 (Done)",
      128,
      128,
      0,
      39.2,
      0,
      34.8,
      0,
      25.0,
      JSON.stringify([
        { slot: 0, material: "PLA", colorHex: "#f4f4f5", colorName: "Matte Ivory", remainPercent: 62, active: false },
        { slot: 1, material: "PLA", colorHex: "#18181b", colorName: "Jet Black", remainPercent: 84, active: false },
        { slot: 2, material: "PLA", colorHex: "#ef4444", colorName: "Crimson Red", remainPercent: 40, active: false },
        { slot: 3, material: "PLA", colorHex: "#3b82f6", colorName: "Cobalt Blue", remainPercent: 75, active: false },
      ]),
      310.8,
    )

    insertPrinter.run(
      "Voron 2.4 R2 #04",
      "klipper",
      "Voron 2.4 350mm",
      "virtual",
      "192.168.1.104",
      7125,
      "VORON-24-350-04",
      0.6,
      350,
      350,
      350,
      260,
      1.15,
      "idle",
      0,
      "",
      0,
      0,
      0,
      28.1,
      0,
      26.2,
      0,
      29.0,
      JSON.stringify([
        { slot: 0, material: "ABS", colorHex: "#27272a", colorName: "ABS-CF Carbon", remainPercent: 82, active: false },
      ]),
      1290.0,
    )
  }

  const orderCount = (db.prepare("SELECT COUNT(*) as c FROM Order_TB").get() as { c: number }).c
  if (orderCount === 0) {
    const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()
    const insertOrder = db.prepare(`
      INSERT INTO Order_TB
        (OrderCode, CustomerName, CustomerEmail, Channel, ProductName, Material, ColorHex, ColorName, Quantity,
         PartWidthMm, PartDepthMm, PartHeightMm, GramsPerUnit, PurgeGramsPerUnit, MinutesPerUnit, NozzleMm,
         Priority, DueAt, UnitPrice, TotalPrice, EstimatedCost, EstimatedProfit, Status, Notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    insertOrder.run(
      "ORD-2601", "Atlas Robotics", "ops@atlas.dev", "Shopify", "NEMA-17 Planetary Gearbox",
      "PETG", "#06b6d4", "Electric Cyan", 4, 92, 92, 38, 86, 12, 95, 0.4, 5, inHours(18),
      34.5, 138.0, 52.4, 85.6, "printing", "Priority B2B actuator shipment",
    )
    insertOrder.run(
      "ORD-2602", "Merve Kaya", "merve@studio.co", "Etsy", "Modular Desk Cable Dock",
      "PLA", "#18181b", "Matte Black", 6, 58, 52, 28, 34, 4, 42, 0.4, 4, inHours(24),
      18.9, 113.4, 34.8, 78.6, "new", "Same material — ideal for 2D plate batching",
    )
    insertOrder.run(
      "ORD-2603", "Nordic Audio Lab", "supply@nordic.io", "Direct", "Headphone Arch Clamp",
      "PLA", "#1f2937", "Obsidian Black", 4, 62, 48, 30, 38, 4, 48, 0.4, 3, inHours(36),
      21.0, 84.0, 29.1, 54.9, "new", "Close dark PLA hex — auto-batchable with ORD-2602",
    )
    insertOrder.run(
      "ORD-2604", "AeroDrone TR", "eng@aerodrone.tr", "WooCommerce", "Carbon LiDAR Gimbal Shroud",
      "ABS", "#27272a", "ABS-CF Carbon", 2, 115, 96, 68, 124, 18, 155, 0.6, 5, inHours(12),
      64.0, 128.0, 49.5, 78.5, "new", "Requires 0.6mm hardened nozzle & enclosed Voron",
    )
  }

  const jobCount = (db.prepare("SELECT COUNT(*) as c FROM PrintJob_TB").get() as { c: number }).c
  if (jobCount === 0) {
    const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()
    const printer1 = db.prepare("SELECT ID FROM Printer_TB WHERE Name LIKE '%X1-Carbon%' LIMIT 1").get() as { ID: number } | undefined
    const printer3 = db.prepare("SELECT ID FROM Printer_TB WHERE Name LIKE '%A1 Mini%' LIMIT 1").get() as { ID: number } | undefined

    const insertJob = db.prepare(`
      INSERT INTO PrintJob_TB
        (JobCode, OrderIdsJson, BatchName, Material, ColorHex, ColorName, NozzleMm, RequiredBedX, RequiredBedY,
         PartCount, PlateUtilizationPct, TotalGrams, EstimatedMinutes, Priority, DueAt, Status, PrinterId, AmsSlotIndex, MatchDeltaE, MatchReason, StartedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    const j1 = Number(
      insertJob.run(
        "JOB-401", "[1]", "Batch #401 · Planetary Gear x4", "PETG", "#06b6d4", "Electric Cyan", 0.4,
        202, 202, 4, 62.3, 392, 340, 5, inHours(18), "printing", printer1?.ID ?? null, 1, 0.0,
        "Exact AMS Slot A2 match (ΔE 0.0)", new Date(Date.now() - 90 * 60_000).toISOString(),
      ).lastInsertRowid,
    )
    if (printer1) {
      db.prepare("UPDATE Printer_TB SET CurrentJobId = ? WHERE ID = ?").run(j1, printer1.ID)
    }

    insertJob.run(
      "JOB-402", "[]", "Cable Dock v3 x6 (Done)", "PLA", "#18181b", "Jet Black", 0.4,
      168, 152, 6, 78.4, 210, 185, 3, inHours(6), "bed_clear", printer3?.ID ?? null, 1, 0.0,
      "Completed — awaiting operator plate removal", new Date(Date.now() - 210 * 60_000).toISOString(),
    )
  }
}

migrate()
seedFarmDefaults()

export function closeDatabase() {
  if (db.open) {
    db.close()
  }
}

export default db
