import * as React from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Flame,
  Layers,
  LayoutGrid,
  List,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  SlidersHorizontal,
  Square,
  Thermometer,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react"
import { useFarmStream } from "@/hooks/use-farm-stream"
import {
  createPrinter,
  deletePrinter,
  sendPrinterCommand,
  updatePrinterAms,
} from "@/lib/farm-api"
import { formatMinutes } from "@/lib/farm-pricing-local.mjs"
import type {
  AmsTray,
  PrinterBrand,
  PrinterCommand,
  PrinterItem,
  PrinterProtocol,
  PrinterStatus,
} from "@/lib/farm-types"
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
import { cn } from "@/lib/utils"

interface ProtocolPreset {
  protocol: PrinterProtocol
  brand: PrinterBrand
  label: string
  subtitle: string
  defaultPort: number
  defaultModel: string
  bedX: number
  bedY: number
  bedZ: number
  watts: number
  hint: string
}

const PROTOCOL_PRESETS: ProtocolPreset[] = [
  {
    protocol: "bambu_mqtt",
    brand: "bambulab",
    label: "Bambu Lab LAN",
    subtitle: "MQTT TLS :8883",
    defaultPort: 8883,
    defaultModel: "X1-Carbon Combo",
    bedX: 256,
    bedY: 256,
    bedZ: 256,
    watts: 150,
    hint: "Enable LAN Only Mode on the printer screen to read IP, Serial Number, and 8-digit Access Code.",
  },
  {
    protocol: "moonraker",
    brand: "klipper",
    label: "Klipper / Moonraker",
    subtitle: "HTTP REST :7125",
    defaultPort: 7125,
    defaultModel: "Voron 2.4 R2",
    bedX: 300,
    bedY: 300,
    bedZ: 300,
    watts: 220,
    hint: "Connect directly to your Klipper host running Moonraker (default port 7125).",
  },
  {
    protocol: "octoprint",
    brand: "octoprint",
    label: "OctoPrint",
    subtitle: "REST API + X-Api-Key",
    defaultPort: 80,
    defaultModel: "Prusa MK4S",
    bedX: 250,
    bedY: 210,
    bedZ: 220,
    watts: 120,
    hint: "Generate an Application API Key inside OctoPrint Settings → API.",
  },
  {
    protocol: "prusalink",
    brand: "prusalink",
    label: "PrusaLink",
    subtitle: "Local API /v1/status",
    defaultPort: 80,
    defaultModel: "Prusa CORE One",
    bedX: 250,
    bedY: 220,
    bedZ: 270,
    watts: 135,
    hint: "Use the PrusaLink API Key shown in Settings → Network → PrusaLink.",
  },
  {
    protocol: "virtual",
    brand: "simulator",
    label: "Virtual Simulator",
    subtitle: "Zero-setup test node",
    defaultPort: 8883,
    defaultModel: "Bambu P1S Combo (Sim)",
    bedX: 256,
    bedY: 256,
    bedZ: 256,
    watts: 140,
    hint: "Simulates realistic thermal curves, layer progress, AMS tracking, and bed-clear transitions.",
  },
]

const STATUS_META: Record<
  PrinterStatus,
  { label: string; accent: string; badge: string; dot: string }
> = {
  printing: {
    label: "Printing",
    accent: "border-l-emerald-500",
    badge: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
    dot: "bg-emerald-500 animate-pulse",
  },
  idle: {
    label: "Ready",
    accent: "border-l-sky-500",
    badge: "bg-sky-500/15 text-sky-500 border-sky-500/30",
    dot: "bg-sky-500",
  },
  bed_clear: {
    label: "Bed Clear Needed",
    accent: "border-l-violet-500",
    badge: "bg-violet-500/15 text-violet-400 border-violet-500/30",
    dot: "bg-violet-500 animate-pulse",
  },
  paused: {
    label: "Paused",
    accent: "border-l-amber-500",
    badge: "bg-amber-500/15 text-amber-500 border-amber-500/30",
    dot: "bg-amber-500",
  },
  error: {
    label: "Fault",
    accent: "border-l-rose-500",
    badge: "bg-rose-500/15 text-rose-500 border-rose-500/30",
    dot: "bg-rose-500 animate-pulse",
  },
  offline: {
    label: "Offline",
    accent: "border-l-zinc-500",
    badge: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
    dot: "bg-zinc-500",
  },
}

