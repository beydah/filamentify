import { Router } from "express"
import db from "../db.js"
import {
  assert,
  asyncHandler,
  notFound,
  parseId,
  parseNumberField,
  parseOptionalString,
  parseStringField,
  sendCreated,
} from "../http.js"
import type { AmsTray, PrinterMatchCandidate } from "../services/color-matcher.js"
import { batchOrdersIntoPlates, planAutoDispatch, type BatchableOrder, type QueuedJobCandidate } from "../services/plate-batcher.js"
import { calculateFarmPricing } from "../services/pricing-engine.js"
import { farmHub, type PrinterCommand, type PrinterRecord } from "../services/printer-adapters.js"

const farmRouter = Router()

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function serializePrinter(row: PrinterRecord) {
  return {
    ...row,
    // Never expose raw LAN Access Code or API Key back to browser clients
    AccessCode: row.AccessCode ? "••••••••" : "",
    ApiKey: row.ApiKey ? "••••••••" : "",
    hasCredentials: Boolean(row.AccessCode || row.ApiKey),
    amsTrays: safeParseJson<AmsTray[]>(row.AmsTraysJson, []),
  }
}

function toMatchCandidate(row: PrinterRecord): PrinterMatchCandidate {
  return {
    id: row.ID,
    name: row.Name,
    status: row.Status,
    nozzleMm: row.NozzleMm,
    bedX: row.BedX,
    bedY: row.BedY,
    amsTrays: safeParseJson<AmsTray[]>(row.AmsTraysJson, []),
  }
}

function buildFarmOverview() {
  const printers = (db.prepare("SELECT * FROM Printer_TB ORDER BY ID ASC").all() as PrinterRecord[]).map(serializePrinter)
  const orders = db.prepare("SELECT * FROM Order_TB ORDER BY Priority DESC, DueAt ASC").all() as Array<Record<string, unknown>>
  const jobs = db.prepare("SELECT * FROM PrintJob_TB ORDER BY Priority DESC, DueAt ASC").all() as Array<Record<string, unknown>>
  const filaments = db.prepare("SELECT * FROM Filament_TB").all() as Array<{ Available_Gram: number; Gram: number; Name: string }>

  const activePrinting = printers.filter((p) => p.Status === "printing").length
  const idleCount = printers.filter((p) => p.Status === "idle").length
  const bedClearCount = printers.filter((p) => p.Status === "bed_clear").length
  const errorCount = printers.filter((p) => p.Status === "error").length
  const utilizationPct = printers.length > 0 ? Math.round((activePrinting / printers.length) * 100) : 0

  const queuedJobs = jobs.filter((j) => j.Status === "queued").length
  const totalRevenue = orders
    .filter((o) => o.Status !== "cancelled")
    .reduce((sum, o) => sum + Number(o.TotalPrice ?? 0), 0)
  const totalProfit = orders
    .filter((o) => o.Status !== "cancelled")
    .reduce((sum, o) => sum + Number(o.EstimatedProfit ?? 0), 0)
  const lowStockFilaments = filaments.filter((f) => f.Available_Gram <= Math.max(150, f.Gram * 0.2)).length

  return {
    timestamp: new Date().toISOString(),
    kpis: {
      totalPrinters: printers.length,
      activePrinting,
      idlePrinters: idleCount,
      bedClearNeeded: bedClearCount,
      faultPrinters: errorCount,
      utilizationPct,
      queuedJobs,
      openOrders: orders.filter((o) => !["completed", "cancelled"].includes(String(o.Status))).length,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalProfit: Math.round(totalProfit * 100) / 100,
      lowStockFilaments,
    },
    printers,
    orders,
    jobs: jobs.map((j) => ({
      ...j,
      orderIds: safeParseJson<number[]>(String(j.OrderIdsJson ?? "[]"), []),
    })),
  }
}

// ==================== FARM OVERVIEW & LIVE SSE STREAM ====================

farmRouter.get(
  "/api/farm/overview",
  asyncHandler((_req, res) => {
    res.json(buildFarmOverview())
  }),
)

