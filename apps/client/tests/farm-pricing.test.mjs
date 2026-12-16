import assert from "node:assert/strict"
import { calculateLocalFarmPricing, formatMinutes } from "../src/lib/farm-pricing-local.mjs"

const single = calculateLocalFarmPricing({
  modelGrams: 100,
  purgeGrams: 20,
  spoolPrice: 24,
  spoolWeightGrams: 1000,
  printMinutes: 180,
  printerWatts: 140,
  electricityKwhRate: 0.18,
  printerCost: 1199,
  printerLifespanHours: 3000,
  laborMinutes: 8,
  laborHourlyRate: 22,
  failureRatePct: 8,
  marketplaceFeePct: 12,
  targetMarginPct: 45,
  quantity: 1,
})

const batch20 = calculateLocalFarmPricing({
  modelGrams: 100,
  purgeGrams: 20,
  spoolPrice: 24,
  spoolWeightGrams: 1000,
  printMinutes: 180,
  printerWatts: 140,
  electricityKwhRate: 0.18,
  printerCost: 1199,
  printerLifespanHours: 3000,
  laborMinutes: 8,
  laborHourlyRate: 22,
  failureRatePct: 8,
  marketplaceFeePct: 12,
  targetMarginPct: 45,
  quantity: 20,
})

assert.equal(single.batchDiscountPct, 0)
assert.equal(batch20.batchDiscountPct, 12)
assert.ok(single.perUnit.suggestedPrice > single.perUnit.riskAdjustedCost)
assert.ok(batch20.perUnit.suggestedPrice < single.perUnit.suggestedPrice)
assert.ok(batch20.batch.totalProfit > 0)
assert.equal(formatMinutes(195), "3h 15m")
console.log("ok - farm pricing engine calculates costs, fees, margins, and volume tiers")
