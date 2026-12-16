/**
 * Unified Multi-Brand 3D Printer Protocol Adapters & Live Virtual Farm Telemetry Hub.
 * Supports:
 *   - Bambu Lab LAN Mode (MQTT over TLS :8883, device/<serial>/report & request)
 *   - Klipper / Moonraker (HTTP REST :7125)
 *   - OctoPrint (HTTP REST + X-Api-Key)
 *   - PrusaLink (HTTP REST /api/v1/status)
 *   - Virtual Farm Simulator (zero-setup live telemetry for demo & planning)
 */

import mqtt, { type MqttClient } from "mqtt"
import { EventEmitter } from "events"
import db from "../db.js"
import type { AmsTray } from "./color-matcher.js"

export type PrinterBrand = "bambulab" | "klipper" | "octoprint" | "prusalink" | "simulator"
export type PrinterProtocol = "bambu_mqtt" | "moonraker" | "octoprint" | "prusalink" | "virtual"
export type PrinterStatus = "idle" | "printing" | "paused" | "bed_clear" | "error" | "offline"
export type PrinterCommand = "pause" | "resume" | "stop" | "clear_bed" | "sync" | "test_connection"

export interface PrinterRecord {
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
  AmsTraysJson: string
  CameraUrl: string
  LastError: string
  TotalPrintHours: number
  LastSeenAt: string
  CreatedAt: string
}

export interface NormalizedTelemetry {
  status?: PrinterStatus
  progress?: number
  currentTaskName?: string
  layerNum?: number
  totalLayers?: number
  remainingMinutes?: number
  nozzleTemp?: number
  nozzleTarget?: number
  bedTemp?: number
  bedTarget?: number
  chamberTemp?: number
  amsTrays?: AmsTray[]
  lastError?: string
}

function mapBambuState(raw: string | undefined): PrinterStatus | undefined {
  switch ((raw ?? "").toUpperCase()) {
    case "RUNNING":
    case "PREPARE":
      return "printing"
    case "PAUSE":
      return "paused"
    case "FINISH":
      return "bed_clear"
    case "FAILED":
      return "error"
    case "IDLE":
      return "idle"
    default:
      return undefined
  }
}

/**
 * Pure parser for official Bambu Lab LAN MQTT `device/<serial>/report` JSON payloads.
 */
export function parseBambuReportPayload(payload: Record<string, unknown>): NormalizedTelemetry | null {
  const print = payload.print as Record<string, unknown> | undefined
  if (!print || typeof print !== "object") {
    return null
  }

  const telemetry: NormalizedTelemetry = {}
  const status = mapBambuState(typeof print.gcode_state === "string" ? print.gcode_state : undefined)
  if (status) telemetry.status = status
  if (typeof print.mc_percent === "number") telemetry.progress = Math.max(0, Math.min(100, print.mc_percent))
  if (typeof print.mc_remaining_time === "number") telemetry.remainingMinutes = Math.max(0, Math.round(print.mc_remaining_time))
  if (typeof print.subtask_name === "string" && print.subtask_name.trim()) telemetry.currentTaskName = print.subtask_name.trim()
  if (typeof print.layer_num === "number") telemetry.layerNum = Math.max(0, Math.round(print.layer_num))
  if (typeof print.total_layer_num === "number") telemetry.totalLayers = Math.max(0, Math.round(print.total_layer_num))
  if (typeof print.nozzle_temper === "number") telemetry.nozzleTemp = Math.round(print.nozzle_temper * 10) / 10
  if (typeof print.nozzle_target_temper === "number") telemetry.nozzleTarget = Math.round(print.nozzle_target_temper)
  if (typeof print.bed_temper === "number") telemetry.bedTemp = Math.round(print.bed_temper * 10) / 10
  if (typeof print.bed_target_temper === "number") telemetry.bedTarget = Math.round(print.bed_target_temper)
  if (typeof print.chamber_temper === "number") telemetry.chamberTemp = Math.round(print.chamber_temper * 10) / 10

  const amsWrap = print.ams as { ams?: Array<{ tray?: Array<Record<string, unknown>> }>; tray_now?: string | number } | undefined
  if (amsWrap?.ams && Array.isArray(amsWrap.ams)) {
    const activeSlot = amsWrap.tray_now !== undefined ? Number(amsWrap.tray_now) : -1
    const trays: AmsTray[] = []
    amsWrap.ams.forEach((unit, unitIdx) => {
      if (!Array.isArray(unit.tray)) return
      unit.tray.forEach((rawTray, localIdx) => {
        const slot = unitIdx * 4 + localIdx
        const rawColor = typeof rawTray.tray_color === "string" ? rawTray.tray_color.slice(0, 6) : "71717a"
        trays.push({
          slot,
          material: typeof rawTray.tray_type === "string" && rawTray.tray_type ? rawTray.tray_type : "PLA",
          colorHex: `#${rawColor.toLowerCase()}`,
          colorName: typeof rawTray.tray_id_name === "string" && rawTray.tray_id_name ? rawTray.tray_id_name : `Slot A${slot + 1}`,
          remainPercent: typeof rawTray.remain === "number" && rawTray.remain >= 0 ? Math.min(100, rawTray.remain) : 100,
          active: slot === activeSlot,
        })
      })
    })
    if (trays.length > 0) {
      telemetry.amsTrays = trays
    }
  }

  return telemetry
}

