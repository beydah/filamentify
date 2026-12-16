export type PrinterBrand = "bambulab" | "klipper" | "octoprint" | "prusalink" | "simulator"
export type PrinterProtocol = "bambu_mqtt" | "moonraker" | "octoprint" | "prusalink" | "virtual"
export type PrinterStatus = "idle" | "printing" | "paused" | "bed_clear" | "error" | "offline"
export type PrinterCommand = "pause" | "resume" | "stop" | "clear_bed" | "sync" | "test_connection"

export interface AmsTray {
  slot: number
  material: string
  colorHex: string
  colorName: string
  remainPercent: number
  active?: boolean
}

export interface PrinterItem {
  ID: number
  Name: string
  Brand: PrinterBrand
  Model: string
  Protocol: PrinterProtocol
  Host: string
  Port: number
  SerialNumber: string
  AccessCode: string
  ApiKey: string
  hasCredentials?: boolean
  NozzleMm: number
  BedX: number
  BedY: number
  BedZ: number
  PowerWatts: number
  HourlyDepreciation: number
  Status: PrinterStatus
  Progress: number
  CurrentJobId: number | null
  CurrentTaskName: string
  LayerNum: number
  TotalLayers: number
  RemainingMinutes: number
  NozzleTemp: number
  NozzleTarget: number
  BedTemp: number
  BedTarget: number
  ChamberTemp: number
  amsTrays: AmsTray[]
  CameraUrl: string
  LastError: string
  TotalPrintHours: number
  LastSeenAt: string
}

export interface FarmOrder {
  ID: number
  OrderCode: string
  CustomerName: string
  CustomerEmail: string
  Channel: string
  ProductName: string
  Material: string
  ColorHex: string
  ColorName: string
  Quantity: number
  PartWidthMm: number
  PartDepthMm: number
  PartHeightMm: number
  GramsPerUnit: number
  PurgeGramsPerUnit: number
  MinutesPerUnit: number
  NozzleMm: number
  Priority: number
  DueAt: string
  UnitPrice: number
  TotalPrice: number
  EstimatedCost: number
  EstimatedProfit: number
  Status: "new" | "queued" | "printing" | "post_processing" | "completed" | "cancelled"
  Notes: string
  CreatedAt: string
}

export interface PrintJob {
  ID: number
  JobCode: string
  orderIds: number[]
  BatchName: string
  Material: string
  ColorHex: string
  ColorName: string
  NozzleMm: number
  RequiredBedX: number
  RequiredBedY: number
  PartCount: number
  PlateUtilizationPct: number
  TotalGrams: number
  EstimatedMinutes: number
  Priority: number
  DueAt: string
  Status: "queued" | "printing" | "paused" | "bed_clear" | "completed" | "failed" | "cancelled"
  PrinterId: number | null
  AmsSlotIndex: number | null
  MatchDeltaE: number | null
  MatchReason: string
  StartedAt: string | null
  CompletedAt: string | null
  CreatedAt: string
}

export interface FarmOverview {
  timestamp: string
  kpis: {
    totalPrinters: number
    activePrinting: number
    idlePrinters: number
    bedClearNeeded: number
    faultPrinters: number
    utilizationPct: number
    queuedJobs: number
    openOrders: number
    totalRevenue: number
    totalProfit: number
    lowStockFilaments: number
  }
  printers: PrinterItem[]
  orders: FarmOrder[]
  jobs: PrintJob[]
}

export interface PricingProfile {
  ID: number
  Name: string
  ElectricityKwhRate: number
  PrinterWatts: number
  PrinterCost: number
  PrinterLifespanHours: number
  LaborHourlyRate: number
  PrepMinutes: number
  FailureRatePct: number
  MarketplaceFeePct: number
  TargetMarginPct: number
  PurgeWastePct: number
  IsDefault: number
}

export interface FarmPricingInput {
  modelGrams: number
  purgeGrams: number
  spoolPrice: number
  spoolWeightGrams: number
  printMinutes: number
  printerWatts: number
  electricityKwhRate: number
  printerCost: number
  printerLifespanHours: number
  laborMinutes: number
  laborHourlyRate: number
  failureRatePct: number
  marketplaceFeePct: number
  targetMarginPct: number
  quantity: number
}

export interface FarmPricingBreakdown {
  quantity: number
  batchDiscountPct: number
  perUnit: {
    materialNetCost: number
    purgeWasteCost: number
    electricityCost: number
    depreciationCost: number
    laborCost: number
    baseCost: number
    failureBufferCost: number
    riskAdjustedCost: number
    marketplaceFeeCost: number
    suggestedPrice: number
    netProfit: number
    effectiveMarginPct: number
  }
  batch: {
    totalGrams: number
    totalPrintMinutes: number
    totalCost: number
    totalMarketplaceFees: number
    totalRevenue: number
    totalProfit: number
  }
}
