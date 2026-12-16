import * as React from "react"
import { buildFarmStreamUrl, fetchFarmOverview } from "@/lib/farm-api"
import type { FarmOverview } from "@/lib/farm-types"

export interface UseFarmStreamResult {
  overview: FarmOverview | null
  loading: boolean
  error: string | null
  live: boolean
  refresh: () => Promise<void>
}

export function useFarmStream(): UseFarmStreamResult {
  const [overview, setOverview] = React.useState<FarmOverview | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [live, setLive] = React.useState(false)

  const refresh = React.useCallback(async () => {
    try {
      const data = await fetchFarmOverview()
      setOverview(data)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load farm telemetry")
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    let active = true

    const loadSnapshot = () => {
      void fetchFarmOverview()
        .then((data) => {
          if (!active) return
          setOverview(data)
          setError(null)
          setLoading(false)
        })
        .catch((err: unknown) => {
          if (!active) return
          setError(err instanceof Error ? err.message : "Failed to load farm telemetry")
          setLoading(false)
        })
    }

    loadSnapshot()

    let eventSource: EventSource | null = null
    let fallbackInterval: ReturnType<typeof setInterval> | null = null

    try {
      eventSource = new EventSource(buildFarmStreamUrl())
      eventSource.addEventListener("telemetry", (event) => {
        if (!active) return
        try {
          const parsed = JSON.parse((event as MessageEvent<string>).data) as FarmOverview
          setOverview(parsed)
          setError(null)
          setLoading(false)
          setLive(true)
        } catch {
          // Ignore malformed frame
        }
      })
      eventSource.onerror = () => {
        if (!active) return
        setLive(false)
      }
    } catch {
      // EventSource unsupported in environment; fallback interval handles polling
    }

    fallbackInterval = setInterval(() => {
      if (!active) return
      if (!eventSource || eventSource.readyState !== EventSource.OPEN) {
        loadSnapshot()
      }
    }, 6000)

    return () => {
      active = false
      if (eventSource) eventSource.close()
      if (fallbackInterval) clearInterval(fallbackInterval)
    }
  }, [])

  return { overview, loading, error, live, refresh }
}
