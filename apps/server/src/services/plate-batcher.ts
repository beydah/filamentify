/**
 * 2D Shelf-Bin Plate Batching & Priority-Weighted Auto-Dispatch Scheduler.
 * Consolidates compatible orders onto shared build plates to cut setup swaps & purge waste,
 * then dispatches queued jobs to idle printers using multi-objective scoring S_j.
 */

import { calculateDeltaE, evaluatePrinterForJob, type PrinterMatchCandidate } from "./color-matcher.js"

export interface BatchableOrder {
  id: number
  orderCode: string
  productName: string
  material: string
  colorHex: string
  colorName: string
  nozzleMm: number
  quantity: number
  partWidthMm: number
  partDepthMm: number
  gramsPerUnit: number
  purgeGramsPerUnit: number
  minutesPerUnit: number
  priority: number
  dueAt: string
}

export interface PlannedPlateBatch {
  orderIds: number[]
  batchName: string
  material: string
  colorHex: string
  colorName: string
  nozzleMm: number
  requiredBedX: number
  requiredBedY: number
  partCount: number
  plateUtilizationPct: number
  totalGrams: number
  estimatedMinutes: number
  priority: number
  dueAt: string
}

export interface QueuedJobCandidate {
  id: number
  jobCode: string
  material: string
  colorHex: string
  nozzleMm: number
  requiredBedX: number
  requiredBedY: number
  totalGrams: number
  priority: number
  dueAt: string
  createdAt: string
}

export interface DispatchDecision {
  jobId: number
  jobCode: string
  printerId: number
  printerName: string
  amsSlotIndex: number
  deltaE: number
  score: number
  reason: string
}

/**
 * 2D Shelf-Bin Packer: merges compatible orders (same material, nozzle, and perceptual color ΔE <= 16)
 * into multi-part build plates up to maxBedMm (default 250x250 safe envelope for Bambu CoreXY).
 */
export function batchOrdersIntoPlates(
  orders: BatchableOrder[],
  maxBedX = 250,
  maxBedY = 250,
  partMarginMm = 6,
): PlannedPlateBatch[] {
  if (orders.length === 0) return []

  // Group compatible orders by material + nozzle + close CIELAB color (ΔE <= 16)
  const groups: BatchableOrder[][] = []
  for (const order of orders) {
    const targetGroup = groups.find((grp) => {
      const seed = grp[0]
      return (
        seed.material.toUpperCase() === order.material.toUpperCase() &&
        Math.abs(seed.nozzleMm - order.nozzleMm) <= 0.01 &&
        calculateDeltaE(seed.colorHex, order.colorHex) <= 16
      )
    })
    if (targetGroup) {
      targetGroup.push(order)
    } else {
      groups.push([order])
    }
  }

  const plates: PlannedPlateBatch[] = []

  for (const group of groups) {
    // Expand individual part instances, largest footprint first (Best-Fit Decreasing shelf packing)
    type PartUnit = {
      order: BatchableOrder
      w: number
      d: number
    }
    const units: PartUnit[] = []
    for (const order of group) {
      const count = Math.max(1, Math.min(200, order.quantity))
      for (let i = 0; i < count; i++) {
        units.push({
          order,
          w: Math.max(10, order.partWidthMm) + partMarginMm,
          d: Math.max(10, order.partDepthMm) + partMarginMm,
        })
      }
    }
    units.sort((a, b) => b.w * b.d - a.w * a.d)

    interface ShelfPlate {
      shelves: Array<{ y: number; height: number; xCursor: number }>
      usedWidth: number
      usedDepth: number
      areaUsed: number
      parts: PartUnit[]
    }

    const openPlates: ShelfPlate[] = []

    const tryPlace = (plate: ShelfPlate, unit: PartUnit): boolean => {
      // Try existing shelves first
      for (const shelf of plate.shelves) {
        if (unit.d <= shelf.height && shelf.xCursor + unit.w <= maxBedX) {
          shelf.xCursor += unit.w
          plate.usedWidth = Math.max(plate.usedWidth, shelf.xCursor)
          plate.areaUsed += unit.w * unit.d
          plate.parts.push(unit)
          return true
        }
      }
      // Open a new shelf if vertical room allows
      const nextY = plate.shelves.reduce((sum, s) => sum + s.height, 0)
      if (nextY + unit.d <= maxBedY && unit.w <= maxBedX) {
        plate.shelves.push({ y: nextY, height: unit.d, xCursor: unit.w })
        plate.usedWidth = Math.max(plate.usedWidth, unit.w)
        plate.usedDepth = nextY + unit.d
        plate.areaUsed += unit.w * unit.d
        plate.parts.push(unit)
        return true
      }
      return false
    }

    for (const unit of units) {
      let placed = false
      for (const plate of openPlates) {
        if (tryPlace(plate, unit)) {
          placed = true
          break
        }
      }
      if (!placed) {
        const fresh: ShelfPlate = {
          shelves: [],
          usedWidth: 0,
          usedDepth: 0,
          areaUsed: 0,
          parts: [],
        }
        // Oversized single part gets its own plate with exact required bed footprint
        if (!tryPlace(fresh, unit)) {
          fresh.usedWidth = unit.w
          fresh.usedDepth = unit.d
          fresh.areaUsed = unit.w * unit.d
          fresh.parts.push(unit)
        }
        openPlates.push(fresh)
      }
    }

    openPlates.forEach((plate, idx) => {
      const orderIds = Array.from(new Set(plate.parts.map((p) => p.order.id)))
      const codes = Array.from(new Set(plate.parts.map((p) => p.order.orderCode)))
      const lead = plate.parts[0].order

      // Batching saves ~65% of per-unit purge/warm-up overhead across shared plate parts
      const netGrams = plate.parts.reduce((s, p) => s + p.order.gramsPerUnit, 0)
      const purgeGrams =
        lead.purgeGramsPerUnit +
        plate.parts.slice(1).reduce((s, p) => s + p.order.purgeGramsPerUnit * 0.35, 0)

      // Shared heating + travel efficiency cuts multi-part print time by ~12%
      const rawMinutes = plate.parts.reduce((s, p) => s + p.order.minutesPerUnit, 0)
      const batchFactor = plate.parts.length > 1 ? 0.88 : 1.0
      const estimatedMinutes = Math.max(15, Math.round(rawMinutes * batchFactor))

      const earliestDue = plate.parts
        .map((p) => p.order.dueAt)
        .sort((a, b) => Date.parse(a) - Date.parse(b))[0]
      const highestPriority = Math.max(...plate.parts.map((p) => p.order.priority))
      const bedArea = Math.max(1, Math.max(maxBedX, plate.usedWidth) * Math.max(maxBedY, plate.usedDepth))
      const utilizationPct = Math.min(99, Math.round((plate.areaUsed / bedArea) * 1000) / 10)

      plates.push({
        orderIds,
        batchName:
          codes.length === 1
            ? `${lead.productName} ×${plate.parts.length} (Plate ${idx + 1})`
            : `Batched Plate (${codes.join(" + ")}) ×${plate.parts.length}`,
        material: lead.material,
        colorHex: lead.colorHex,
        colorName: lead.colorName,
        nozzleMm: lead.nozzleMm,
        requiredBedX: Math.round(plate.usedWidth),
        requiredBedY: Math.round(plate.usedDepth),
        partCount: plate.parts.length,
        plateUtilizationPct: utilizationPct,
        totalGrams: Math.round((netGrams + purgeGrams) * 10) / 10,
        estimatedMinutes,
        priority: highestPriority,
        dueAt: earliestDue,
      })
    })
  }

  return plates
}