farmRouter.get("/api/farm/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream")
  res.setHeader("Cache-Control", "no-cache, no-transform")
  res.setHeader("Connection", "keep-alive")
  res.flushHeaders()

  const sendSnapshot = () => {
    if (!res.writableEnded) {
      res.write(`event: farm\ndata: ${JSON.stringify(buildFarmOverview())}\n\n`)
    }
  }

  sendSnapshot()
  const onTelemetry = () => sendSnapshot()
  farmHub.on("telemetry", onTelemetry)
  const keepalive = setInterval(() => {
    if (!res.writableEnded) res.write(": keepalive\n\n")
  }, 15_000)

  req.on("close", () => {
    farmHub.off("telemetry", onTelemetry)
    clearInterval(keepalive)
  })
})

// ==================== PRINTERS & MULTI-BRAND ADAPTERS ====================

farmRouter.get(
  "/api/printers",
  asyncHandler((_req, res) => {
    const rows = db.prepare("SELECT * FROM Printer_TB ORDER BY ID ASC").all() as PrinterRecord[]
    res.json(rows.map(serializePrinter))
  }),
)

farmRouter.post(
  "/api/printers",
  asyncHandler((req, res) => {
    const name = parseStringField(req.body.name, "name", { maxLength: 100 })
    const brand = parseStringField(req.body.brand ?? "bambulab", "brand", { maxLength: 40 })
    const model = parseStringField(req.body.model ?? "P1S + AMS", "model", { maxLength: 80 })
    const protocol = parseStringField(req.body.protocol ?? "virtual", "protocol", { maxLength: 32 })
    assert(
      ["bambu_mqtt", "moonraker", "octoprint", "prusalink", "virtual"].includes(protocol),
      400,
      "Unsupported printer protocol",
      "validation_error",
    )

    const host = parseOptionalString(req.body.host, "host", 120) ?? ""
    const port = parseNumberField(req.body.port ?? (protocol === "bambu_mqtt" ? 8883 : protocol === "moonraker" ? 7125 : 80), "port", {
      min: 1,
      max: 65535,
      integer: true,
    })
    const serialNumber = parseOptionalString(req.body.serialNumber, "serialNumber", 80) ?? ""
    const accessCode = parseOptionalString(req.body.accessCode, "accessCode", 64) ?? ""
    const apiKey = parseOptionalString(req.body.apiKey, "apiKey", 128) ?? ""
    const nozzleMm = parseNumberField(req.body.nozzleMm ?? 0.4, "nozzleMm", { min: 0.2, max: 1.2 })
    const bedX = parseNumberField(req.body.bedX ?? 256, "bedX", { min: 100, max: 1000, integer: true })
    const bedY = parseNumberField(req.body.bedY ?? 256, "bedY", { min: 100, max: 1000, integer: true })
    const bedZ = parseNumberField(req.body.bedZ ?? 256, "bedZ", { min: 100, max: 1000, integer: true })
    const powerWatts = parseNumberField(req.body.powerWatts ?? 140, "powerWatts", { min: 30, max: 2000, integer: true })
    const hourlyDepreciation = parseNumberField(req.body.hourlyDepreciation ?? 0.85, "hourlyDepreciation", { min: 0, max: 50 })
    const cameraUrl = parseOptionalString(req.body.cameraUrl, "cameraUrl", 300) ?? ""

    const defaultTrays: AmsTray[] = Array.isArray(req.body.amsTrays)
      ? req.body.amsTrays
      : [
          { slot: 0, material: "PLA", colorHex: "#18181b", colorName: "Matte Black", remainPercent: 100, active: false },
          { slot: 1, material: "PETG", colorHex: "#06b6d4", colorName: "Electric Cyan", remainPercent: 100, active: false },
          { slot: 2, material: "PLA", colorHex: "#f4f4f5", colorName: "Arctic White", remainPercent: 100, active: false },
          { slot: 3, material: "ABS", colorHex: "#3f3f46", colorName: "Graphite CF", remainPercent: 100, active: false },
        ]

    const result = db
      .prepare(`
        INSERT INTO Printer_TB
          (Name, Brand, Model, Protocol, Host, Port, SerialNumber, AccessCode, ApiKey,
           NozzleMm, BedX, BedY, BedZ, PowerWatts, HourlyDepreciation, AmsTraysJson, CameraUrl, Status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'idle')
      `)
      .run(
        name, brand, model, protocol, host, port, serialNumber, accessCode, apiKey,
        nozzleMm, bedX, bedY, bedZ, powerWatts, hourlyDepreciation, JSON.stringify(defaultTrays), cameraUrl,
      )

    const created = db.prepare("SELECT * FROM Printer_TB WHERE ID = ?").get(result.lastInsertRowid) as PrinterRecord
    let connectionNote = "Printer registered."
    if (protocol === "bambu_mqtt" && host && serialNumber && accessCode) {
      connectionNote = farmHub.connectBambuMqtt(created).message
    }

    sendCreated(res, { ...serializePrinter(created), connectionNote })
  }),
)

