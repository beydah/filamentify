import * as React from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import {
  ArrowRight,
  Calculator,
  DollarSign,
  Layers,
  Percent,
  ShoppingBag,
  Sparkles,
  Zap,
} from "lucide-react"
import { createOrder, fetchPricingProfiles } from "@/lib/farm-api"
import { calculateLocalFarmPricing, formatMinutes } from "@/lib/farm-pricing-local.mjs"
import type { FarmPricingInput, PricingProfile } from "@/lib/farm-types"
import { Button } from "@/ui/controls/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/ui/controls/card"
import { Input } from "@/ui/controls/input"
import { Label } from "@/ui/controls/label"
import { cn } from "@/lib/utils"

const DEFAULT_INPUT: FarmPricingInput = {
  modelGrams: 72,
  purgeGrams: 9,
  spoolPrice: 24,
  spoolWeightGrams: 1000,
  printMinutes: 115,
  printerWatts: 150,
  electricityKwhRate: 0.18,
  printerCost: 1199,
  printerLifespanHours: 3000,
  laborMinutes: 8,
  laborHourlyRate: 22,
  failureRatePct: 8,
  marketplaceFeePct: 12,
  targetMarginPct: 48,
  quantity: 1,
}

const QTY_PRESETS = [
  { qty: 1, label: "1 pc" },
  { qty: 5, label: "5 pcs (-6%)" },
  { qty: 15, label: "15 pcs (-12%)" },
  { qty: 50, label: "50 pcs (-18%)" },
]