/**
 * Builds canonical Bambu Lab LAN MQTT JSON commands for `device/<serial>/request`.
 */
export function buildBambuCommandPayload(action: "pushall" | "pause" | "resume" | "stop", seqId = "1"): string {
  if (action === "pushall") {
    return JSON.stringify({ pushing: { sequence_id: seqId, command: "pushall" } })
  }
  return JSON.stringify({ print: { sequence_id: seqId, command: action, param: "" } })
}

async function fetchJsonWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 4000): Promise<Record<string, unknown>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal })
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`)
    }
    return (await res.json()) as Record<string, unknown>
  } finally {
    clearTimeout(timer)
  }
}

export async function pollHttpPrinter(printer: PrinterRecord): Promise<NormalizedTelemetry> {
  if (!printer.Host) {
    throw new Error("Printer host IP/hostname is required")
  }
  const base = printer.Host.startsWith("http")
    ? printer.Host.replace(/\/$/, "")
    : `http://${printer.Host}:${printer.Port}`

  if (printer.Protocol === "moonraker") {
    const data = await fetchJsonWithTimeout(
      `${base}/printer/objects/query?heater_bed&extruder&print_stats&virtual_sdcard&display_status`,
    )
    const statusObj = ((data.result as Record<string, unknown> | undefined)?.status ?? {}) as Record<string, Record<string, unknown>>
    const ps = statusObj.print_stats ?? {}
    const ext = statusObj.extruder ?? {}
    const bed = statusObj.heater_bed ?? {}
    const vsd = statusObj.virtual_sdcard ?? {}
    const stateMap: Record<string, PrinterStatus> = {
      printing: "printing",
      paused: "paused",
      complete: "bed_clear",
      error: "error",
      standby: "idle",
      cancelled: "idle",
    }
    return {
      status: stateMap[String(ps.state ?? "standby").toLowerCase()] ?? "idle",
      progress: Math.round(Number(vsd.progress ?? 0) * 100),
      currentTaskName: typeof ps.filename === "string" ? ps.filename : "",
      nozzleTemp: Number(ext.temperature ?? 25),
      nozzleTarget: Number(ext.target ?? 0),
      bedTemp: Number(bed.temperature ?? 25),
      bedTarget: Number(bed.target ?? 0),
    }
  }

  if (printer.Protocol === "octoprint") {
    const headers: Record<string, string> = printer.ApiKey ? { "X-Api-Key": printer.ApiKey } : {}
    const [pData, jData] = await Promise.all([
      fetchJsonWithTimeout(`${base}/api/printer`, { headers }),
      fetchJsonWithTimeout(`${base}/api/job`, { headers }),
    ])
    const temps = (pData.temperature ?? {}) as Record<string, { actual?: number; target?: number }>
    const state = String(jData.state ?? "Operational").toLowerCase()
    const prog = (jData.progress ?? {}) as { completion?: number; printTimeLeft?: number }
    const file = ((jData.job as Record<string, unknown> | undefined)?.file ?? {}) as { name?: string }
    return {
      status: state.includes("printing") ? "printing" : state.includes("paused") ? "paused" : state.includes("error") ? "error" : "idle",
      progress: Math.round(Number(prog.completion ?? 0)),
      remainingMinutes: Math.round(Number(prog.printTimeLeft ?? 0) / 60),
      currentTaskName: String(file.name ?? ""),
      nozzleTemp: Number(temps.tool0?.actual ?? 25),
      nozzleTarget: Number(temps.tool0?.target ?? 0),
      bedTemp: Number(temps.bed?.actual ?? 25),
      bedTarget: Number(temps.bed?.target ?? 0),
    }
  }

  // PrusaLink /api/v1/status
  const headers: Record<string, string> = printer.ApiKey ? { "X-Api-Key": printer.ApiKey } : {}
  const data = await fetchJsonWithTimeout(`${base}/api/v1/status`, { headers })
  const p = (data.printer ?? {}) as Record<string, unknown>
  const job = (data.job ?? {}) as Record<string, unknown>
  const st = String(p.state ?? "IDLE").toUpperCase()
  return {
    status: st === "PRINTING" ? "printing" : st === "PAUSED" ? "paused" : st === "FINISHED" ? "bed_clear" : st === "ERROR" ? "error" : "idle",
    progress: Math.round(Number(job.progress ?? 0)),
    remainingMinutes: Math.round(Number(job.time_remaining ?? 0) / 60),
    nozzleTemp: Number(p.temp_nozzle ?? 25),
    nozzleTarget: Number(p.target_nozzle ?? 0),
    bedTemp: Number(p.temp_bed ?? 25),
    bedTarget: Number(p.target_bed ?? 0),
  }
}