farmRouter.patch(
  "/api/printers/:id/ams",
  asyncHandler((req, res) => {
    const id = parseId(req.params.id, "printerId")
    const existing = db.prepare("SELECT * FROM Printer_TB WHERE ID = ?").get(id) as PrinterRecord | undefined
    if (!existing) notFound("Printer not found")

    assert(Array.isArray(req.body.amsTrays) && req.body.amsTrays.length > 0 && req.body.amsTrays.length <= 16, 400, "amsTrays must be an array of 1-16 slots", "validation_error")

    const sanitized: AmsTray[] = req.body.amsTrays.map((t: Record<string, unknown>, idx: number) => ({
      slot: typeof t.slot === "number" ? t.slot : idx,
      material: parseStringField(t.material ?? "PLA", "material", { maxLength: 24 }).toUpperCase(),
      colorHex: parseStringField(t.colorHex ?? "#18181b", "colorHex", { maxLength: 16 }),
      colorName: parseStringField(t.colorName ?? `Slot A${idx + 1}`, "colorName", { maxLength: 48 }),
      remainPercent: parseNumberField(t.remainPercent ?? 100, "remainPercent", { min: 0, max: 100 }),
      active: Boolean(t.active),
    }))

    db.prepare("UPDATE Printer_TB SET AmsTraysJson = ?, LastSeenAt = CURRENT_TIMESTAMP WHERE ID = ?").run(
      JSON.stringify(sanitized),
      id,
    )
    const updated = db.prepare("SELECT * FROM Printer_TB WHERE ID = ?").get(id) as PrinterRecord
    farmHub.emit("telemetry", { printerId: id })
    res.json(serializePrinter(updated))
  }),
)

farmRouter.post(
  "/api/printers/:id/command",
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id, "printerId")
    const printer = db.prepare("SELECT * FROM Printer_TB WHERE ID = ?").get(id) as PrinterRecord | undefined
    if (!printer) notFound("Printer not found")

    const command = parseStringField(req.body.command, "command", { maxLength: 32 }) as PrinterCommand
    assert(
      ["pause", "resume", "stop", "clear_bed", "sync", "test_connection"].includes(command),
      400,
      "Unsupported printer command",
      "validation_error",
    )

    const result = await farmHub.sendCommand(printer, command)
    const updated = db.prepare("SELECT * FROM Printer_TB WHERE ID = ?").get(id) as PrinterRecord
    res.json({ ...result, printer: serializePrinter(updated) })
  }),
)

farmRouter.delete(
  "/api/printers/:id",
  asyncHandler((req, res) => {
    const id = parseId(req.params.id, "printerId")
    farmHub.disconnectPrinter(id)
    const info = db.prepare("DELETE FROM Printer_TB WHERE ID = ?").run(id)
    if (info.changes === 0) notFound("Printer not found")
    res.status(204).end()
  }),
)

// ==================== ORDERS & SMART PRINT QUEUE ====================

