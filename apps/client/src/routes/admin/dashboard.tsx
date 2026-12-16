import * as React from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Cpu,
  DollarSign,
  Layers,
  Radio,
  Sparkles,
  TrendingUp,
} from "lucide-react"
import { useFarmStream } from "@/hooks/use-farm-stream"
import { autoDispatchQueue, sendPrinterCommand } from "@/lib/farm-api"
import { formatMinutes } from "@/lib/farm-pricing-local.mjs"
import { Button } from "@/ui/controls/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/ui/controls/card"
import { cn } from "@/lib/utils"

export default function DashboardPage() {
  const { t } = useTranslation()
  const { overview, loading, live, refresh } = useFarmStream()
  const [busyId, setBusyId] = React.useState<string | null>(null)

  const kpis = overview?.kpis
  const printers = React.useMemo(() => overview?.printers ?? [], [overview])
  const jobs = React.useMemo(() => overview?.jobs ?? [], [overview])

  const bedClearPrinters = React.useMemo(
    () => printers.filter((p) => p.Status === "bed_clear"),
    [printers],
  )
  const faultPrinters = React.useMemo(
    () => printers.filter((p) => p.Status === "error" || p.Status === "paused"),
    [printers],
  )
  const activeQueueJobs = React.useMemo(
    () => jobs.filter((j) => j.Status === "queued" || j.Status === "printing").slice(0, 6),
    [jobs],
  )

  async function handleClearBed(printerId: number, name: string) {
    setBusyId(`clear-${printerId}`)
    try {
      await sendPrinterCommand(printerId, "clear_bed")
      toast.success(`${name} bed cleared and returned to Idle pool`)
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to clear bed")
    } finally {
      setBusyId(null)
    }
  }

  async function handleQuickDispatch() {
    setBusyId("dispatch")
    try {
      const res = await autoDispatchQueue()
      if (res.dispatchedCount > 0) {
        toast.success(`Auto-dispatched ${res.dispatchedCount} plate(s) across the farm.`)
      } else {
        toast.info(`No idle printer matched (${res.waitingCount} job(s) waiting).`)
      }
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Auto-dispatch failed")
    } finally {
      setBusyId(null)
    }
  }

  const hasExceptions =
    bedClearPrinters.length > 0 || faultPrinters.length > 0 || (kpis?.lowStockFilaments ?? 0) > 0

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-3 md:p-6 md:pt-4">
      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">{t("nav.dashboard")}</h1>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                live
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-500",
              )}
            >
              <Radio className={cn("size-3", live && "animate-pulse")} />
              {live ? "Live Fleet Telemetry" : "Syncing"}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Management-by-exception overview of your 3D print farm, queue efficiency, and unit economics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/admin/stats">
              <Calculator className="mr-1.5 size-3.5" />
              Price a Quote
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            className="bg-emerald-600 text-white hover:bg-emerald-500"
            disabled={busyId !== null}
            onClick={() => void handleQuickDispatch()}
          >
            <Sparkles className="mr-1.5 size-3.5" />
            {busyId === "dispatch" ? "Dispatching..." : "Auto-Dispatch Queue"}
          </Button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Utilization</span>
              <Activity className="size-3.5 text-emerald-500" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums">
              {kpis?.utilizationPct ?? 0}%
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {kpis?.activePrinting ?? 0} / {kpis?.totalPrinters ?? 0} printing
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-2 border-l-sky-500">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Ready Nodes</span>
              <Cpu className="size-3.5 text-sky-500" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-sky-500">
              {kpis?.idlePrinters ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">Idle for dispatch</div>
          </CardContent>
        </Card>

        <Card className="border-l-2 border-l-violet-500">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Bed Clear</span>
              <CheckCircle2 className="size-3.5 text-violet-400" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-violet-400">
              {kpis?.bedClearNeeded ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">Ready to harvest</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Queued Plates</span>
              <Layers className="size-3.5 text-amber-400" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums">
              {kpis?.queuedJobs ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {kpis?.openOrders ?? 0} open order(s)
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Pipeline Rev.</span>
              <DollarSign className="size-3.5 text-muted-foreground" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums">
              ${(kpis?.totalRevenue ?? 0).toFixed(0)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">Active orders</div>
          </CardContent>
        </Card>

        <Card className="border-l-2 border-l-emerald-500">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Est. Profit</span>
              <TrendingUp className="size-3.5 text-emerald-500" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-500">
              ${(kpis?.totalProfit ?? 0).toFixed(0)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">After fees &amp; risk</div>
          </CardContent>
        </Card>
      </div>

      {/* Management-by-Exception Strip */}
      {hasExceptions && (
        <Card className="border-violet-500/40 bg-violet-500/5">
          <CardHeader className="pb-2.5">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle className="size-4 text-violet-400" />
              Operator Attention Required
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {bedClearPrinters.map((printer) => (
              <div
                key={printer.ID}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-500/30 bg-card/80 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold">{printer.Name}</span> finished{" "}
                  <span className="font-medium text-muted-foreground">{printer.CurrentTaskName || "job"}</span> — harvest parts and mark bed clear.
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 bg-violet-600 text-xs text-white hover:bg-violet-500"
                  disabled={busyId !== null}
                  onClick={() => void handleClearBed(printer.ID, printer.Name)}
                >
                  <CheckCircle2 className="mr-1.5 size-3" />
                  Clear Bed → Ready
                </Button>
              </div>
            ))}

            {faultPrinters.map((printer) => (
              <div
                key={printer.ID}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-card/80 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-rose-400">{printer.Name}</span> ({printer.Status}):{" "}
                  {printer.LastError || "Requires operator check"}
                </div>
                <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                  <Link to="/admin/machines">Inspect Printer</Link>
                </Button>
              </div>
            ))}

            {(kpis?.lowStockFilaments ?? 0) > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-card/80 px-3 py-2 text-xs">
                <div>
                  <span className="font-semibold text-amber-400">{kpis?.lowStockFilaments} filament spool(s)</span> are below 250g remaining.
                </div>
                <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                  <Link to="/admin/filament">Restock Filament</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Fleet Snapshot + Active Queue */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base">Live Fleet Status</CardTitle>
              <CardDescription>Real-time progress, temperatures &amp; loaded AMS slots.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm" className="text-xs">
              <Link to="/admin/machines">
                Open Farm
                <ArrowRight className="ml-1 size-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {loading && printers.length === 0 ? (
              <div className="h-44 animate-pulse rounded-lg bg-muted/40" />
            ) : (
              printers.map((printer) => (
                <div
                  key={printer.ID}
                  className={cn(
                    "flex flex-col gap-2 rounded-lg border border-l-4 p-3 sm:flex-row sm:items-center sm:justify-between",
                    printer.Status === "printing"
                      ? "border-l-emerald-500"
                      : printer.Status === "bed_clear"
                        ? "border-l-violet-500"
                        : printer.Status === "idle"
                          ? "border-l-sky-500"
                          : "border-l-amber-500",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">{printer.Name}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                        {printer.Model}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-xs text-muted-foreground">
                      {printer.CurrentTaskName || "Idle — ready for next plate"}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            printer.Status === "printing"
                              ? "bg-emerald-500"
                              : printer.Status === "bed_clear"
                                ? "bg-violet-500"
                                : "bg-sky-500",
                          )}
                          style={{ width: `${Math.min(100, Math.max(4, printer.Progress))}%` }}
                        />
                      </div>
                      <span className="font-mono text-[11px] font-semibold tabular-nums">
                        {Math.round(printer.Progress)}%
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {printer.NozzleTemp}°/{printer.BedTemp}°C
                    </div>
                    <div className="flex items-center gap-1">
                      {printer.amsTrays.slice(0, 4).map((tray) => (
                        <span
                          key={tray.slot}
                          title={`A${tray.slot + 1}: ${tray.material} ${tray.colorName} (${tray.remainPercent}%)`}
                          className={cn(
                            "size-3.5 rounded-full border border-white/25",
                            tray.active && "ring-2 ring-emerald-500 ring-offset-1 ring-offset-background",
                          )}
                          style={{ backgroundColor: tray.colorHex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base">Active Queue Snapshot</CardTitle>
              <CardDescription>Next plates ranked by priority &amp; ΔE AMS fit.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm" className="text-xs">
              <Link to="/admin/orders">
                Full Board
                <ArrowRight className="ml-1 size-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {activeQueueJobs.length === 0 ? (
              <div className="rounded-lg border border-dashed py-10 text-center text-xs text-muted-foreground">
                Queue is empty. Batch incoming orders to populate build plates.
              </div>
            ) : (
              activeQueueJobs.map((job) => (
                <div key={job.ID} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold">{job.BatchName}</span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold capitalize",
                        job.Status === "printing"
                          ? "bg-emerald-500/15 text-emerald-500"
                          : "bg-sky-500/15 text-sky-500",
                      )}
                    >
                      {job.Status}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="size-2.5 rounded-full border border-white/20"
                        style={{ backgroundColor: job.ColorHex }}
                      />
                      {job.Material} · {job.PartCount} pcs · {Math.round(job.PlateUtilizationPct)}% fill
                    </span>
                    <span className="font-mono">{formatMinutes(job.EstimatedMinutes)}</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