class FarmHubManager extends EventEmitter {
  private mqttClients = new Map<number, MqttClient>()
  private simTimer: ReturnType<typeof setInterval> | null = null

  start() {
    if (this.simTimer) return
    this.simTimer = setInterval(() => {
      try {
        this.tickVirtualPrinters()
      } catch {
        // Ignore transient ticks during test teardown
      }
    }, 2500)
    this.simTimer.unref?.()
  }

  stop() {
    if (this.simTimer) {
      clearInterval(this.simTimer)
      this.simTimer = null
    }
    for (const client of this.mqttClients.values()) {
      client.end(true)
    }
    this.mqttClients.clear()
  }

  connectBambuMqtt(printer: PrinterRecord): { connected: boolean; message: string } {
    if (!printer.Host || !printer.SerialNumber || !printer.AccessCode) {
      return { connected: false, message: "Bambu LAN MQTT requires host IP, serial number, and 8-digit LAN access code." }
    }

    this.disconnectPrinter(printer.ID)

    const client = mqtt.connect(`mqtts://${printer.Host}:${printer.Port || 8883}`, {
      username: "bblp",
      password: printer.AccessCode,
      clientId: `filamentify_${printer.SerialNumber}_${Date.now().toString(36)}`,
      rejectUnauthorized: false,
      connectTimeout: 5000,
      reconnectPeriod: 15000,
    })

    const reportTopic = `device/${printer.SerialNumber}/report`
    const requestTopic = `device/${printer.SerialNumber}/request`

    client.on("connect", () => {
      client.subscribe(reportTopic)
      client.publish(requestTopic, buildBambuCommandPayload("pushall"))
    })

    client.on("message", (_topic, payloadBuf) => {
      try {
        const parsed = JSON.parse(payloadBuf.toString("utf8")) as Record<string, unknown>
        const telemetry = parseBambuReportPayload(parsed)
        if (telemetry) {
          this.applyTelemetry(printer.ID, telemetry)
        }
      } catch {
        // Ignore malformed device packets
      }
    })

    client.on("error", (err) => {
      db.prepare("UPDATE Printer_TB SET LastError = ?, LastSeenAt = CURRENT_TIMESTAMP WHERE ID = ?").run(
        err.message.slice(0, 180),
        printer.ID,
      )
    })

    this.mqttClients.set(printer.ID, client)
    return { connected: true, message: `MQTT TLS session initiated to ${printer.Host}:${printer.Port || 8883}` }
  }

  disconnectPrinter(printerId: number) {
    const existing = this.mqttClients.get(printerId)
    if (existing) {
      existing.end(true)
      this.mqttClients.delete(printerId)
    }
  }