const PROTOCOL_LABELS: Record<PrinterProtocol, string> = {
  bambu_mqtt: "Bambu LAN MQTT",
  moonraker: "Klipper Moonraker",
  octoprint: "OctoPrint REST",
  prusalink: "PrusaLink",
  virtual: "Virtual Sim",
}

const MATERIAL_OPTIONS = ["PLA", "PLA+", "PETG", "ABS", "ASA", "TPU", "PA-CF"]

export default function MachinesPage() {
  const { t } = useTranslation()
  const { overview, loading, error, live, refresh } = useFarmStream()
  const [compact, setCompact] = React.useState(false)
  const [statusFilter, setStatusFilter] = React.useState<string>("all")
  const [busyPrinterId, setBusyPrinterId] = React.useState<number | null>(null)

  const [addOpen, setAddOpen] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [selectedPreset, setSelectedPreset] = React.useState<ProtocolPreset>(PROTOCOL_PRESETS[0])
  const [formName, setFormName] = React.useState("")
  const [formModel, setFormModel] = React.useState(PROTOCOL_PRESETS[0].defaultModel)
  const [formHost, setFormHost] = React.useState("192.168.1.50")
  const [formPort, setFormPort] = React.useState(String(PROTOCOL_PRESETS[0].defaultPort))
  const [formSerial, setFormSerial] = React.useState("")
  const [formSecret, setFormSecret] = React.useState("")
  const [formNozzle, setFormNozzle] = React.useState("0.4")
  const [formBedX, setFormBedX] = React.useState("256")
  const [formBedY, setFormBedY] = React.useState("256")
  const [formBedZ, setFormBedZ] = React.useState("256")
  const [formWatts, setFormWatts] = React.useState("150")

  const [amsPrinter, setAmsPrinter] = React.useState<PrinterItem | null>(null)
  const [amsDraft, setAmsDraft] = React.useState<AmsTray[]>([])
  const [savingAms, setSavingAms] = React.useState(false)

  const printers = React.useMemo(() => overview?.printers ?? [], [overview])
  const kpis = overview?.kpis

  const filteredPrinters = React.useMemo(() => {
    if (statusFilter === "all") return printers
    if (statusFilter === "attention") {
      return printers.filter((p) => p.Status === "bed_clear" || p.Status === "error" || p.Status === "paused")
    }
    return printers.filter((p) => p.Status === statusFilter)
  }, [printers, statusFilter])

  function applyPreset(preset: ProtocolPreset) {
    setSelectedPreset(preset)
    setFormModel(preset.defaultModel)
    setFormPort(String(preset.defaultPort))
    setFormBedX(String(preset.bedX))
    setFormBedY(String(preset.bedY))
    setFormBedZ(String(preset.bedZ))
    setFormWatts(String(preset.watts))
    if (preset.protocol === "virtual") {
      setFormHost("virtual://sim-node")
    } else if (formHost.startsWith("virtual://")) {
      setFormHost("192.168.1.50")
    }
  }

  async function handleCommand(printer: PrinterItem, command: PrinterCommand) {
    setBusyPrinterId(printer.ID)
    try {
      const res = await sendPrinterCommand(printer.ID, command)
      toast.success(`${printer.Name}: ${res.message}`)
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Command failed")
    } finally {
      setBusyPrinterId(null)
    }
  }

  async function handleDeletePrinter(printer: PrinterItem) {
    setBusyPrinterId(printer.ID)
    try {
      await deletePrinter(printer.ID)
      toast.success(`Removed ${printer.Name}`)
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove printer")
    } finally {
      setBusyPrinterId(null)
    }
  }

  async function handleAddPrinter(e: React.FormEvent) {
    e.preventDefault()
    if (!formName.trim()) {
      toast.error("Please enter a printer name.")
      return
    }
    setSubmitting(true)
    try {
      const created = await createPrinter({
        Name: formName.trim(),
        Brand: selectedPreset.brand,
        Model: formModel.trim() || selectedPreset.defaultModel,
        Protocol: selectedPreset.protocol,
        Host: formHost.trim(),
        Port: Number(formPort) || selectedPreset.defaultPort,
        SerialNumber: formSerial.trim(),
        AccessCode: selectedPreset.protocol === "bambu_mqtt" ? formSecret.trim() : "",
        ApiKey: selectedPreset.protocol !== "bambu_mqtt" ? formSecret.trim() : "",
        NozzleMm: Number(formNozzle) || 0.4,
        BedX: Number(formBedX) || 256,
        BedY: Number(formBedY) || 256,
        BedZ: Number(formBedZ) || 256,
        PowerWatts: Number(formWatts) || 140,
      })
      toast.success(`${created.Name} added to farm${created.connectionNote ? ` — ${created.connectionNote}` : ""}`)
      setAddOpen(false)
      setFormName("")
      setFormSerial("")
      setFormSecret("")
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add printer")
    } finally {
      setSubmitting(false)
    }
  }

  function openAmsEditor(printer: PrinterItem) {
    const baseTrays: AmsTray[] =
      printer.amsTrays.length > 0
        ? printer.amsTrays.map((tray) => ({ ...tray }))
        : [
            { slot: 0, material: "PLA", colorHex: "#111827", colorName: "Matte Black", remainPercent: 85, active: true },
            { slot: 1, material: "PLA", colorHex: "#f8fafc", colorName: "Arctic White", remainPercent: 70 },
            { slot: 2, material: "PETG", colorHex: "#10b981", colorName: "Emerald", remainPercent: 60 },
            { slot: 3, material: "ABS", colorHex: "#f97316", colorName: "Orange", remainPercent: 50 },
          ]
    setAmsPrinter(printer)
    setAmsDraft(baseTrays)
  }

  async function handleSaveAms() {
    if (!amsPrinter) return
    setSavingAms(true)
    try {
      await updatePrinterAms(amsPrinter.ID, amsDraft)
      toast.success(`Updated AMS trays for ${amsPrinter.Name}`)
      setAmsPrinter(null)
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update AMS")
    } finally {
      setSavingAms(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-3 md:p-6 md:pt-4">
      {/* Header Row */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">{t("nav.machines")}</h1>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                live
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-500",
              )}
            >
              {live ? <Radio className="size-3 animate-pulse" /> : <Wifi className="size-3" />}
              {live ? t("farm.live_stream") : t("farm.polling_mode")}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Bambu Lab LAN MQTT (:8883), Klipper/Moonraker, OctoPrint, PrusaLink &amp; live AMS slot telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border bg-card p-0.5">
            <Button
              type="button"
              size="sm"
              variant={!compact ? "secondary" : "ghost"}
              className="h-7 gap-1.5 px-2.5 text-xs"
              onClick={() => setCompact(false)}
            >
              <LayoutGrid className="size-3.5" />
              Full
            </Button>
            <Button
              type="button"
              size="sm"
              variant={compact ? "secondary" : "ghost"}
              className="h-7 gap-1.5 px-2.5 text-xs"
              onClick={() => setCompact(true)}
            >
              <List className="size-3.5" />
              Compact
            </Button>
          </div>

          <Button type="button" variant="outline" size="sm" onClick={() => void refresh()}>
            <RefreshCw className="mr-1.5 size-3.5" />
            Refresh
          </Button>

          <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="mr-1.5 size-4" />
            {t("farm.connect_printer")}
          </Button>
        </div>
      </div>

      {/* Fleet Strip KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="border-border/70">
          <CardContent className="p-3.5">
            <div className="text-xs font-medium text-muted-foreground">Fleet Nodes</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold tabular-nums">{kpis?.totalPrinters ?? printers.length}</span>
              <span className="text-xs text-muted-foreground">{kpis?.utilizationPct ?? 0}% active</span>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70 border-l-2 border-l-emerald-500">
          <CardContent className="p-3.5">
            <div className="text-xs font-medium text-muted-foreground">Printing Now</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-500">
              {kpis?.activePrinting ?? 0}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70 border-l-2 border-l-sky-500">
          <CardContent className="p-3.5">
            <div className="text-xs font-medium text-muted-foreground">Idle / Ready</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-500">
              {kpis?.idlePrinters ?? 0}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70 border-l-2 border-l-violet-500">
          <CardContent className="p-3.5">
            <div className="text-xs font-medium text-muted-foreground">Bed Clear Needed</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-violet-400">
              {kpis?.bedClearNeeded ?? 0}
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/70 border-l-2 border-l-rose-500 col-span-2 lg:col-span-1">
          <CardContent className="p-3.5">
            <div className="text-xs font-medium text-muted-foreground">Faults / Attention</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-500">
              {kpis?.faultPrinters ?? 0}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: "all", label: `All (${printers.length})` },
          { id: "printing", label: `Printing (${printers.filter((p) => p.Status === "printing").length})` },
          { id: "idle", label: `Ready (${printers.filter((p) => p.Status === "idle").length})` },
          { id: "bed_clear", label: `Bed Clear (${printers.filter((p) => p.Status === "bed_clear").length})` },
          {
            id: "attention",
            label: `Needs Action (${printers.filter((p) => ["bed_clear", "error", "paused"].includes(p.Status)).length})`,
          },
        ].map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setStatusFilter(pill.id)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              statusFilter === pill.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-400">
          <AlertTriangle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Fleet Grid */}
      {loading && printers.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-xl border bg-card/50" />
          ))}
        </div>
      ) : filteredPrinters.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Cpu className="size-10 text-muted-foreground/50" />
            <p className="mt-3 text-sm font-medium">No printers match this filter.</p>
            <Button type="button" size="sm" className="mt-4" onClick={() => setAddOpen(true)}>
              <Plus className="mr-1.5 size-4" />
              {t("farm.connect_printer")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div
          className={cn(
            "grid gap-4",
            compact ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-4" : "grid-cols-1 xl:grid-cols-2",
          )}
        >
          {filteredPrinters.map((printer) => {
            const meta = STATUS_META[printer.Status] ?? STATUS_META.offline
            const isBusy = busyPrinterId === printer.ID
            const isActiveJob = printer.Status === "printing" || printer.Status === "paused"

            return (
              <Card
                key={printer.ID}
                className={cn(
                  "overflow-hidden border-l-4 transition-all hover:border-foreground/25",
                  meta.accent,
                )}
              >
                <CardHeader className={cn("pb-3", compact ? "p-4 pb-2" : "p-5 pb-3")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="truncate text-base font-semibold">{printer.Name}</CardTitle>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                            meta.badge,
                          )}
                        >
                          <span className={cn("size-1.5 rounded-full", meta.dot)} />
                          {meta.label}
                        </span>
                      </div>
                      <CardDescription className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span>{printer.Model}</span>
                        <span>•</span>
                        <span className="font-mono text-[11px]">{PROTOCOL_LABELS[printer.Protocol]}</span>
                        <span>•</span>
                        <span className="font-mono text-[11px]">
                          Ø{printer.NozzleMm}mm · {printer.BedX}×{printer.BedY}
                        </span>
                      </CardDescription>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-foreground"
                        title="Configure AMS Trays"
                        onClick={() => openAmsEditor(printer)}
                      >
                        <SlidersHorizontal className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-rose-500"
                        title="Remove Printer"
                        disabled={isBusy}
                        onClick={() => void handleDeletePrinter(printer)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className={cn("space-y-3.5", compact ? "p-4 pt-1" : "p-5 pt-1")}>
                  {/* Job Progress Strip */}
                  <div className="rounded-lg border bg-muted/30 p-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-foreground">
                        {printer.CurrentTaskName || (printer.Status === "idle" ? "Idle — ready for auto-dispatch" : "Awaiting operator")}
                      </span>
                      <span className="shrink-0 font-mono font-semibold tabular-nums">
                        {Math.round(printer.Progress)}%
                      </span>
                    </div>

                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-500",
                          printer.Status === "printing"
                            ? "bg-emerald-500"
                            : printer.Status === "bed_clear"
                              ? "bg-violet-500"
                              : printer.Status === "paused"
                                ? "bg-amber-500"
                                : "bg-sky-500",
                        )}
                        style={{ width: `${Math.min(100, Math.max(0, printer.Progress))}%` }}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Layers className="size-3" />
                        Layer {printer.LayerNum}/{printer.TotalLayers || "—"}
                      </span>
                      <span className="font-mono">
                        {isActiveJob ? `ETA ${formatMinutes(printer.RemainingMinutes)}` : `${printer.TotalPrintHours.toFixed(1)}h lifetime`}
                      </span>
                    </div>
                  </div>

                  {/* Thermal Telemetry Badges */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-lg border bg-background/60 px-2.5 py-2">
                      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                        <Flame className="size-3 text-orange-400" />
                        Nozzle
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums">
                        {printer.NozzleTemp}°{" "}
                        <span className="text-muted-foreground font-normal">/ {printer.NozzleTarget}°C</span>
                      </div>
                    </div>
                    <div className="rounded-lg border bg-background/60 px-2.5 py-2">
                      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                        <Thermometer className="size-3 text-sky-400" />
                        Bed
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums">
                        {printer.BedTemp}°{" "}
                        <span className="text-muted-foreground font-normal">/ {printer.BedTarget}°C</span>
                      </div>
                    </div>
                    <div className="rounded-lg border bg-background/60 px-2.5 py-2">
                      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                        <Cpu className="size-3 text-emerald-400" />
                        Chamber
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums">
                        {printer.ChamberTemp}°C
                      </div>
                    </div>
                  </div>

                  {/* Bambu-Style 4-Slot AMS Rack (Full mode) */}
                  {!compact && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                        <span>AMS Filament Rack ({printer.amsTrays.length} slots)</span>
                        <button
                          type="button"
                          className="text-primary hover:underline"
                          onClick={() => openAmsEditor(printer)}
                        >
                          Edit Trays
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {printer.amsTrays.map((tray) => (
                          <div
                            key={tray.slot}
                            className={cn(
                              "rounded-lg border p-2 transition-colors",
                              tray.active
                                ? "border-emerald-500/60 bg-emerald-500/5 ring-1 ring-emerald-500/30"
                                : "border-border/70 bg-background/40",
                            )}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                                A{tray.slot + 1}
                              </span>
                              <span className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] font-medium">
                                {tray.material}
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center gap-1.5">
                              <span
                                className="size-3.5 shrink-0 rounded-full border border-white/20 shadow-sm"
                                style={{ backgroundColor: tray.colorHex }}
                              />
                              <span className="truncate text-[11px] font-medium" title={tray.colorName}>
                                {tray.colorName}
                              </span>
                            </div>
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.min(100, Math.max(4, tray.remainPercent))}%`,
                                  backgroundColor: tray.remainPercent < 20 ? "#f43f5e" : tray.colorHex,
                                }}
                              />
                            </div>
                            <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                              <span className="font-mono">{tray.remainPercent}%</span>
                              {tray.active && (
                                <span className="font-semibold text-emerald-500">ACTIVE</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {printer.LastError && (
                    <div className="flex items-center gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-400">
                      <WifiOff className="size-3.5 shrink-0" />
                      <span className="truncate">{printer.LastError}</span>
                    </div>
                  )}

                  {/* Quick Control Bar */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {printer.Status === "bed_clear" && (
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 bg-violet-600 text-white hover:bg-violet-500"
                        disabled={isBusy}
                        onClick={() => void handleCommand(printer, "clear_bed")}
                      >
                        <CheckCircle2 className="mr-1.5 size-3.5" />
                        {t("farm.clear_bed")}
                      </Button>
                    )}

                    {printer.Status === "printing" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8"
                        disabled={isBusy}
                        onClick={() => void handleCommand(printer, "pause")}
                      >
                        <Pause className="mr-1.5 size-3.5" />
                        Pause
                      </Button>
                    )}

                    {printer.Status === "paused" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8"
                        disabled={isBusy}
                        onClick={() => void handleCommand(printer, "resume")}
                      >
                        <Play className="mr-1.5 size-3.5" />
                        Resume
                      </Button>
                    )}

                    {isActiveJob && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-rose-500 hover:text-rose-400"
                        disabled={isBusy}
                        onClick={() => void handleCommand(printer, "stop")}
                      >
                        <Square className="mr-1.5 size-3" />
                        Stop
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="ml-auto h-8 text-xs text-muted-foreground"
                      disabled={isBusy}
                      onClick={() => void handleCommand(printer, "sync")}
                    >
                      <RefreshCw className={cn("mr-1.5 size-3", isBusy && "animate-spin")} />
                      Sync
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Connect Printer Modal */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("farm.connect_printer")}</DialogTitle>
            <DialogDescription>
              Connect a real LAN printer (Bambu Lab MQTT, Klipper/Moonraker, OctoPrint, PrusaLink) or add a Virtual Simulator node.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddPrinter} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {PROTOCOL_PRESETS.map((preset) => (
                <button
                  key={preset.protocol}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={cn(
                    "rounded-lg border p-2.5 text-left transition-all",
                    selectedPreset.protocol === preset.protocol
                      ? "border-emerald-500 bg-emerald-500/10 text-foreground"
                      : "border-border bg-card text-muted-foreground hover:border-foreground/30",
                  )}
                >
                  <div className="text-xs font-semibold leading-tight">{preset.label}</div>
                  <div className="mt-0.5 text-[10px] opacity-75">{preset.subtitle}</div>
                </button>
              ))}
            </div>

            <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 px-3 py-2 text-xs text-muted-foreground">
              {selectedPreset.hint}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="printer-name">Printer Name</Label>
                <Input
                  id="printer-name"
                  placeholder="e.g., Bambu X1-Carbon #05"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="printer-model">Hardware Model</Label>
                <Input
                  id="printer-model"
                  value={formModel}
                  onChange={(e) => setFormModel(e.target.value)}
                />
              </div>
            </div>

            {selectedPreset.protocol !== "virtual" && (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="printer-host">Local IP / Hostname</Label>
                  <Input
                    id="printer-host"
                    placeholder="192.168.1.50"
                    value={formHost}
                    onChange={(e) => setFormHost(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="printer-port">Port</Label>
                  <Input
                    id="printer-port"
                    type="number"
                    value={formPort}
                    onChange={(e) => setFormPort(e.target.value)}
                  />
                </div>
              </div>
            )}

            {selectedPreset.protocol !== "virtual" && (
              <div className="grid gap-3 sm:grid-cols-2">
                {selectedPreset.protocol === "bambu_mqtt" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="printer-serial">Bambu Serial Number</Label>
                    <Input
                      id="printer-serial"
                      placeholder="01P00A3B1234567"
                      value={formSerial}
                      onChange={(e) => setFormSerial(e.target.value)}
                    />
                  </div>
                )}
                <div
                  className={cn(
                    "space-y-1.5",
                    selectedPreset.protocol !== "bambu_mqtt" && "sm:col-span-2",
                  )}
                >
                  <Label htmlFor="printer-secret">
                    {selectedPreset.protocol === "bambu_mqtt" ? "LAN Access Code (8 digits)" : "API Key (Optional)"}
                  </Label>
                  <Input
                    id="printer-secret"
                    type="password"
                    placeholder="Stored masked on server"
                    value={formSecret}
                    onChange={(e) => setFormSecret(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="space-y-1.5">
                <Label htmlFor="printer-nozzle">Nozzle (mm)</Label>
                <Input id="printer-nozzle" value={formNozzle} onChange={(e) => setFormNozzle(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="printer-bedx">Bed X (mm)</Label>
                <Input id="printer-bedx" type="number" value={formBedX} onChange={(e) => setFormBedX(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="printer-bedy">Bed Y (mm)</Label>
                <Input id="printer-bedy" type="number" value={formBedY} onChange={(e) => setFormBedY(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="printer-bedz">Bed Z (mm)</Label>
                <Input id="printer-bedz" type="number" value={formBedZ} onChange={(e) => setFormBedZ(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="printer-watts">Power (W)</Label>
                <Input id="printer-watts" type="number" value={formWatts} onChange={(e) => setFormWatts(e.target.value)} />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? t("common.saving") : "Add Printer Node"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit AMS Trays Modal */}
      <Dialog open={amsPrinter !== null} onOpenChange={(open) => !open && setAmsPrinter(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>AMS Filament Trays — {amsPrinter?.Name}</DialogTitle>
            <DialogDescription>
              Configure loaded spools per slot. Auto-Dispatch matches orders using CIELAB ΔE color distance and material compatibility.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {amsDraft.map((tray, idx) => (
              <div key={tray.slot} className="grid grid-cols-12 items-center gap-2 rounded-lg border p-2.5">
                <div className="col-span-1 font-mono text-xs font-bold text-muted-foreground">
                  A{tray.slot + 1}
                </div>
                <div className="col-span-3">
                  <select
                    className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                    value={tray.material}
                    onChange={(e) =>
                      setAmsDraft((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, material: e.target.value } : item)),
                      )
                    }
                  >
                    {MATERIAL_OPTIONS.map((mat) => (
                      <option key={mat} value={mat}>
                        {mat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 flex items-center gap-1">
                  <input
                    type="color"
                    value={tray.colorHex}
                    onChange={(e) =>
                      setAmsDraft((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, colorHex: e.target.value } : item)),
                      )
                    }
                    className="h-8 w-10 cursor-pointer rounded border bg-transparent p-0.5"
                  />
                </div>
                <div className="col-span-4">
                  <Input
                    className="h-8 text-xs"
                    value={tray.colorName}
                    onChange={(e) =>
                      setAmsDraft((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, colorName: e.target.value } : item)),
                      )
                    }
                    placeholder="Color name"
                  />
                </div>
                <div className="col-span-2">
                  <Input
                    className="h-8 font-mono text-xs"
                    type="number"
                    min={0}
                    max={100}
                    value={tray.remainPercent}
                    onChange={(e) =>
                      setAmsDraft((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, remainPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) } : item,
                        ),
                      )
                    }
                  />
                </div>
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAmsPrinter(null)}>
              {t("common.cancel")}
            </Button>
            <Button type="button" disabled={savingAms} onClick={() => void handleSaveAms()}>
              {savingAms ? t("common.saving") : t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
