import { ScaleIcon } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/** Sinaliza empate que depende de critério não publicado nas listas oficiais (ex.: idade). */
export function EmpateHint({ compact = false }: { compact?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="text-warning inline-flex cursor-help items-center gap-0.5 text-xs">
          <ScaleIcon className="size-3" aria-hidden="true" />
          {compact ? <span className="sr-only">Empate pendente</span> : "empate"}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        Empate na nota total que depende de critério não publicado nas listas (ex.: idade). A posição oficial pode diferir.
      </TooltipContent>
    </Tooltip>
  )
}
