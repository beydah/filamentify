import { adminToken, apiBaseUrl, apiFetch, apiJsonBody } from "./api"
import type {
  AmsTray,
  FarmOrder,
  FarmOverview,
  PricingProfile,
  PrinterCommand,
  PrinterItem,
} from "./farm-types"

export function buildFarmStreamUrl(): string {
  const qs = new URLSearchParams({ token: adminToken })
  return `${apiBaseUrl}/api/farm/stream?${qs.toString()}`
}

export async function fetchFarmOverview(): Promise<FarmOverview> {
  return apiFetch<FarmOverview>("/api/farm/overview")
}

export async function createPrinter(payload: Record<string, unknown>): Promise<PrinterItem & { connectionNote?: string }> {
  return apiFetch<PrinterItem & { connectionNote?: string }>("/api/printers", {
    method: "POST",
    body: apiJsonBody(payload),
  })
}

export async function sendPrinterCommand(
  printerId: number,
  command: PrinterCommand,
): Promise<{ ok: boolean; message: string; printer: PrinterItem }> {
  return apiFetch<{ ok: boolean; message: string; printer: PrinterItem }>(`/api/printers/${printerId}/command`, {
    method: "POST",
    body: apiJsonBody({ command }),
  })
}

export async function updatePrinterAms(printerId: number, amsTrays: AmsTray[]): Promise<PrinterItem> {
  return apiFetch<PrinterItem>(`/api/printers/${printerId}/ams`, {
    method: "PATCH",
    body: apiJsonBody({ amsTrays }),
  })
}

export async function deletePrinter(printerId: number): Promise<void> {
  await apiFetch<void>(`/api/printers/${printerId}`, { method: "DELETE" })
}

export async function createOrder(payload: Record<string, unknown>): Promise<FarmOrder> {
  return apiFetch<FarmOrder>("/api/orders", {
    method: "POST",
    body: apiJsonBody(payload),
  })
}

export async function enqueueOrder(orderId: number): Promise<{ orderId: number; platesCreated: number }> {
  return apiFetch<{ orderId: number; platesCreated: number }>(`/api/orders/${orderId}/enqueue`, {
    method: "POST",
  })
}

export async function deleteOrder(orderId: number): Promise<void> {
  await apiFetch<void>(`/api/orders/${orderId}`, { method: "DELETE" })
}

export async function optimizeQueuePlates(maxBedX = 250, maxBedY = 250): Promise<{
  optimizedOrders: number
  platesCreated: number
  avgPlateUtilizationPct: number
}> {
  return apiFetch("/api/queue/optimize", {
    method: "POST",
    body: apiJsonBody({ maxBedX, maxBedY }),
  })
}

export async function autoDispatchQueue(): Promise<{
  dispatchedCount: number
  waitingCount: number
  assignments: Array<{ jobCode: string; printerName: string; amsSlotIndex: number; deltaE: number; reason: string }>
}> {
  return apiFetch("/api/queue/auto-dispatch", { method: "POST" })
}

export async function updateQueueJob(jobId: number, payload: { priority?: number; status?: string }): Promise<void> {
  await apiFetch(`/api/queue/${jobId}`, {
    method: "PATCH",
    body: apiJsonBody(payload),
  })
}

export async function deleteQueueJob(jobId: number): Promise<void> {
  await apiFetch<void>(`/api/queue/${jobId}`, { method: "DELETE" })
}

export async function fetchPricingProfiles(): Promise<PricingProfile[]> {
  return apiFetch<PricingProfile[]>("/api/pricing/profiles")
}
