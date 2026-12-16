import * as React from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Cpu,
  Layers,
  Package,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react"
import { useFarmStream } from "@/hooks/use-farm-stream"
import {
  autoDispatchQueue,
  createOrder,
  deleteOrder,
  deleteQueueJob,
  enqueueOrder,
  optimizeQueuePlates,
  updateQueueJob,
} from "@/lib/farm-api"
import { formatMinutes } from "@/lib/farm-pricing-local.mjs"
import type { FarmOrder, PrintJob, PrinterItem } from "@/lib/farm-types"
import { Button } from "@/ui/controls/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/ui/controls/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/ui/controls/dialog"
import { Input } from "@/ui/controls/input"
import { Label } from "@/ui/controls/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/controls/table"
import { cn } from "@/lib/utils"

const KANBAN_COLUMNS: Array<{
  id: "queued" | "printing" | "bed_clear" | "completed"
  title: string
  dot: string
  statuses: PrintJob["Status"][]
}> = [
  { id: "queued", title: "Queued", dot: "bg-sky-500", statuses: ["queued"] },
  { id: "printing", title: "Printing", dot: "bg-emerald-500 animate-pulse", statuses: ["printing", "paused"] },
  { id: "bed_clear", title: "Bed Clear", dot: "bg-violet-500", statuses: ["bed_clear"] },
  { id: "completed", title: "Completed", dot: "bg-zinc-400", statuses: ["completed", "failed", "cancelled"] },
]

const CHANNELS = ["Etsy", "Shopify", "Direct", "B2B"]
const MATERIALS = ["PLA", "PLA+", "PETG", "ABS", "ASA", "TPU"]

