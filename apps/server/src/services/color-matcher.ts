/**
 * Perceptual CIELAB (L*a*b*) color distance (ΔE) and Bambu AMS / spool slot matching engine.
 * Inspired by Printago & Bambu Farm Manager dynamic material-to-printer routing.
 */

export interface AmsTray {
  slot: number
  material: string
  colorHex: string
  colorName: string
  remainPercent: number
  active?: boolean
}

export interface PrinterMatchCandidate {
  id: number
  name: string
  status: string
  nozzleMm: number
  bedX: number
  bedY: number
  amsTrays: AmsTray[]
}

export interface JobMatchRequirement {
  material: string
  colorHex: string
  nozzleMm: number
  requiredBedX: number
  requiredBedY: number
  totalGrams: number
}

export interface PrinterMatchResult {
  compatible: boolean
  printerId: number
  printerName: string
  amsSlotIndex: number | null
  deltaE: number
  setupPenalty: number
  reason: string
}

function normalizeHex(hex: string): string {
  const clean = hex.trim().replace(/^#/, "")
  if (clean.length === 8) {
    return clean.slice(0, 6).toLowerCase() // Strip Bambu RGBA alpha suffix (e.g. FF8000FF)
  }
  if (clean.length === 3) {
    return clean
      .split("")
      .map((c) => c + c)
      .join("")
      .toLowerCase()
  }
  return /^[0-9a-f]{6}$/i.test(clean) ? clean.toLowerCase() : "18181b"
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = normalizeHex(hex)
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ]
}

export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const srgb = [r, g, b].map((c) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })

  // Observer = 2°, Illuminant = D65
  const x = (srgb[0] * 0.4124564 + srgb[1] * 0.3575761 + srgb[2] * 0.1804375) / 0.95047
  const y = (srgb[0] * 0.2126729 + srgb[1] * 0.7151522 + srgb[2] * 0.072175) / 1.0
  const z = (srgb[0] * 0.0193339 + srgb[1] * 0.119192 + srgb[2] * 0.9503041) / 1.08883

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const fx = f(x)
  const fy = f(y)
  const fz = f(z)

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

/**
 * Perceptual color distance ΔE in CIELAB space (0 = identical, <=12 = close shade, >25 = distinct color).
 */
export function calculateDeltaE(hexA: string, hexB: string): number {
  const [r1, g1, b1] = hexToRgb(hexA)
  const [r2, g2, b2] = hexToRgb(hexB)
  const [l1, a1, b1Lab] = rgbToLab(r1, g1, b1)
  const [l2, a2, b2Lab] = rgbToLab(r2, g2, b2)

  const dist = Math.hypot(l1 - l2, a1 - a2, b1Lab - b2Lab)
  return Math.round(dist * 100) / 100
}

export function evaluatePrinterForJob(
  printer: PrinterMatchCandidate,
  job: JobMatchRequirement,
  maxDeltaE = 24,
): PrinterMatchResult {
  if (printer.status !== "idle") {
    return {
      compatible: false,
      printerId: printer.id,
      printerName: printer.name,
      amsSlotIndex: null,
      deltaE: 999,
      setupPenalty: 100,
      reason: `Printer is currently ${printer.status}`,
    }
  }

  if (Math.abs(printer.nozzleMm - job.nozzleMm) > 0.01) {
    return {
      compatible: false,
      printerId: printer.id,
      printerName: printer.name,
      amsSlotIndex: null,
      deltaE: 999,
      setupPenalty: 100,
      reason: `Nozzle mismatch (${printer.nozzleMm}mm vs required ${job.nozzleMm}mm)`,
    }
  }

  if (printer.bedX < job.requiredBedX || printer.bedY < job.requiredBedY) {
    return {
      compatible: false,
      printerId: printer.id,
      printerName: printer.name,
      amsSlotIndex: null,
      deltaE: 999,
      setupPenalty: 100,
      reason: `Plate ${Math.round(job.requiredBedX)}×${Math.round(job.requiredBedY)}mm exceeds bed ${printer.bedX}×${printer.bedY}mm`,
    }
  }

  const targetMat = job.material.trim().toUpperCase()
  const requiredSpoolPct = Math.min(95, (job.totalGrams / 1000) * 100)

  const materialTrays = printer.amsTrays.filter(
    (tray) => tray.material.trim().toUpperCase() === targetMat && tray.remainPercent >= Math.max(5, requiredSpoolPct),
  )

  if (materialTrays.length === 0) {
    return {
      compatible: false,
      printerId: printer.id,
      printerName: printer.name,
      amsSlotIndex: null,
      deltaE: 999,
      setupPenalty: 100,
      reason: `No AMS slot with sufficient ${targetMat} (>= ${Math.round(job.totalGrams)}g)`,
    }
  }

  let bestTray = materialTrays[0]
  let bestDelta = calculateDeltaE(job.colorHex, bestTray.colorHex)

  for (const tray of materialTrays.slice(1)) {
    const d = calculateDeltaE(job.colorHex, tray.colorHex)
    if (d < bestDelta) {
      bestDelta = d
      bestTray = tray
    }
  }

  if (bestDelta > maxDeltaE) {
    return {
      compatible: false,
      printerId: printer.id,
      printerName: printer.name,
      amsSlotIndex: null,
      deltaE: bestDelta,
      setupPenalty: 80,
      reason: `Color mismatch on ${targetMat} (closest ΔE ${bestDelta} > ${maxDeltaE})`,
    }
  }

  const setupPenalty = bestDelta <= 8 ? 0 : 12
  return {
    compatible: true,
    printerId: printer.id,
    printerName: printer.name,
    amsSlotIndex: bestTray.slot,
    deltaE: bestDelta,
    setupPenalty,
    reason:
      bestDelta <= 8
        ? `Exact AMS Slot A${bestTray.slot + 1} (${bestTray.colorName}, ΔE ${bestDelta})`
        : `Perceptual AMS Slot A${bestTray.slot + 1} (${bestTray.colorName}, ΔE ${bestDelta})`,
  }
}