/**
 * Multi-objective job dispatch score:
 * S_j = 30 * priority + 120 / max(1, hoursToDeadline) + 2.5 * waitHours - setupPenalty
 */
export function computeDispatchScore(
  job: Pick<QueuedJobCandidate, "priority" | "dueAt" | "createdAt">,
  setupPenalty: number,
  nowMs = Date.now(),
): number {
  const hoursToDeadline = Math.max(1, (Date.parse(job.dueAt) - nowMs) / 3600_000)
  const waitHours = Math.max(0, (nowMs - Date.parse(job.createdAt)) / 3600_000)
  const score = 30 * job.priority + 120 / hoursToDeadline + 2.5 * waitHours - setupPenalty
  return Math.round(score * 100) / 100
}

/**
 * Greedily assigns the highest-scoring compatible queued jobs to all currently idle printers.
 */
export function planAutoDispatch(
  printers: PrinterMatchCandidate[],
  queuedJobs: QueuedJobCandidate[],
  nowMs = Date.now(),
): {
  assignments: DispatchDecision[]
  unmatchedReasons: Record<number, string>
} {
  const idlePrinters = printers.filter((p) => p.status === "idle")
  const remainingJobs = [...queuedJobs]
  const assignments: DispatchDecision[] = []
  const unmatchedReasons: Record<number, string> = {}

  for (const printer of idlePrinters) {
    let bestDecision: DispatchDecision | null = null
    let bestJobIdx = -1

    for (let i = 0; i < remainingJobs.length; i++) {
      const job = remainingJobs[i]
      const match = evaluatePrinterForJob(printer, job)
      if (!match.compatible || match.amsSlotIndex === null) {
        if (!unmatchedReasons[job.id]) {
          unmatchedReasons[job.id] = `${printer.name}: ${match.reason}`
        }
        continue
      }

      const score = computeDispatchScore(job, match.setupPenalty, nowMs)
      if (!bestDecision || score > bestDecision.score) {
        bestDecision = {
          jobId: job.id,
          jobCode: job.jobCode,
          printerId: printer.id,
          printerName: printer.name,
          amsSlotIndex: match.amsSlotIndex,
          deltaE: match.deltaE,
          score,
          reason: match.reason,
        }
        bestJobIdx = i
      }
    }

    if (bestDecision && bestJobIdx >= 0) {
      assignments.push(bestDecision)
      delete unmatchedReasons[bestDecision.jobId]
      remainingJobs.splice(bestJobIdx, 1)
    }
  }

  for (const job of remainingJobs) {
    if (!unmatchedReasons[job.id]) {
      unmatchedReasons[job.id] =
        idlePrinters.length === 0
          ? "All printers busy — waiting for next available slot"
          : `Waiting for ${job.material} (${job.colorHex}) + ${job.nozzleMm}mm nozzle`
    }
  }

  return { assignments, unmatchedReasons }
}