export default function StatsPage() {
  const { t } = useTranslation()
  const [profiles, setProfiles] = React.useState<PricingProfile[]>([])
  const [activeProfileId, setActiveProfileId] = React.useState<number | null>(null)
  const [input, setInput] = React.useState<FarmPricingInput>(DEFAULT_INPUT)

  const [quoteCustomer, setQuoteCustomer] = React.useState("Etsy Walk-in")
  const [quoteProduct, setQuoteProduct] = React.useState("Custom Desk Organizer")
  const [quoteChannel, setQuoteChannel] = React.useState("Etsy")
  const [quoteMaterial, setQuoteMaterial] = React.useState("PLA")
  const [quoteColorHex, setQuoteColorHex] = React.useState("#111827")
  const [quoteColorName, setQuoteColorName] = React.useState("Matte Black")
  const [creatingOrder, setCreatingOrder] = React.useState(false)

  React.useEffect(() => {
    let active = true
    void fetchPricingProfiles()
      .then((rows) => {
        if (!active) return
        setProfiles(rows)
        const def = rows.find((p) => p.IsDefault === 1) ?? rows[0]
        if (def) setActiveProfileId(def.ID)
      })
      .catch(() => {
        // Offline / local mode still computes deterministically
      })
    return () => {
      active = false
    }
  }, [])

  const breakdown = React.useMemo(() => calculateLocalFarmPricing(input), [input])

  function updateField<K extends keyof FarmPricingInput>(key: K, raw: string) {
    const val = Number(raw)
    setInput((prev) => ({ ...prev, [key]: Number.isFinite(val) ? val : 0 }))
  }

  function applyProfile(profile: PricingProfile) {
    setActiveProfileId(profile.ID)
    setInput((prev) => ({
      ...prev,
      electricityKwhRate: profile.ElectricityKwhRate,
      printerWatts: profile.PrinterWatts,
      printerCost: profile.PrinterCost,
      printerLifespanHours: profile.PrinterLifespanHours,
      laborHourlyRate: profile.LaborHourlyRate,
      laborMinutes: profile.PrepMinutes,
      failureRatePct: profile.FailureRatePct,
      marketplaceFeePct: profile.MarketplaceFeePct,
      targetMarginPct: profile.TargetMarginPct,
      purgeGrams: Math.round(prev.modelGrams * (profile.PurgeWastePct / 100)),
    }))
    toast.success(`Applied preset: ${profile.Name}`)
  }

  async function handleCreateOrderFromQuote() {
    setCreatingOrder(true)
    try {
      const created = await createOrder({
        CustomerName: quoteCustomer.trim() || "Quoted Customer",
        Channel: quoteChannel,
        ProductName: quoteProduct.trim() || "Quoted 3D Print",
        Material: quoteMaterial,
        ColorHex: quoteColorHex,
        ColorName: quoteColorName.trim() || "Custom",
        Quantity: input.quantity,
        PartWidthMm: 95,
        PartDepthMm: 95,
        PartHeightMm: 60,
        GramsPerUnit: input.modelGrams,
        PurgeGramsPerUnit: input.purgeGrams,
        MinutesPerUnit: input.printMinutes,
        NozzleMm: 0.4,
        Priority: input.quantity >= 10 ? 3 : 2,
        UnitPrice: breakdown.perUnit.suggestedPrice,
        EstimatedCost: breakdown.perUnit.riskAdjustedCost,
      })
      toast.success(`Created ${created.OrderCode} ($${created.TotalPrice.toFixed(2)}) — ready in Orders & Queue!`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create order from quote")
    } finally {
      setCreatingOrder(false)
    }
  }

  const unitTotal = Math.max(0.01, breakdown.perUnit.suggestedPrice)
  const segments = [
    {
      label: "Material + Purge",
      value: breakdown.perUnit.materialNetCost + breakdown.perUnit.purgeWasteCost,
      color: "bg-sky-500",
    },
    {
      label: "Power + Machine",
      value: breakdown.perUnit.electricityCost + breakdown.perUnit.depreciationCost,
      color: "bg-indigo-500",
    },
    {
      label: "Bench Labor",
      value: breakdown.perUnit.laborCost,
      color: "bg-amber-500",
    },
    {
      label: "Failure Buffer",
      value: breakdown.perUnit.failureBufferCost,
      color: "bg-orange-500",
    },
    {
      label: "Marketplace Fees",
      value: breakdown.perUnit.marketplaceFeeCost,
      color: "bg-rose-500",
    },
    {
      label: "Net Profit",
      value: breakdown.perUnit.netProfit,
      color: "bg-emerald-500",
    },
  ]

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-3 md:p-6 md:pt-4">
      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("nav.stats")}</h1>
          <p className="text-sm text-muted-foreground">
            Industrial 3D print farm pricing calculator with AMS purge waste, depreciation, failure buffer, grossed-up fees &amp; batch tiers.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/orders">
            View Orders &amp; Queue
            <ArrowRight className="ml-1.5 size-3.5" />
          </Link>
        </Button>
      </div>

      {/* Preset Profiles Strip */}
      {profiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Farm Presets:</span>
          {profiles.map((profile) => (
            <button
              key={profile.ID}
              type="button"
              onClick={() => applyProfile(profile)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                activeProfileId === profile.ID
                  ? "border-emerald-500 bg-emerald-500/15 text-emerald-500"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {profile.Name}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Inputs */}
        <div className="space-y-4 lg:col-span-7">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Layers className="size-4 text-sky-400" />
                Filament, AMS Purge &amp; Batch Quantity
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="p-grams">Model (g)</Label>
                  <Input
                    id="p-grams"
                    type="number"
                    min={1}
                    value={input.modelGrams}
                    onChange={(e) => updateField("modelGrams", e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="p-purge">AMS Purge (g)</Label>
                  <Input
                    id="p-purge"
                    type="number"
                    min={0}
                    value={input.purgeGrams}
                    onChange={(e) => updateField("purgeGrams", e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="p-spool-price">Spool Price ($)</Label>
                  <Input
                    id="p-spool-price"
                    type="number"
                    step="0.5"
                    value={input.spoolPrice}
                    onChange={(e) => updateField("spoolPrice", e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="p-qty">Quantity</Label>
                  <Input
                    id="p-qty"
                    type="number"
                    min={1}
                    max={5000}
                    value={input.quantity}
                    onChange={(e) => updateField("quantity", e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">Batch Tier:</span>
                {QTY_PRESETS.map((tier) => (
                  <button
                    key={tier.qty}
                    type="button"
                    onClick={() => setInput((prev) => ({ ...prev, quantity: tier.qty }))}
                    className={cn(
                      "rounded-md border px-2.5 py-1 font-mono text-xs transition-colors",
                      input.quantity === tier.qty
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {tier.label}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Zap className="size-4 text-amber-400" />
                Machine Energy &amp; Depreciation
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="space-y-1">
                <Label htmlFor="p-min">Print (min)</Label>
                <Input
                  id="p-min"
                  type="number"
                  min={5}
                  value={input.printMinutes}
                  onChange={(e) => updateField("printMinutes", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="p-watts">Power (W)</Label>
                <Input
                  id="p-watts"
                  type="number"
                  value={input.printerWatts}
                  onChange={(e) => updateField("printerWatts", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="p-kwh">$/kWh</Label>
                <Input
                  id="p-kwh"
                  type="number"
                  step="0.01"
                  value={input.electricityKwhRate}
                  onChange={(e) => updateField("electricityKwhRate", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="p-cost">Printer ($)</Label>
                <Input
                  id="p-cost"
                  type="number"
                  value={input.printerCost}
                  onChange={(e) => updateField("printerCost", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="p-life">Life (hrs)</Label>
                <Input
                  id="p-life"
                  type="number"
                  value={input.printerLifespanHours}
                  onChange={(e) => updateField("printerLifespanHours", e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Percent className="size-4 text-emerald-400" />
                Labor, Risk Buffer, Marketplace Fees &amp; Margin
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="space-y-1">
                <Label htmlFor="p-lmin">Labor (min)</Label>
                <Input
                  id="p-lmin"
                  type="number"
                  value={input.laborMinutes}
                  onChange={(e) => updateField("laborMinutes", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="p-lrate">Labor ($/h)</Label>
                <Input
                  id="p-lrate"
                  type="number"
                  value={input.laborHourlyRate}
                  onChange={(e) => updateField("laborHourlyRate", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="p-fail">Fail (%)</Label>
                <Input
                  id="p-fail"
                  type="number"
                  value={input.failureRatePct}
                  onChange={(e) => updateField("failureRatePct", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="p-fee">Fee (%)</Label>
                <Input
                  id="p-fee"
                  type="number"
                  value={input.marketplaceFeePct}
                  onChange={(e) => updateField("marketplaceFeePct", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="p-margin">Margin (%)</Label>
                <Input
                  id="p-margin"
                  type="number"
                  value={input.targetMarginPct}
                  onChange={(e) => updateField("targetMarginPct", e.target.value)}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Breakdown + 1-Click Order Creation */}
        <div className="space-y-4 lg:col-span-5">
          <Card className="border-emerald-500/40 bg-gradient-to-b from-emerald-500/5 to-card">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardDescription className="flex items-center gap-1.5 font-medium text-emerald-500">
                  <Calculator className="size-3.5" />
                  Recommended Unit Price
                </CardDescription>
                {breakdown.batchDiscountPct > 0 && (
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-500">
                    -{breakdown.batchDiscountPct}% Batch Tier
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="font-mono text-4xl font-bold tracking-tight tabular-nums">
                  ${breakdown.perUnit.suggestedPrice.toFixed(2)}
                </span>
                <span className="font-mono text-sm font-medium text-emerald-500">
                  +${breakdown.perUnit.netProfit.toFixed(2)} net ({breakdown.perUnit.effectiveMarginPct.toFixed(1)}%)
                </span>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Stacked Composition Bar */}
              <div>
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                  {segments.map((seg) => (
                    <div
                      key={seg.label}
                      className={cn("h-full transition-all duration-300", seg.color)}
                      style={{ width: `${Math.max(0, (seg.value / unitTotal) * 100)}%` }}
                      title={`${seg.label}: $${seg.value.toFixed(2)}`}
                    />
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  {segments.map((seg) => (
                    <div key={seg.label} className="flex items-center justify-between rounded-md bg-background/60 px-2.5 py-1.5">
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className={cn("size-2 rounded-full", seg.color)} />
                        {seg.label}
                      </span>
                      <span className="font-mono font-semibold tabular-nums">${seg.value.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Batch Totals */}
              <div className="rounded-lg border bg-background/70 p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1.5">
                    <DollarSign className="size-3.5 text-emerald-500" />
                    Batch Summary ({breakdown.quantity} unit{breakdown.quantity > 1 ? "s" : ""})
                  </span>
                  <span className="font-mono text-muted-foreground">
                    {breakdown.batch.totalGrams}g · {formatMinutes(breakdown.batch.totalPrintMinutes)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded bg-muted/50 p-2">
                    <div className="text-[10px] uppercase text-muted-foreground">Risk Cost</div>
                    <div className="font-mono text-sm font-bold">${breakdown.batch.totalCost.toFixed(2)}</div>
                  </div>
                  <div className="rounded bg-muted/50 p-2">
                    <div className="text-[10px] uppercase text-muted-foreground">Revenue</div>
                    <div className="font-mono text-sm font-bold">${breakdown.batch.totalRevenue.toFixed(2)}</div>
                  </div>
                  <div className="rounded bg-emerald-500/10 p-2">
                    <div className="text-[10px] uppercase text-emerald-500">Net Profit</div>
                    <div className="font-mono text-sm font-bold text-emerald-500">
                      ${breakdown.batch.totalProfit.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 1-Click Create Order from Quote */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <ShoppingBag className="size-4 text-primary" />
                {t("farm.create_order_from_quote")}
              </CardTitle>
              <CardDescription>
                Lock this calculated price and push directly into the Order Intake &amp; Plate Batcher.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label htmlFor="q-cust">Customer</Label>
                  <Input id="q-cust" value={quoteCustomer} onChange={(e) => setQuoteCustomer(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="q-chan">Channel</Label>
                  <select
                    id="q-chan"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                    value={quoteChannel}
                    onChange={(e) => setQuoteChannel(e.target.value)}
                  >
                    {["Etsy", "Shopify", "Direct", "B2B"].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="q-prod">Product Name</Label>
                <Input id="q-prod" value={quoteProduct} onChange={(e) => setQuoteProduct(e.target.value)} />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <Label htmlFor="q-mat">Material</Label>
                  <select
                    id="q-mat"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                    value={quoteMaterial}
                    onChange={(e) => setQuoteMaterial(e.target.value)}
                  >
                    {["PLA", "PLA+", "PETG", "ABS", "TPU"].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="q-hex">Color</Label>
                  <input
                    id="q-hex"
                    type="color"
                    value={quoteColorHex}
                    onChange={(e) => setQuoteColorHex(e.target.value)}
                    className="h-9 w-full cursor-pointer rounded-md border bg-transparent p-1"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="q-cname">Shade</Label>
                  <Input id="q-cname" value={quoteColorName} onChange={(e) => setQuoteColorName(e.target.value)} />
                </div>
              </div>

              <Button
                type="button"
                className="w-full bg-emerald-600 text-white hover:bg-emerald-500"
                disabled={creatingOrder}
                onClick={() => void handleCreateOrderFromQuote()}
              >
                <Sparkles className="mr-1.5 size-4" />
                {creatingOrder
                  ? t("common.saving")
                  : `Create Order ($${breakdown.batch.totalRevenue.toFixed(2)})`}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