  applyTelemetry(printerId: number, telemetry: NormalizedTelemetry) {
    const row = db.prepare("SELECT * FROM Printer_TB WHERE ID = ?").get(printerId) as PrinterRecord | undefined
    if (!row) return

    db.prepare(`
      UPDATE Printer_TB SET
        Status = ?, Progress = ?, CurrentTaskName = ?, LayerNum = ?, TotalLayers = ?,
        RemainingMinutes = ?, NozzleTemp = ?, NozzleTarget = ?, BedTemp = ?, BedTarget = ?,
        ChamberTemp = ?, AmsTraysJson = ?, LastError = ?, LastSeenAt = CURRENT_TIMESTAMP
      WHERE ID = ?
    `).run(
      telemetry.status ?? row.Status,
      telemetry.progress ?? row.Progress,
      telemetry.currentTaskName ?? row.CurrentTaskName,
      telemetry.layerNum ?? row.LayerNum,
      telemetry.totalLayers ?? row.TotalLayers,
      telemetry.remainingMinutes ?? row.RemainingMinutes,
      telemetry.nozzleTemp ?? row.NozzleTemp,
      telemetry.nozzleTarget ?? row.NozzleTarget,
      telemetry.bedTemp ?? row.BedTemp,
      telemetry.bedTarget ?? row.BedTarget,
      telemetry.chamberTemp ?? row.ChamberTemp,
      telemetry.amsTrays ? JSON.stringify(telemetry.amsTrays) : row.AmsTraysJson,
      telemetry.lastError ?? row.LastError,
      printerId,
    )

    this.emit("telemetry", { printerId, timestamp: new Date().toISOString() })
  }