farmRouter.get(
  "/api/orders",
  asyncHandler((_req, res) => {
    const rows = db.prepare("SELECT * FROM Order_TB ORDER BY Priority DESC, DueAt ASC").all()
    res.json(rows)
  }),
)

farmRouter.post(
  "/api/orders",
  asyncHandler((req, res) => {
    const customerName = parseStringField(req.body.customerName, "customerName", { maxLength: 120 })
    const customerEmail = parseOptionalString(req.body.customerEmail, "customerEmail", 160) ?? ""
    const channel = parseStringField(req.body.channel ?? "Direct", "channel", { maxLength: 40 })
    const productName = parseStringField(req.body.productName, "productName", { maxLength: 160 })
    const material = parseStringField(req.body.material ?? "PLA", "material", { maxLength: 24 }).toUpperCase()
    const colorHex = parseStringField(req.body.colorHex ?? "#18181b", "colorHex", { maxLength: 16 })
    const colorName = parseStringField(req.body.colorName ?? "Matte Black", "colorName", { maxLength: 48 })
    const quantity = parseNumberField(req.body.quantity ?? 1, "quantity", { min: 1, max: 500, integer: true })
    const partWidthMm = parseNumberField(req.body.partWidthMm ?? 65, "partWidthMm", { min: 5, max: 500 })
    const partDepthMm = parseNumberField(req.body.partDepthMm ?? 65, "partDepthMm", { min: 5, max: 500 })
    const partHeightMm = parseNumberField(req.body.partHeightMm ?? 40, "partHeightMm", { min: 2, max: 500 })
    const gramsPerUnit = parseNumberField(req.body.gramsPerUnit ?? 45, "gramsPerUnit", { min: 1, max: 10000 })
    const purgeGramsPerUnit = parseNumberField(req.body.purgeGramsPerUnit ?? 6, "purgeGramsPerUnit", { min: 0, max: 5000 })
    const minutesPerUnit = parseNumberField(req.body.minutesPerUnit ?? 75, "minutesPerUnit", { min: 5, max: 10000, integer: true })
    const nozzleMm = parseNumberField(req.body.nozzleMm ?? 0.4, "nozzleMm", { min: 0.2, max: 1.2 })
    const priority = parseNumberField(req.body.priority ?? 3, "priority", { min: 1, max: 5, integer: true })
    const dueHours = parseNumberField(req.body.dueHours ?? 48, "dueHours", { min: 1, max: 720 })
    const dueAt = typeof req.body.dueAt === "string" && !Number.isNaN(Date.parse(req.body.dueAt))
      ? new Date(req.body.dueAt).toISOString()
      : new Date(Date.now() + dueHours * 3600_000).toISOString()
    const notes = parseOptionalString(req.body.notes, "notes", 1000) ?? ""

    const pricing = calculateFarmPricing({
      modelGrams: gramsPerUnit,
      purgeGrams: purgeGramsPerUnit,
      spoolPrice: parseNumberField(req.body.spoolPrice ?? 22, "spoolPrice", { min: 1, max: 500 }),
      printMinutes: minutesPerUnit,
      quantity,
    })

    const unitPrice = req.body.unitPrice !== undefined
      ? parseNumberField(req.body.unitPrice, "unitPrice", { min: 0.5, max: 100000 })
      : pricing.perUnit.suggestedPrice
    const totalPrice = Math.round(unitPrice * quantity * 100) / 100
    const estimatedCost = pricing.batch.totalCost
    const estimatedProfit = Math.round((totalPrice - pricing.batch.totalMarketplaceFees - estimatedCost) * 100) / 100
    const orderCode = `ORD-${Date.now().toString().slice(-5)}`

    const info = db
      .prepare(`
        INSERT INTO Order_TB
          (OrderCode, CustomerName, CustomerEmail, Channel, ProductName, Material, ColorHex, ColorName, Quantity,
           PartWidthMm, PartDepthMm, PartHeightMm, GramsPerUnit, PurgeGramsPerUnit, MinutesPerUnit, NozzleMm,
           Priority, DueAt, UnitPrice, TotalPrice, EstimatedCost, EstimatedProfit, Status, Notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)
      `)
      .run(
        orderCode, customerName, customerEmail, channel, productName, material, colorHex, colorName, quantity,
        partWidthMm, partDepthMm, partHeightMm, gramsPerUnit, purgeGramsPerUnit, minutesPerUnit, nozzleMm,
        priority, dueAt, unitPrice, totalPrice, estimatedCost, estimatedProfit, notes,
      )

    const created = db.prepare("SELECT * FROM Order_TB WHERE ID = ?").get(info.lastInsertRowid)
    sendCreated(res, created)
  }),
)

