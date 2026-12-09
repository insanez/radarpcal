import { FlaskConicalIcon, HistoryIcon } from "lucide-react"
import { cn } from "@/lib/utils"

/** Identifica claramente ambientes que não são o concurso acompanhado (PCAL 2026). */
export function DemoBanner({ ambiente, className }: { ambiente: "demonstracao" | "referencia"; className?: string }) {
  const Icon = ambiente === "demonstracao" ? FlaskConicalIcon : HistoryIcon
  return (
    <div role="note" className={cn("border-warning/30 bg-warning/10 text-warning flex items-center gap-2 border-b px-4 py-1.5 text-xs font-medium", className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {ambiente === "demonstracao" ? (
        <span>
          Ambiente de demonstração: todos os nomes, notas, datas e classificações são <strong>fictícios</strong>.
        </span>
      ) : (
        <span>
          Ambiente de referência: dados reais do concurso <strong>PCPE 2023</strong> (Cebraspe)
          <span className="hidden sm:inline">, usados para validar a plataforma antes das publicações da PCAL</span>.
        </span>
      )}
    </div>
  )
}
