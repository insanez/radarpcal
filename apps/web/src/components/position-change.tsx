import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Variação de posições. Positivo = posições conquistadas (subiu no ranking).
 */
export function PositionChange({ value, className, showZero = true }: { value: number | null | undefined; className?: string; showZero?: boolean }) {
  if (value === null || value === undefined) return <span className={cn("text-muted-foreground", className)}>—</span>
  if (value === 0) {
    return showZero ? (
      <span className={cn("text-muted-foreground inline-flex items-center gap-0.5 tabular", className)} aria-label="Sem alteração">
        <MinusIcon className="size-3" aria-hidden="true" />0
      </span>
    ) : null
  }
  const up = value > 0
  const Icon = up ? ArrowUpIcon : ArrowDownIcon
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 font-medium tabular", up ? "text-success" : "text-destructive", className)}
      aria-label={`${up ? "Subiu" : "Desceu"} ${Math.abs(value)} posições`}
    >
      <Icon className="size-3" aria-hidden="true" />
      {Math.abs(value).toLocaleString("pt-BR")}
    </span>
  )
}