farmRouter.post(
  "/api/orders/:id/enqueue",
  asyncHandler((req, res) => {
    const id = parseId(req.params.id, "orderId")
    const order = db.prepare("SELECT * FROM Order_TB WHERE ID = ?").get(id) as Record<string, unknown> | undefined
    if (!order) notFound("Order not found")

    const planned = batchOrdersIntoPlates([
      {
        id: Number(order.ID),
        orderCode: String(order.OrderCode),
        productName: String(order.ProductName),
        material: String(order.Material),
        colorHex: String(order.ColorHex),
        colorName: String(order.ColorName),
        nozzleMm: Number(order.NozzleMm),
        quantity: Number(order.Quantity),
        partWidthMm: Number(order.PartWidthMm),
        partDepthMm: Number(order.PartDepthMm),
        gramsPerUnit: Number(order.GramsPerUnit),
        purgeGramsPerUnit: Number(order.PurgeGramsPerUnit),
        minutesPerUnit: Number(order.MinutesPerUnit),
        priority: Number(order.Priority),
        dueAt: String(order.DueAt),
      },
    ])

    const createdJobs = []
    const insertJob = db.prepare(`
      INSERT INTO PrintJob_TB
        (JobCode, OrderIdsJson, BatchName, Material, ColorHex, ColorName, NozzleMm, RequiredBedX, RequiredBedY,
         PartCount, PlateUtilizationPct, TotalGrams, EstimatedMinutes, Priority, DueAt, Status, MatchReason)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'Waiting for fleet dispatch')
    `)

    for (let i = 0; i < planned.length; i++) {
      const p = planned[i]
      const jobCode = `JOB-${Date.now().toString().slice(-4)}${i + 1}`
      const r = insertJob.run(
        jobCode, JSON.stringify(p.orderIds), p.batchName, p.material, p.colorHex, p.colorName, p.nozzleMm,
        p.requiredBedX, p.requiredBedY, p.partCount, p.plateUtilizationPct, p.totalGrams, p.estimatedMinutes,
        p.priority, p.dueAt,
      )
      createdJobs.push(db.prepare("SELECT * FROM PrintJob_TB WHERE ID = ?").get(r.lastInsertRowid))
    }

    db.prepare("UPDATE Order_TB SET Status = 'queued' WHERE ID = ?").run(id)
    farmHub.emit("telemetry", { orderId: id })
    sendCreated(res, { orderId: id, platesCreated: createdJobs.length, jobs: createdJobs })
  }),
)

farmRouter.delete(
  "/api/orders/:id",
  asyncHandler((req, res) => {
    const id = parseId(req.params.id, "orderId")
    const info = db.prepare("DELETE FROM Order_TB WHERE ID = ?").run(id)
    if (info.changes === 0) notFound("Order not found")
    res.status(204).end()
  }),
)

farmRouter.get(
  "/api/queue",
  asyncHandler((_req, res) => {
    const jobs = db.prepare("SELECT * FROM PrintJob_TB ORDER BY Priority DESC, DueAt ASC").all() as Array<Record<string, unknown>>
    res.json(jobs.map((j) => ({ ...j, orderIds: safeParseJson<number[]>(String(j.OrderIdsJson ?? "[]"), []) })))
  }),
)

/**
 * 2D Plate Batch Optimizer: pulls all 'new' orders, packs compatible materials/colors/nozzles
 * onto minimal multi-part plates to cut plate changes & purge waste!
 */
