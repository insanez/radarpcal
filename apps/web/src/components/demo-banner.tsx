import { FlaskConicalIcon } from "lucide-react"
import { cn } from "@/lib/utils"

/** Identifica claramente o ambiente de demonstração (dados fictícios). */
export function DemoBanner({ className }: { className?: string }) {
  return (
    <div role="note" className={cn("border-warning/30 bg-warning/10 text-warning flex items-center gap-2 border-b px-4 py-1.5 text-xs font-medium", className)}>
      <FlaskConicalIcon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>
        Ambiente de demonstração — todos os nomes, notas, datas e classificações são <strong>fictícios</strong>.
      </span>
    </div>
  )
}
