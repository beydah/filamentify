/**
 * Industrial 3D Print Farm Cost & Profit Margin Calculator.
 * Accounts for net filament, AMS purge/support waste, electricity (kWh),
 * printer depreciation/wear, active bench labor, failure buffer, marketplace fees, and batch tiers.
 */

export interface FarmPricingInput {
  modelGrams: number
  purgeGrams?: number
  purgeWastePct?: number
  spoolPrice: number
  spoolWeightGrams?: number
  printMinutes: number
  printerWatts?: number
  electricityKwhRate?: number
  printerCost?: number
  printerLifespanHours?: number
  hourlyDepreciationOverride?: number
  laborMinutes?: number
  laborHourlyRate?: number
  failureRatePct?: number
  marketplaceFeePct?: number
  targetMarginPct?: number
  quantity?: number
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

const r2 = (n: number) => Math.round(n * 100) / 100

export function calculateFarmPricing(input: FarmPricingInput): FarmPricingBreakdown {
  const quantity = Math.max(1, Math.min(5000, Math.round(input.quantity ?? 1)))
  const modelGrams = Math.max(0.5, input.modelGrams)
  const spoolWeightGrams = Math.max(100, input.spoolWeightGrams ?? 1000)
  const spoolPrice = Math.max(1, input.spoolPrice)
  const pricePerGram = spoolPrice / spoolWeightGrams

  const purgeGrams =
    input.purgeGrams !== undefined
      ? Math.max(0, input.purgeGrams)
      : modelGrams * (Math.max(0, input.purgeWastePct ?? 15) / 100)

  const printHours = Math.max(0.05, input.printMinutes / 60)
  const printerWatts = Math.max(20, input.printerWatts ?? 140)
  const kwhRate = Math.max(0, input.electricityKwhRate ?? 0.18)

  const hourlyDepreciation =
    input.hourlyDepreciationOverride !== undefined && input.hourlyDepreciationOverride >= 0
      ? input.hourlyDepreciationOverride
      : Math.max(0, input.printerCost ?? 1199) / Math.max(200, input.printerLifespanHours ?? 3000)

  const laborMinutes = Math.max(0, input.laborMinutes ?? 8)
  const laborHourlyRate = Math.max(0, input.laborHourlyRate ?? 22)
  const failureRatePct = Math.max(0, Math.min(60, input.failureRatePct ?? 8))
  const marketplaceFeePct = Math.max(0, Math.min(45, input.marketplaceFeePct ?? 12))
  const targetMarginPct = Math.max(0, Math.min(500, input.targetMarginPct ?? 45))

  const materialNetCost = modelGrams * pricePerGram
  const purgeWasteCost = purgeGrams * pricePerGram
  const electricityCost = (printerWatts / 1000) * printHours * kwhRate
  const depreciationCost = hourlyDepreciation * printHours
  // Batching amortizes bench setup labor slightly for volume runs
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
      totalPrintMinutes: Math.round(input.printMinutes * quantity * (quantity > 1 ? 0.9 : 1)),
      totalCost: r2(riskAdjustedCost * quantity),
      totalMarketplaceFees: r2(marketplaceFeeCost * quantity),
      totalRevenue: r2(suggestedPrice * quantity),
      totalProfit: r2(netProfit * quantity),
    },
  }
}