export default function OrdersPage() {
  const { t } = useTranslation()
  const { overview, loading, live, refresh } = useFarmStream()
  const [working, setWorking] = React.useState<string | null>(null)
  const [newOrderOpen, setNewOrderOpen] = React.useState(false)
  const [savingOrder, setSavingOrder] = React.useState(false)

  const [customerName, setCustomerName] = React.useState("")
  const [channel, setChannel] = React.useState("Etsy")
  const [productName, setProductName] = React.useState("")
  const [material, setMaterial] = React.useState("PLA")
  const [colorHex, setColorHex] = React.useState("#111827")
  const [colorName, setColorName] = React.useState("Matte Black")
  const [quantity, setQuantity] = React.useState("2")
  const [partW, setPartW] = React.useState("90")
  const [partD, setPartD] = React.useState("90")
  const [partH, setPartH] = React.useState("65")
  const [grams, setGrams] = React.useState("65")
  const [purgeGrams, setPurgeGrams] = React.useState("6")
  const [minutes, setMinutes] = React.useState("75")
  const [nozzleMm, setNozzleMm] = React.useState("0.4")
  const [priority, setPriority] = React.useState("2")
  const [unitPrice, setUnitPrice] = React.useState("24.90")

  const orders = React.useMemo(() => overview?.orders ?? [], [overview])
  const jobs = React.useMemo(() => overview?.jobs ?? [], [overview])
  const printerMap = React.useMemo(() => {
    const map = new Map<number, PrinterItem>()
    for (const p of overview?.printers ?? []) map.set(p.ID, p)
    return map
  }, [overview])

  async function handleOptimize() {
    setWorking("optimize")
    try {
      const res = await optimizeQueuePlates(250, 250)
      toast.success(
        `Packed ${res.optimizedOrders} order(s) into ${res.platesCreated} plate(s) · Avg bed fill ${res.avgPlateUtilizationPct}%`,
      )
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Optimization failed")
    } finally {
      setWorking(null)
    }
  }

  async function handleAutoDispatch() {
    setWorking("dispatch")
    try {
      const res = await autoDispatchQueue()
      if (res.dispatchedCount > 0) {
        const first = res.assignments[0]
        toast.success(
          `Dispatched ${res.dispatchedCount} plate(s) — e.g. ${first.jobCode} → ${first.printerName} (A${first.amsSlotIndex + 1}, ΔE ${first.deltaE})`,
        )
      } else {
        toast.info(`0 plates dispatched (${res.waitingCount} waiting for idle printer or AMS match).`)
      }
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Auto-dispatch failed")
    } finally {
      setWorking(null)
    }
  }

  async function handleEnqueueOrder(order: FarmOrder) {
    setWorking(`enqueue-${order.ID}`)
    try {
      const res = await enqueueOrder(order.ID)
      toast.success(`${order.OrderCode} queued onto ${res.platesCreated} build plate(s).`)
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to enqueue order")
    } finally {
      setWorking(null)
    }
  }

  async function handleDeleteOrder(order: FarmOrder) {
    setWorking(`del-order-${order.ID}`)
    try {
      await deleteOrder(order.ID)
      toast.success(`Deleted ${order.OrderCode}`)
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete order")
    } finally {
      setWorking(null)
    }
  }

  async function handleAdjustPriority(job: PrintJob, delta: number) {
    const nextPriority = Math.min(5, Math.max(1, job.Priority + delta))
    if (nextPriority === job.Priority) return
    try {
      await updateQueueJob(job.ID, { priority: nextPriority })
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update priority")
    }
  }

  async function handleJobStatus(job: PrintJob, status: string) {
    try {
      await updateQueueJob(job.ID, { status })
      toast.success(`${job.JobCode} marked ${status}`)
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update job")
    }
  }

  async function handleDeleteJob(job: PrintJob) {
    try {
      await deleteQueueJob(job.ID)
      toast.success(`Removed ${job.JobCode}`)
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove job")
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault()
    if (!customerName.trim() || !productName.trim()) {
      toast.error("Customer and product name are required.")
      return
    }
    setSavingOrder(true)
    try {
      const created = await createOrder({
        CustomerName: customerName.trim(),
        Channel: channel,
        ProductName: productName.trim(),
        Material: material,
        ColorHex: colorHex,
        ColorName: colorName.trim() || "Custom",
        Quantity: Number(quantity) || 1,
        PartWidthMm: Number(partW) || 80,
        PartDepthMm: Number(partD) || 80,
        PartHeightMm: Number(partH) || 60,
        GramsPerUnit: Number(grams) || 50,
        PurgeGramsPerUnit: Number(purgeGrams) || 0,
        MinutesPerUnit: Number(minutes) || 60,
        NozzleMm: Number(nozzleMm) || 0.4,
        Priority: Number(priority) || 2,
        UnitPrice: Number(unitPrice) || 20,
      })
      toast.success(`Created ${created.OrderCode} for ${created.CustomerName}`)
      setNewOrderOpen(false)
      setCustomerName("")
      setProductName("")
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create order")
    } finally {
      setSavingOrder(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-3 md:p-6 md:pt-4">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">{t("nav.orders")}</h1>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                live
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-500",
              )}
            >
              <Radio className={cn("size-3", live && "animate-pulse")} />
              {live ? "Live Queue" : "Syncing"}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            2D shelf-bin plate batching, CIELAB ΔE AMS matching, and priority-weighted S_j auto-dispatch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={working !== null}
            onClick={() => void handleOptimize()}
          >
            <Wand2 className="mr-1.5 size-3.5 text-sky-400" />
            {working === "optimize" ? "Packing..." : t("farm.optimize_plates")}
          </Button>

          <Button
            type="button"
            size="sm"
            className="bg-emerald-600 text-white hover:bg-emerald-500"
            disabled={working !== null}
            onClick={() => void handleAutoDispatch()}
          >
            <Sparkles className="mr-1.5 size-3.5" />
            {working === "dispatch" ? "Dispatching..." : t("farm.auto_dispatch")}
          </Button>

          <Button type="button" size="sm" onClick={() => setNewOrderOpen(true)}>
            <Plus className="mr-1.5 size-4" />
            {t("farm.new_order")}
          </Button>

          <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => void refresh()}>
            <RefreshCw className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* 4-Column Kanban Print Queue */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {KANBAN_COLUMNS.map((col) => {
          const colJobs = jobs.filter((j) => col.statuses.includes(j.Status))
          return (
            <div key={col.id} className="flex flex-col rounded-xl border bg-card/50 p-3">
              <div className="mb-3 flex items-center justify-between px-1">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <span className={cn("size-2 rounded-full", col.dot)} />
                  <span>{col.title}</span>
                </div>
                <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                  {colJobs.length}
                </span>
              </div>

              <div className="flex flex-1 flex-col gap-2.5">
                {colJobs.length === 0 ? (
                  <div className="flex min-h-[110px] items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
                    No plates in {col.title.toLowerCase()}
                  </div>
                ) : (
                  colJobs.map((job) => {
                    const printer = job.PrinterId ? printerMap.get(job.PrinterId) : undefined
                    return (
                      <div
                        key={job.ID}
                        className="rounded-lg border bg-card p-3 shadow-sm transition-colors hover:border-foreground/25"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                                {job.JobCode}
                              </span>
                              <span
                                className={cn(
                                  "rounded px-1.5 py-0.5 font-mono text-[10px] font-bold",
                                  job.Priority >= 4
                                    ? "bg-rose-500/15 text-rose-400"
                                    : job.Priority === 3
                                      ? "bg-amber-500/15 text-amber-400"
                                      : "bg-muted text-muted-foreground",
                                )}
                              >
                                P{job.Priority}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs font-semibold text-foreground" title={job.BatchName}>
                              {job.BatchName}
                            </p>
                          </div>

                          <div className="flex items-center gap-0.5">
                            {job.Status === "queued" && (
                              <>
                                <button
                                  type="button"
                                  className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  title="Raise Priority"
                                  onClick={() => void handleAdjustPriority(job, 1)}
                                >
                                  <ArrowUp className="size-3" />
                                </button>
                                <button
                                  type="button"
                                  className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  title="Lower Priority"
                                  onClick={() => void handleAdjustPriority(job, -1)}
                                >
                                  <ArrowDown className="size-3" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-rose-500"
                              title="Delete Job"
                              onClick={() => void handleDeleteJob(job)}
                            >
                              <Trash2 className="size-3" />
                            </button>
                          </div>
                        </div>

                        {/* Spec Chips */}
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-medium">
                            <span
                              className="size-2.5 rounded-full border border-white/20"
                              style={{ backgroundColor: job.ColorHex }}
                            />
                            {job.Material} · {job.ColorName}
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                            Ø{job.NozzleMm}
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                            {job.PartCount} pcs
                          </span>
                        </div>

                        {/* 2D Bed Fill Bar */}
                        <div className="mt-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Layers className="size-3" />
                              Bed {job.RequiredBedX}×{job.RequiredBedY}mm
                            </span>
                            <span className="font-mono font-medium">
                              {Math.round(job.PlateUtilizationPct)}% fill · {formatMinutes(job.EstimatedMinutes)}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-sky-500"
                              style={{ width: `${Math.min(100, Math.max(8, job.PlateUtilizationPct))}%` }}
                            />
                          </div>
                        </div>

                        {/* Printer / Match Attribution */}
                        {(printer || job.MatchReason) && (
                          <div className="mt-2.5 rounded-md border bg-muted/30 px-2 py-1.5 text-[11px] text-muted-foreground">
                            {printer && (
                              <div className="flex items-center gap-1 font-medium text-foreground">
                                <Cpu className="size-3 text-emerald-500" />
                                <span className="truncate">{printer.Name}</span>
                                {job.AmsSlotIndex !== null && (
                                  <span className="ml-auto font-mono text-[10px] text-emerald-500">
                                    A{job.AmsSlotIndex + 1}
                                    {job.MatchDeltaE !== null ? ` · ΔE ${job.MatchDeltaE}` : ""}
                                  </span>
                                )}
                              </div>
                            )}
                            {job.MatchReason && (
                              <div className="mt-0.5 truncate text-[10px]" title={job.MatchReason}>
                                {job.MatchReason}
                              </div>
                            )}
                          </div>
                        )}

                        {job.Status === "bed_clear" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="mt-2.5 h-7 w-full text-xs"
                            onClick={() => void handleJobStatus(job, "completed")}
                          >
                            <CheckCircle2 className="mr-1.5 size-3 text-emerald-500" />
                            Mark Harvested
                          </Button>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Orders Intake Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Package className="size-4 text-primary" />
                Customer Orders ({orders.length})
              </CardTitle>
              <CardDescription>
                Orders from Etsy, Shopify, Direct &amp; B2B ready to batch or send directly into the print queue.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading && orders.length === 0 ? (
            <div className="h-32 animate-pulse rounded-lg bg-muted/40" />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Item &amp; Spec</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Est. Time</TableHead>
                    <TableHead className="text-right">Revenue / Profit</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.map((order) => (
                    <TableRow key={order.ID}>
                      <TableCell className="font-mono text-xs font-semibold">
                        <div>{order.OrderCode}</div>
                        <span className="inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
                          {order.Channel}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs font-medium">{order.CustomerName}</TableCell>
                      <TableCell>
                        <div className="text-xs font-semibold">{order.ProductName}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span
                            className="size-2.5 rounded-full border border-white/20"
                            style={{ backgroundColor: order.ColorHex }}
                          />
                          <span>
                            {order.Material} · {order.ColorName} · Ø{order.NozzleMm}mm · {order.PartWidthMm}×{order.PartDepthMm}mm
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">{order.Quantity}</TableCell>
                      <TableCell className="text-right font-mono text-xs text-muted-foreground">
                        {formatMinutes(order.MinutesPerUnit * order.Quantity)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        <div className="font-semibold">${order.TotalPrice.toFixed(2)}</div>
                        <div className="text-[11px] text-emerald-500">+${order.EstimatedProfit.toFixed(2)}</div>
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize",
                            order.Status === "printing"
                              ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-500"
                              : order.Status === "queued"
                                ? "border-sky-500/30 bg-sky-500/15 text-sky-500"
                                : order.Status === "completed"
                                  ? "border-zinc-500/30 bg-zinc-500/15 text-zinc-400"
                                  : "border-amber-500/30 bg-amber-500/15 text-amber-500",
                          )}
                        >
                          {order.Status}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {order.Status === "new" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              disabled={working !== null}
                              onClick={() => void handleEnqueueOrder(order)}
                            >
                              <Play className="mr-1 size-3 text-emerald-500" />
                              Queue
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-7 text-muted-foreground hover:text-rose-500"
                            disabled={working !== null}
                            onClick={() => void handleDeleteOrder(order)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {orders.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                        No orders yet. Create an order or send a quote from Pricing &amp; Profit.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* New Order Dialog */}
      <Dialog open={newOrderOpen} onOpenChange={setNewOrderOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("farm.new_order")}</DialogTitle>
            <DialogDescription>
              Capture part dimensions, material, color, and priority so the 2D plate batcher can group compatible jobs automatically.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateOrder} className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="order-customer">Customer Name</Label>
                <Input
                  id="order-customer"
                  placeholder="e.g., Nordik Studio"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="order-channel">Channel</Label>
                <select
                  id="order-channel"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                >
                  {CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="order-product">Product / Model</Label>
                <Input
                  id="order-product"
                  placeholder="e.g., Modular Cable Tray"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="order-qty">Quantity</Label>
                <Input id="order-qty" type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="order-mat">Material</Label>
                <select
                  id="order-mat"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                >
                  {MATERIALS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="order-color-hex">Color</Label>
                <input
                  id="order-color-hex"
                  type="color"
                  value={colorHex}
                  onChange={(e) => setColorHex(e.target.value)}
                  className="h-9 w-full cursor-pointer rounded-md border bg-transparent p-1"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="order-color-name">Color Label</Label>
                <Input id="order-color-name" value={colorName} onChange={(e) => setColorName(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              <div className="space-y-1">
                <Label htmlFor="order-w">W (mm)</Label>
                <Input id="order-w" type="number" value={partW} onChange={(e) => setPartW(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="order-d">D (mm)</Label>
                <Input id="order-d" type="number" value={partD} onChange={(e) => setPartD(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="order-h">H (mm)</Label>
                <Input id="order-h" type="number" value={partH} onChange={(e) => setPartH(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="order-g">Grams</Label>
                <Input id="order-g" type="number" value={grams} onChange={(e) => setGrams(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="order-purge">Purge (g)</Label>
                <Input id="order-purge" type="number" value={purgeGrams} onChange={(e) => setPurgeGrams(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="order-min">Mins</Label>
                <Input id="order-min" type="number" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="order-nozzle">Nozzle (mm)</Label>
                <Input id="order-nozzle" value={nozzleMm} onChange={(e) => setNozzleMm(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="order-prio">Priority (1-5)</Label>
                <Input id="order-prio" type="number" min={1} max={5} value={priority} onChange={(e) => setPriority(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="order-price">Unit Price ($)</Label>
                <Input id="order-price" type="number" step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewOrderOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={savingOrder}>
                {savingOrder ? t("common.saving") : "Create Order"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
