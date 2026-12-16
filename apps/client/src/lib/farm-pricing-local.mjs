/**
 * Deterministic 3D Print Farm Cost & Margin Engine (mirrors server pricing-engine.ts).
 */

const r2 = (n) => Math.round(n * 100) / 100

export function calculateLocalFarmPricing(input) {
  const quantity = Math.max(1, Math.min(5000, Math.round(input.quantity ?? 1)))
  const modelGrams = Math.max(0.5, Number(input.modelGrams ?? 50))
  const spoolWeightGrams = Math.max(100, Number(input.spoolWeightGrams ?? 1000))
  const spoolPrice = Math.max(1, Number(input.spoolPrice ?? 24))
  const pricePerGram = spoolPrice / spoolWeightGrams

  const purgeGrams = Math.max(0, Number(input.purgeGrams ?? 0))
  const printHours = Math.max(0.05, Number(input.printMinutes ?? 60) / 60)
  const printerWatts = Math.max(20, Number(input.printerWatts ?? 140))
  const kwhRate = Math.max(0, Number(input.electricityKwhRate ?? 0.18))
  const hourlyDepreciation = Math.max(0, Number(input.printerCost ?? 1199)) / Math.max(200, Number(input.printerLifespanHours ?? 3000))

  const laborMinutes = Math.max(0, Number(input.laborMinutes ?? 8))
  const laborHourlyRate = Math.max(0, Number(input.laborHourlyRate ?? 22))
  const failureRatePct = Math.max(0, Math.min(60, Number(input.failureRatePct ?? 8)))
  const marketplaceFeePct = Math.max(0, Math.min(45, Number(input.marketplaceFeePct ?? 12)))
  const targetMarginPct = Math.max(0, Math.min(500, Number(input.targetMarginPct ?? 45)))

  const materialNetCost = modelGrams * pricePerGram
  const purgeWasteCost = purgeGrams * pricePerGram
  const electricityCost = (printerWatts / 1000) * printHours * kwhRate
  const depreciationCost = hourlyDepreciation * printHours
  const effectiveLaborMinutes = quantity >= 5 ? laborMinutes * 0.72 : laborMinutes
  const laborCost = (effectiveLaborMinutes / 60) * laborHourlyRate

  const baseCost = materialNetCost + purgeWasteCost + electricityCost + depreciationCost + laborCost
  const failureBufferCost = baseCost * (failureRatePct / 100)
  const riskAdjustedCost = baseCost + failureBufferCost

  const batchDiscountPct = quantity >= 50 ? 18 : quantity >= 15 ? 12 : quantity >= 5 ? 6 : 0
  const discountedMargin = Math.max(10, targetMarginPct * (1 - batchDiscountPct / 100))

  const netTargetBeforeFees = riskAdjustedCost * (1 + discountedMargin / 100)
  const feeDenominator = Math.max(0.1, 1 - marketplaceFeePct / 100)
  const suggestedPrice = netTargetBeforeFees / feeDenominator
  const marketplaceFeeCost = suggestedPrice * (marketplaceFeePct / 100)
  const netProfit = suggestedPrice - marketplaceFeeCost - riskAdjustedCost
  const effectiveMarginPct = suggestedPrice > 0 ? (netProfit / suggestedPrice) * 100 : 0

  return {
    quantity,
    batchDiscountPct,
    perUnit: {
      materialNetCost: r2(materialNetCost),
      purgeWasteCost: r2(purgeWasteCost),
      electricityCost: r2(electricityCost),
      depreciationCost: r2(depreciationCost),
      laborCost: r2(laborCost),
      baseCost: r2(baseCost),
      failureBufferCost: r2(failureBufferCost),
      riskAdjustedCost: r2(riskAdjustedCost),
      marketplaceFeeCost: r2(marketplaceFeeCost),
      suggestedPrice: r2(suggestedPrice),
      netProfit: r2(netProfit),
      effectiveMarginPct: r2(effectiveMarginPct),
    },
    batch: {
      totalGrams: r2((modelGrams + purgeGrams) * quantity),
      totalPrintMinutes: Math.round(Number(input.printMinutes ?? 60) * quantity * (quantity > 1 ? 0.9 : 1)),
      totalCost: r2(riskAdjustedCost * quantity),
      totalMarketplaceFees: r2(marketplaceFeeCost * quantity),
      totalRevenue: r2(suggestedPrice * quantity),
      totalProfit: r2(netProfit * quantity),
    },
  }
}

export function formatMinutes(mins) {
  const total = Math.max(0, Math.round(mins))
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}
