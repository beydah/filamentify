import { useId } from "react"

export function FilamentifyLogo({ className = "size-8" }: { className?: string }) {
  const uid = useId().replace(/:/g, "")
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" className={className} aria-label="Filamentify Logo">
      <defs>
        <linearGradient id={`${uid}-ring`} x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="55%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#06b6d4" />
        </linearGradient>
        <linearGradient id={`${uid}-strand`} x1="16" y1="42" x2="54" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#06b6d4" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#09090b" stroke="#27272a" strokeWidth="1.6" />
      {/* Precision isometric filament spool + nozzle drop */}
      <circle cx="32" cy="30" r="18" stroke={`url(#${uid}-ring)`} strokeWidth="5.5" />
      <circle cx="32" cy="30" r="10.5" stroke="#27272a" strokeWidth="2" />
      <circle cx="32" cy="30" r="5" fill="#34d399" />
      {/* Spool flanges / radial ticks */}
      <line x1="32" y1="12" x2="32" y2="19.5" stroke="#09090b" strokeWidth="2.4" />
      <line x1="47.5" y1="39" x2="41" y2="35.2" stroke="#09090b" strokeWidth="2.4" />
      <line x1="16.5" y1="39" x2="23" y2="35.2" stroke="#09090b" strokeWidth="2.4" />
      {/* Active extruded filament strand */}
      <path d="M18 46.5 C24 52, 42 52, 50 48.5" stroke={`url(#${uid}-strand)`} strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="50" cy="48.5" r="2.4" fill="#67e8f9" />
    </svg>
  )
}
