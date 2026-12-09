import { ClockIcon } from "lucide-react"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

export function LastUpdated({ at, className, label = "Atualizado em" }: { at: string | null | undefined; className?: string; label?: string }) {
  return (
    <span className={cn("text-muted-foreground inline-flex items-center gap-1 text-xs", className)}>
      <ClockIcon className="size-3" aria-hidden="true" />
      {at ? (
        <>
          {label} <time dateTime={at} className="tabular">{formatDateTime(at)}</time>
        </>
      ) : (
        "Aguardando publicação"
      )}
    </span>
  )
}
