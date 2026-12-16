import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

let tempDataDir = ""
let server
let baseUrl = ""

function authHeaders(json = true) {
  return {
    Authorization: "Bearer test-farm-token",
    ...(json ? { "Content-Type": "application/json" } : {}),
  }
}

async function setup() {
  tempDataDir = mkdtempSync(path.join(tmpdir(), "filamentify-farm-"))
  process.env.DATA_DIR = tempDataDir
  process.env.UPLOADS_DIR = "uploads"
  process.env.ADMIN_TOKEN = "test-farm-token"
  process.env.CLIENT_ORIGIN = "http://localhost:5173"
  process.env.SEED_DEMO_FARM = "true"

  const { createApp } = await import("../dist/app.js")
  const app = createApp()
  await new Promise((resolve) => {
    server = app.listen(0, () => resolve())
  })
  baseUrl = `http://127.0.0.1:${server.address().port}`
}

async function teardown() {
  const { farmHub } = await import("../dist/services/printer-adapters.js")
  farmHub.stop()
  const { closeDatabase } = await import("../dist/db.js")
  closeDatabase()
  await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  rmSync(tempDataDir, { recursive: true, force: true })
}

async function runCase(name, fn) {
  await fn()
  console.log(`ok - ${name}`)
}

async function main() {
  await setup()

  try {
    await runCase("parses official Bambu Lab LAN MQTT report JSON + AMS trays", async () => {
      const { parseBambuReportPayload, buildBambuCommandPayload } = await import("../dist/services/printer-adapters.js")
      const parsed = parseBambuReportPayload({
        print: {
          gcode_state: "RUNNING",
          mc_percent: 64,
          mc_remaining_time: 85,
          nozzle_temper: 220.6,
          nozzle_target_temper: 220,
          bed_temper: 60.2,
          bed_target_temper: 60,
          chamber_temper: 37.5,
          subtask_name: "gearbox_plate.gcode.3mf",
          layer_num: 96,
          total_layer_num: 150,
          ams: {
            tray_now: "1",
            ams: [
              {
                id: "0",
                tray: [
                  { id: "0", tray_type: "PLA", tray_color: "18181BFF", tray_id_name: "PLA Matte", remain: 80 },
                  { id: "1", tray_type: "PETG", tray_color: "06B6D4FF", tray_id_name: "PETG Cyan", remain: 65 },
                ],
              },
            ],
          },
        },
      })

      assert.equal(parsed.status, "printing")
      assert.equal(parsed.progress, 64)
      assert.equal(parsed.amsTrays.length, 2)
      assert.equal(parsed.amsTrays[1].active, true)
      assert.equal(parsed.amsTrays[1].colorHex, "#06b6d4")
      assert.match(buildBambuCommandPayload("pushall"), /"command":"pushall"/)
      assert.match(buildBambuCommandPayload("pause"), /"command":"pause"/)
    })

    await runCase("computes CIELAB ΔE color distance and matches closest AMS tray", async () => {
      const { calculateDeltaE, evaluatePrinterForJob } = await import("../dist/services/color-matcher.js")
      assert.equal(calculateDeltaE("#06b6d4", "#06b6d4"), 0)
      assert.ok(calculateDeltaE("#18181b", "#1f2937") < 12)
      assert.ok(calculateDeltaE("#ef4444", "#06b6d4") > 50)

      const match = evaluatePrinterForJob(
        {
          id: 2,
          name: "Bambu P1S #02",
          status: "idle",
          nozzleMm: 0.4,
          bedX: 256,
          bedY: 256,
          amsTrays: [
            { slot: 0, material: "PLA", colorHex: "#ef4444", colorName: "Red", remainPercent: 80 },
            { slot: 2, material: "PETG", colorHex: "#06b6d4", colorName: "Cyan", remainPercent: 75 },
          ],
        },
        { material: "PETG", colorHex: "#0891b2", nozzleMm: 0.4, requiredBedX: 120, requiredBedY: 120, totalGrams: 120 },
      )
      assert.equal(match.compatible, true)
      assert.equal(match.amsSlotIndex, 2)
      assert.ok(match.deltaE < 15)
    })

    await runCase("batches compatible orders onto shared 2D build plates and auto-dispatches", async () => {
      // Seed creates 3 'new' orders: 2 compatible black PLA (0.4mm) + 1 carbon ABS (0.6mm)
      const optRes = await fetch(`${baseUrl}/api/queue/optimize`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ maxBedX: 250, maxBedY: 250 }),
      })
      assert.equal(optRes.status, 200)
      const opt = await optRes.json()
      assert.equal(opt.optimizedOrders, 3)
      // 2 black PLA orders (6 + 4 parts) merge into 1 plate + 1 ABS-CF plate = 2 total plates!
      assert.equal(opt.platesCreated, 2)

      // Auto-dispatch matches PLA plate -> idle Bambu P1S (0.4mm) and ABS-CF plate -> idle Voron 2.4 (0.6mm)
      const dispRes = await fetch(`${baseUrl}/api/queue/auto-dispatch`, {
        method: "POST",
        headers: authHeaders(),
      })
      assert.equal(dispRes.status, 200)
      const disp = await dispRes.json()
      assert.equal(disp.dispatchedCount, 2)
      assert.equal(disp.waitingCount, 0)
    })

    await runCase("clears finished bed and returns printer to idle pool", async () => {
      const overviewRes = await fetch(`${baseUrl}/api/farm/overview`, { headers: authHeaders(false) })
      assert.equal(overviewRes.status, 200)
      const overview = await overviewRes.json()
      const finishedPrinter = overview.printers.find((p) => p.Status === "bed_clear")
      assert.ok(finishedPrinter, "Expected seeded bed_clear printer")

      const cmdRes = await fetch(`${baseUrl}/api/printers/${finishedPrinter.ID}/command`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ command: "clear_bed" }),
      })
      assert.equal(cmdRes.status, 200)
      const body = await cmdRes.json()
      assert.equal(body.printer.Status, "idle")
    })

    await runCase("calculates full industrial 3D farm cost, fees, and batch discounts", async () => {
      const res = await fetch(`${baseUrl}/api/pricing/calculate`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          modelGrams: 120,
          purgeGrams: 30,
          spoolPrice: 20,
          printMinutes: 600,
          printerWatts: 150,
          electricityKwhRate: 0.2,
          printerCost: 1200,
          printerLifespanHours: 3000,
          laborMinutes: 10,
          laborHourlyRate: 20,
          failureRatePct: 8,
          marketplaceFeePct: 12,
          targetMarginPct: 45,
          quantity: 10,
        }),
      })
      assert.equal(res.status, 200)
      const data = await res.json()
      assert.equal(data.quantity, 10)
      assert.equal(data.batchDiscountPct, 6)
      assert.ok(data.perUnit.suggestedPrice > data.perUnit.riskAdjustedCost)
      assert.ok(data.perUnit.netProfit > 0)
      assert.ok(data.batch.totalRevenue > data.batch.totalCost)
    })

    await runCase("hardened STL validator rejects disguised HTML payload renamed to .stl", async () => {
      const { hasValidStlSignature } = await import("../dist/security.js")
      assert.equal(hasValidStlSignature(Buffer.from("<html><body>disguised payload longer than 84 bytes" + "a".repeat(60) + "</body></html>")), false)
      // Valid 1-triangle binary STL (84 + 50 = 134 bytes)
      const validBin = Buffer.alloc(134)
      validBin.writeUInt32LE(1, 80)
      assert.equal(hasValidStlSignature(validBin), true)
    })
  } finally {
    await teardown()
  }
}

void main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
