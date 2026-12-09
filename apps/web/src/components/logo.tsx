import { cn } from "@/lib/utils"

/** Marca própria do Radar Policial — sem símbolos oficiais de órgãos públicos ou bancas. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <rect width="64" height="64" rx="14" className="fill-sidebar-accent" />
      <circle cx="32" cy="32" r="21" stroke="var(--primary)" strokeWidth="3" opacity=".45" />
      <circle cx="32" cy="32" r="12" stroke="var(--primary)" strokeWidth="3" opacity=".75" />
      <path d="M32 32 L48.5 19" stroke="#60A5FA" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="32" cy="32" r="3.5" className="fill-foreground" />
      <circle cx="43" cy="40" r="3" fill="var(--success)" />
    </svg>
  )
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      {!compact && (
        <div className="grid leading-tight">
          <span className="text-sm font-semibold tracking-tight">Radar Policial</span>
          <span className="text-muted-foreground text-[11px] font-medium ">Concursos policiais</span>
        </div>
      )}
    </div>
  )
}
