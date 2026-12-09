import type { LucideIcon } from "lucide-react"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export const AGUARDANDO = "Aguardando publicação"

/**
 * Card compacto de indicador. Quando `value` é null, exibe "Aguardando publicação"
 * em vez de zeros enganosos ou valores inventados.
 */
export function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  className,
  footer,
}: {
  label: string
  value: React.ReactNode | null
  hint?: React.ReactNode
  icon?: LucideIcon
  tone?: "default" | "positive" | "negative" | "warning" | "primary"
  className?: string
  footer?: React.ReactNode
}) {
  const toneClass = {
    default: "text-foreground",
    positive: "text-success",
    negative: "text-destructive",
    warning: "text-warning",
    primary: "text-primary",
  }[tone]
  const pending = value === null || value === undefined
  return (
    <Card className={cn("gap-1 px-3.5 py-3 shadow-sm", className)}>
      <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs font-medium">
        <span className="truncate">{label}</span>
        {Icon && <Icon className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />}
      </div>
      {pending ? (
        <div className="text-muted-foreground py-1 text-sm font-medium">{AGUARDANDO}</div>
      ) : (
        <div className={cn("text-xl font-semibold tracking-tight tabular md:text-2xl", toneClass)}>{value}</div>
      )}
      {hint && <div className="text-muted-foreground text-xs leading-snug">{hint}</div>}
      {footer}
    </Card>
  )
}