farmRouter.post(
  "/api/queue/optimize",
  asyncHandler((req, res) => {
    const maxBedX = parseNumberField(req.body.maxBedX ?? 250, "maxBedX", { min: 150, max: 500, integer: true })
    const maxBedY = parseNumberField(req.body.maxBedY ?? 250, "maxBedY", { min: 150, max: 500, integer: true })

    const openOrders = db.prepare("SELECT * FROM Order_TB WHERE Status = 'new' ORDER BY Priority DESC, DueAt ASC").all() as Array<Record<string, unknown>>
    if (openOrders.length === 0) {
      res.json({ optimizedOrders: 0, platesCreated: 0, jobs: [], message: "No new orders waiting to batch." })
      return
    }

    const batchable: BatchableOrder[] = openOrders.map((o) => ({
      id: Number(o.ID),
      orderCode: String(o.OrderCode),
      productName: String(o.ProductName),
      material: String(o.Material),
      colorHex: String(o.ColorHex),
      colorName: String(o.ColorName),
      nozzleMm: Number(o.NozzleMm),
      quantity: Number(o.Quantity),
      partWidthMm: Number(o.PartWidthMm),
      partDepthMm: Number(o.PartDepthMm),
      gramsPerUnit: Number(o.GramsPerUnit),
      purgeGramsPerUnit: Number(o.PurgeGramsPerUnit),
      minutesPerUnit: Number(o.MinutesPerUnit),
      priority: Number(o.Priority),
      dueAt: String(o.DueAt),
    }))

    const plates = batchOrdersIntoPlates(batchable, maxBedX, maxBedY)
    const createdJobs: unknown[] = []

    const tx = db.transaction(() => {
      const insertJob = db.prepare(`
        INSERT INTO PrintJob_TB
          (JobCode, OrderIdsJson, BatchName, Material, ColorHex, ColorName, NozzleMm, RequiredBedX, RequiredBedY,
           PartCount, PlateUtilizationPct, TotalGrams, EstimatedMinutes, Priority, DueAt, Status, MatchReason)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'Optimized 2D plate — ready for auto-dispatch')
      `)

      plates.forEach((p, idx) => {
        const jobCode = `OPT-${Date.now().toString().slice(-4)}${idx + 1}`
        const info = insertJob.run(
          jobCode, JSON.stringify(p.orderIds), p.batchName, p.material, p.colorHex, p.colorName, p.nozzleMm,
          p.requiredBedX, p.requiredBedY, p.partCount, p.plateUtilizationPct, p.totalGrams, p.estimatedMinutes,
          p.priority, p.dueAt,
        )
        createdJobs.push(db.prepare("SELECT * FROM PrintJob_TB WHERE ID = ?").get(info.lastInsertRowid))
      })

      const updateOrder = db.prepare("UPDATE Order_TB SET Status = 'queued' WHERE ID = ?")
      for (const o of batchable) {
        updateOrder.run(o.id)
      }
    })
    tx()

    farmHub.emit("telemetry", { optimized: true })
    res.json({
      optimizedOrders: batchable.length,
      platesCreated: plates.length,
      avgPlateUtilizationPct:
        plates.length > 0
          ? Math.round((plates.reduce((s, p) => s + p.plateUtilizationPct, 0) / plates.length) * 10) / 10
          : 0,
      jobs: createdJobs,
    })
  }),
)

/**
 * Priority + CIELAB ΔE AMS Auto-Dispatcher: assigns queued jobs to all compatible idle printers!
 */
