import { SITUACAO_LABEL, STATUS_ETAPA_LABEL, type Situacao, type StatusEtapa } from "@radar/shared"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

const SITUACAO_TONE: Record<Situacao, string> = {
  ativo: "border-success/30 bg-success/10 text-success",
  reintegrado: "border-info/30 bg-info/10 text-info",
  aguardando: "border-border bg-muted text-muted-foreground",
  pendente: "border-warning/30 bg-warning/10 text-warning",
  eliminado: "border-destructive/30 bg-destructive/10 text-destructive",
  desistente: "border-destructive/20 bg-destructive/5 text-destructive/90",
  ausente: "border-destructive/20 bg-destructive/5 text-destructive/90",
}

const SITUACAO_CURTA: Record<Situacao, string> = {
  ativo: "Ativo",
  reintegrado: "Reintegrado",
  aguardando: "Aguardando",
  pendente: "Pendente",
  eliminado: "Eliminado",
  desistente: "Desistente",
  ausente: "Ausente",
}

export function StatusBadge({ situacao, short = true, className }: { situacao: Situacao; short?: boolean; className?: string }) {
  return (
    <Badge variant="outline" className={cn("font-medium", SITUACAO_TONE[situacao], className)} title={SITUACAO_LABEL[situacao]}>
      {short ? SITUACAO_CURTA[situacao] : SITUACAO_LABEL[situacao]}
    </Badge>
  )
}

const ETAPA_TONE: Record<StatusEtapa, string> = {
  concluida: "border-success/30 bg-success/10 text-success",
  em_andamento: "border-primary/40 bg-primary/10 text-primary",
  aguardando: "border-border bg-muted text-muted-foreground",
  reagendada: "border-warning/30 bg-warning/10 text-warning",
  suspensa: "border-destructive/30 bg-destructive/10 text-destructive",
}

export function StageStatusBadge({ status, className }: { status: StatusEtapa; className?: string }) {
  return (
    <Badge variant="outline" className={cn("font-medium", ETAPA_TONE[status], className)}>
      {STATUS_ETAPA_LABEL[status]}
    </Badge>
  )
}