  async sendCommand(printer: PrinterRecord, command: PrinterCommand): Promise<{ ok: boolean; message: string }> {
    if (command === "clear_bed") {
      db.prepare(`
        UPDATE Printer_TB SET
          Status = 'idle', Progress = 0, CurrentJobId = NULL, CurrentTaskName = '',
          LayerNum = 0, TotalLayers = 0, RemainingMinutes = 0, NozzleTarget = 0, BedTarget = 0,
          LastError = '', LastSeenAt = CURRENT_TIMESTAMP
        WHERE ID = ?
      `).run(printer.ID)

      if (printer.CurrentJobId) {
        db.prepare("UPDATE PrintJob_TB SET Status = 'completed', CompletedAt = CURRENT_TIMESTAMP WHERE ID = ?").run(printer.CurrentJobId)
      }
      this.emit("telemetry", { printerId: printer.ID, timestamp: new Date().toISOString() })
      return { ok: true, message: `${printer.Name} marked bed-cleared and returned to idle fleet pool.` }
    }

    // Real Bambu Lab LAN MQTT dispatch
    if (printer.Protocol === "bambu_mqtt") {
      let client = this.mqttClients.get(printer.ID)
      if (!client || !client.connected) {
        const res = this.connectBambuMqtt(printer)
        if (!res.connected) return { ok: false, message: res.message }
        client = this.mqttClients.get(printer.ID)
      }
      if (command === "test_connection" || command === "sync") {
        client?.publish(`device/${printer.SerialNumber}/request`, buildBambuCommandPayload("pushall"))
        return { ok: true, message: `Sent Bambu LAN pushall sync request to ${printer.Host}:8883` }
      }
      if (command === "pause" || command === "resume" || command === "stop") {
        client?.publish(`device/${printer.SerialNumber}/request`, buildBambuCommandPayload(command))
        return { ok: true, message: `Published Bambu MQTT "${command}" to device/${printer.SerialNumber}/request` }
      }
    }

    // Real HTTP Adapters (Moonraker / OctoPrint / PrusaLink)
    if (printer.Protocol === "moonraker" || printer.Protocol === "octoprint" || printer.Protocol === "prusalink") {
      if (command === "sync" || command === "test_connection") {
        const telemetry = await pollHttpPrinter(printer)
        this.applyTelemetry(printer.ID, telemetry)
        return { ok: true, message: `Synced live telemetry from ${printer.Protocol} (${printer.Host})` }
      }
      const base = printer.Host.startsWith("http") ? printer.Host.replace(/\/$/, "") : `http://${printer.Host}:${printer.Port}`
      if (printer.Protocol === "moonraker") {
        const ep = command === "stop" ? "cancel" : command
        await fetchJsonWithTimeout(`${base}/printer/print/${ep}`, { method: "POST" })
        return { ok: true, message: `Dispatched Moonraker /printer/print/${ep}` }
      }
      if (printer.Protocol === "octoprint") {
        const action = command === "stop" ? { command: "cancel" } : { command: "pause", action: command }
        await fetchJsonWithTimeout(`${base}/api/job`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(printer.ApiKey ? { "X-Api-Key": printer.ApiKey } : {}) },
          body: JSON.stringify(action),
        })
        return { ok: true, message: `Dispatched OctoPrint job command (${command})` }
      }
    }

    // Virtual Simulator instant state control
    if (command === "pause" && printer.Status === "printing") {
      this.applyTelemetry(printer.ID, { status: "paused" })
      if (printer.CurrentJobId) {
        db.prepare("UPDATE PrintJob_TB SET Status = 'paused' WHERE ID = ?").run(printer.CurrentJobId)
      }
      return { ok: true, message: `Paused ${printer.Name}` }
    }
    if (command === "resume" && printer.Status === "paused") {
      this.applyTelemetry(printer.ID, { status: "printing" })
      if (printer.CurrentJobId) {
        db.prepare("UPDATE PrintJob_TB SET Status = 'printing' WHERE ID = ?").run(printer.CurrentJobId)
      }
      return { ok: true, message: `Resumed ${printer.Name}` }
    }
    if (command === "stop") {
      if (printer.CurrentJobId) {
        db.prepare("UPDATE PrintJob_TB SET Status = 'cancelled' WHERE ID = ?").run(printer.CurrentJobId)
      }
      db.prepare(`
        UPDATE Printer_TB SET Status = 'idle', Progress = 0, CurrentJobId = NULL, CurrentTaskName = '',
          LayerNum = 0, TotalLayers = 0, RemainingMinutes = 0, NozzleTarget = 0, BedTarget = 0
        WHERE ID = ?
      `).run(printer.ID)
      this.emit("telemetry", { printerId: printer.ID, timestamp: new Date().toISOString() })
      return { ok: true, message: `Stopped active job on ${printer.Name}` }
    }

    return { ok: true, message: `${printer.Name} telemetry synchronized (${printer.Protocol}).` }
  }

  /**
   * Advances simulated printers slightly every tick so live temperatures, layers,
   * and progress move smoothly in the Print Farm dashboard.
   */
  tickVirtualPrinters() {
    if (!db.open) return
    const printers = db.prepare("SELECT * FROM Printer_TB WHERE Protocol = 'virtual'").all() as PrinterRecord[]
    let changed = false

    for (const p of printers) {
      if (p.Status === "printing") {
        const nextProgress = Math.min(100, Math.round((p.Progress + 0.6) * 10) / 10)
        const totalLayers = Math.max(100, p.TotalLayers || 200)
        const nextLayer = Math.min(totalLayers, Math.round((nextProgress / 100) * totalLayers))
        const remaining = Math.max(0, Math.round(((100 - nextProgress) / 100) * 120))
        const nozzleJitter = Math.round((p.NozzleTarget + (Math.sin(Date.now() / 1500 + p.ID) * 0.4)) * 10) / 10
        const bedJitter = Math.round((p.BedTarget + (Math.cos(Date.now() / 2000 + p.ID) * 0.2)) * 10) / 10

        if (nextProgress >= 100) {
          db.prepare(`
            UPDATE Printer_TB SET Status = 'bed_clear', Progress = 100, LayerNum = ?, RemainingMinutes = 0,
              NozzleTarget = 0, BedTarget = 0, TotalPrintHours = TotalPrintHours + 1.5, LastSeenAt = CURRENT_TIMESTAMP
            WHERE ID = ?
          `).run(totalLayers, p.ID)
          if (p.CurrentJobId) {
            db.prepare("UPDATE PrintJob_TB SET Status = 'bed_clear' WHERE ID = ?").run(p.CurrentJobId)
          }
        } else {
          db.prepare(`
            UPDATE Printer_TB SET Progress = ?, LayerNum = ?, RemainingMinutes = ?, NozzleTemp = ?, BedTemp = ?,
              LastSeenAt = CURRENT_TIMESTAMP
            WHERE ID = ?
          `).run(nextProgress, nextLayer, remaining, nozzleJitter, bedJitter, p.ID)
        }
        changed = true
      } else if (p.Status === "bed_clear" || p.Status === "idle") {
        // Gradual realistic thermal cooldown toward ambient 25°C
        const nextNozzle = Math.max(25, Math.round((p.NozzleTemp - (p.NozzleTemp - 25) * 0.12) * 10) / 10)
        const nextBed = Math.max(24, Math.round((p.BedTemp - (p.BedTemp - 24) * 0.1) * 10) / 10)
        if (Math.abs(nextNozzle - p.NozzleTemp) >= 0.1 || Math.abs(nextBed - p.BedTemp) >= 0.1) {
          db.prepare("UPDATE Printer_TB SET NozzleTemp = ?, BedTemp = ?, LastSeenAt = CURRENT_TIMESTAMP WHERE ID = ?").run(
            nextNozzle,
            nextBed,
            p.ID,
          )
          changed = true
        }
      }
    }

    if (changed) {
      this.emit("telemetry", { timestamp: new Date().toISOString() })
    }
  }
}

export const farmHub = new FarmHubManager()
