import { ExternalLinkIcon, FileTextIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { LastUpdated } from "./last-updated"

export interface FonteDados {
  titulo: string
  url: string | null
  atualizadoEm: string | null
}

/** Indica a publicação oficial de origem e a data de atualização de um indicador. */
export function DataSourceIndicator({ fonte, className }: { fonte: FonteDados | null | undefined; className?: string }) {
  if (!fonte) return <LastUpdated at={null} className={className} />
  return (
    <div className={cn("text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs", className)}>
      <span className="inline-flex min-w-0 items-center gap-1">
        <FileTextIcon className="size-3 shrink-0" aria-hidden="true" />
        <span className="shrink-0">Fonte:</span>
        {fonte.url ? (
          <a href={fonte.url} target="_blank" rel="noopener noreferrer" className="text-foreground/80 hover:text-primary inline-flex min-w-0 items-center gap-0.5 underline-offset-2 hover:underline">
            <span className="truncate">{fonte.titulo}</span>
            <ExternalLinkIcon className="size-3 shrink-0" aria-hidden="true" />
          </a>
        ) : (
          <span className="truncate">{fonte.titulo}</span>
        )}
      </span>
      <LastUpdated at={fonte.atualizadoEm} />
    </div>
  )
}