farmRouter.post(
  "/api/queue/auto-dispatch",
  asyncHandler((_req, res) => {
    const printerRows = db.prepare("SELECT * FROM Printer_TB ORDER BY ID ASC").all() as PrinterRecord[]
    const jobRows = db.prepare("SELECT * FROM PrintJob_TB WHERE Status = 'queued' ORDER BY Priority DESC, DueAt ASC").all() as Array<Record<string, unknown>>

    const candidates = printerRows.map(toMatchCandidate)
    const queued: QueuedJobCandidate[] = jobRows.map((j) => ({
      id: Number(j.ID),
      jobCode: String(j.JobCode),
      material: String(j.Material),
      colorHex: String(j.ColorHex),
      nozzleMm: Number(j.NozzleMm),
      requiredBedX: Number(j.RequiredBedX),
      requiredBedY: Number(j.RequiredBedY),
      totalGrams: Number(j.TotalGrams),
      priority: Number(j.Priority),
      dueAt: String(j.DueAt),
      createdAt: String(j.CreatedAt),
    }))

    const { assignments, unmatchedReasons } = planAutoDispatch(candidates, queued)

    const tx = db.transaction(() => {
      for (const a of assignments) {
        const job = jobRows.find((j) => Number(j.ID) === a.jobId)
        const printer = printerRows.find((p) => p.ID === a.printerId)
        if (!job || !printer) continue

        db.prepare(`
          UPDATE PrintJob_TB SET
            Status = 'printing', PrinterId = ?, AmsSlotIndex = ?, MatchDeltaE = ?, MatchReason = ?, StartedAt = CURRENT_TIMESTAMP
          WHERE ID = ?
        `).run(a.printerId, a.amsSlotIndex, a.deltaE, a.reason, a.jobId)

        const trays = safeParseJson<AmsTray[]>(printer.AmsTraysJson, []).map((t) => ({
          ...t,
          active: t.slot === a.amsSlotIndex,
        }))

        const mat = String(job.Material).toUpperCase()
        const nozzleTarget = mat === "ABS" ? 260 : mat === "PETG" ? 245 : mat === "TPU" ? 225 : 220
        const bedTarget = mat === "ABS" ? 100 : mat === "PETG" ? 75 : 60

        db.prepare(`
          UPDATE Printer_TB SET
            Status = 'printing', Progress = 2, CurrentJobId = ?, CurrentTaskName = ?,
            LayerNum = 4, TotalLayers = ?, RemainingMinutes = ?,
            NozzleTemp = ?, NozzleTarget = ?, BedTemp = ?, BedTarget = ?,
            AmsTraysJson = ?, LastSeenAt = CURRENT_TIMESTAMP
          WHERE ID = ?
        `).run(
          a.jobId,
          String(job.BatchName),
          Math.max(80, Math.round(Number(job.EstimatedMinutes) * 1.4)),
          Number(job.EstimatedMinutes),
          nozzleTarget - 3,
          nozzleTarget,
          bedTarget - 1,
          bedTarget,
          JSON.stringify(trays),
          a.printerId,
        )

        const orderIds = safeParseJson<number[]>(String(job.OrderIdsJson ?? "[]"), [])
        for (const oid of orderIds) {
          db.prepare("UPDATE Order_TB SET Status = 'printing' WHERE ID = ?").run(oid)
        }
      }

      for (const [jobIdStr, reason] of Object.entries(unmatchedReasons)) {
        db.prepare("UPDATE PrintJob_TB SET MatchReason = ? WHERE ID = ?").run(reason, Number(jobIdStr))
      }
    })
    tx()

    farmHub.emit("telemetry", { dispatched: assignments.length })
    res.json({
      dispatchedCount: assignments.length,
      assignments,
      waitingCount: Object.keys(unmatchedReasons).length,
      unmatchedReasons,
    })
  }),
)

farmRouter.patch(
  "/api/queue/:id",
  asyncHandler((req, res) => {
    const id = parseId(req.params.id, "jobId")
    const job = db.prepare("SELECT * FROM PrintJob_TB WHERE ID = ?").get(id) as Record<string, unknown> | undefined
    if (!job) notFound("Print job not found")

    const priority = req.body.priority !== undefined ? parseNumberField(req.body.priority, "priority", { min: 1, max: 5, integer: true }) : Number(job.Priority)
    const status = req.body.status !== undefined ? parseStringField(req.body.status, "status", { maxLength: 24 }) : String(job.Status)
    assert(["queued", "printing", "paused", "bed_clear", "completed", "failed", "cancelled"].includes(status), 400, "Invalid job status", "validation_error")

    db.prepare("UPDATE PrintJob_TB SET Priority = ?, Status = ? WHERE ID = ?").run(priority, status, id)
    if (status === "completed") {
      db.prepare("UPDATE PrintJob_TB SET CompletedAt = CURRENT_TIMESTAMP WHERE ID = ?").run(id)
      const orderIds = safeParseJson<number[]>(String(job.OrderIdsJson ?? "[]"), [])
      for (const oid of orderIds) {
        db.prepare("UPDATE Order_TB SET Status = 'completed' WHERE ID = ?").run(oid)
      }
    }

    farmHub.emit("telemetry", { jobId: id })
    res.json(db.prepare("SELECT * FROM PrintJob_TB WHERE ID = ?").get(id))
  }),
)

farmRouter.delete(
  "/api/queue/:id",
  asyncHandler((req, res) => {
    const id = parseId(req.params.id, "jobId")
    const info = db.prepare("DELETE FROM PrintJob_TB WHERE ID = ?").run(id)
    if (info.changes === 0) notFound("Print job not found")
    res.status(204).end()
  }),
)

// ==================== INDUSTRIAL 3D FARM PRICING ENGINE ====================

farmRouter.get(
  "/api/pricing/profiles",
  asyncHandler((_req, res) => {
    res.json(db.prepare("SELECT * FROM PricingProfile_TB ORDER BY IsDefault DESC, ID ASC").all())
  }),
)

farmRouter.post(
  "/api/pricing/calculate",
  asyncHandler((req, res) => {
    const breakdown = calculateFarmPricing({
      modelGrams: parseNumberField(req.body.modelGrams ?? 85, "modelGrams", { min: 0.5, max: 50000 }),
      purgeGrams: req.body.purgeGrams !== undefined ? parseNumberField(req.body.purgeGrams, "purgeGrams", { min: 0, max: 20000 }) : undefined,
      purgeWastePct: req.body.purgeWastePct !== undefined ? parseNumberField(req.body.purgeWastePct, "purgeWastePct", { min: 0, max: 200 }) : undefined,
      spoolPrice: parseNumberField(req.body.spoolPrice ?? 24, "spoolPrice", { min: 1, max: 1000 }),
      spoolWeightGrams: parseNumberField(req.body.spoolWeightGrams ?? 1000, "spoolWeightGrams", { min: 100, max: 10000 }),
      printMinutes: parseNumberField(req.body.printMinutes ?? 180, "printMinutes", { min: 5, max: 50000 }),
      printerWatts: parseNumberField(req.body.printerWatts ?? 140, "printerWatts", { min: 20, max: 3000 }),
      electricityKwhRate: parseNumberField(req.body.electricityKwhRate ?? 0.18, "electricityKwhRate", { min: 0, max: 5 }),
      printerCost: parseNumberField(req.body.printerCost ?? 1199, "printerCost", { min: 50, max: 100000 }),
      printerLifespanHours: parseNumberField(req.body.printerLifespanHours ?? 3000, "printerLifespanHours", { min: 200, max: 50000 }),
      laborMinutes: parseNumberField(req.body.laborMinutes ?? 8, "laborMinutes", { min: 0, max: 600 }),
      laborHourlyRate: parseNumberField(req.body.laborHourlyRate ?? 22, "laborHourlyRate", { min: 0, max: 500 }),
      failureRatePct: parseNumberField(req.body.failureRatePct ?? 8, "failureRatePct", { min: 0, max: 60 }),
      marketplaceFeePct: parseNumberField(req.body.marketplaceFeePct ?? 12, "marketplaceFeePct", { min: 0, max: 45 }),
      targetMarginPct: parseNumberField(req.body.targetMarginPct ?? 45, "targetMarginPct", { min: 0, max: 500 }),
      quantity: parseNumberField(req.body.quantity ?? 1, "quantity", { min: 1, max: 5000, integer: true }),
    })

    res.json(breakdown)
  }),
)

export { farmRouter }
