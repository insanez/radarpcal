import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CARGO_LABEL, type CargoSlug } from "@radar/shared"
import { CalendarDaysIcon, CheckIcon, ClockIcon, ExternalLinkIcon, HourglassIcon, PauseIcon, RefreshCwIcon } from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { PageHeader } from "@/components/page-header"
import { StageStatusBadge } from "@/components/status-badge"
import { Card } from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cronogramaQuery } from "@/features/candidato/queries"
import type { Etapa } from "@/features/candidato/types"
import { sessaoQuery } from "@/features/sessao/queries"
import { useCountdown } from "@/hooks/use-countdown"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_app/cronograma")({
  component: Page,
})

const ICONE = {
  concluida: { Icon: CheckIcon, cls: "bg-success text-success-foreground" },
  em_andamento: { Icon: ClockIcon, cls: "bg-warning text-black" },
  aguardando: { Icon: HourglassIcon, cls: "bg-muted text-muted-foreground border" },
  reagendada: { Icon: RefreshCwIcon, cls: "bg-warning/20 text-warning border border-warning/40" },
  suspensa: { Icon: PauseIcon, cls: "bg-destructive/20 text-destructive border border-destructive/40" },
} as const

function Page() {
  const { data: sessao } = useSuspenseQuery(sessaoQuery)
  const [cargo, setCargo] = useState<CargoSlug>(sessao?.cargo ?? "agente")
  const { data, error, isPending, refetch } = useQuery(cronogramaQuery(cargo))

  return (
    <div className="space-y-4">
      <PageHeader
        title="Cronograma do concurso"
        description="Etapas previstas no edital e o andamento de cada uma. Datas só aparecem quando confirmadas em publicação oficial."
        actions={
          <ToggleGroup type="single" variant="outline" size="sm" value={cargo} onValueChange={(v) => v && setCargo(v as CargoSlug)} aria-label="Cargo">
            <ToggleGroupItem value="agente">{CARGO_LABEL.agente}</ToggleGroupItem>
            <ToggleGroupItem value="escrivao">{CARGO_LABEL.escrivao}</ToggleGroupItem>
          </ToggleGroup>
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <LoadingSkeleton variant="table" rows={6} />
      ) : data.etapas.length === 0 ? (
        <EmptyState icon={CalendarDaysIcon} title="Aguardando publicação" description="O cronograma aparece quando o edital for cadastrado." />
      ) : (
        <>
          {data.etapas.every((e) => e.status === "concluida") && (
            <p className="border-success/30 bg-success/10 text-success rounded-lg border px-4 py-2.5 text-sm">Todas as etapas deste cargo foram concluídas.</p>
          )}
          <Card className="gap-0 py-2">
            <ol className="relative">
              {data.etapas.map((e, i) => (
                <LinhaEtapa key={e.id} etapa={e} ultima={i === data.etapas.length - 1} destaque={e.id === data.atualId || e.id === data.proximaId} />
              ))}
            </ol>
          </Card>
        </>
      )}
    </div>
  )
}

function LinhaEtapa({ etapa: e, ultima, destaque }: { etapa: Etapa; ultima: boolean; destaque: boolean }) {
  const { Icon, cls } = ICONE[e.status]
  const alvo = e.status === "aguardando" || e.status === "reagendada" ? e.dataInicio : null
  const contagem = useCountdown(alvo)
  const periodo =
    e.dataInicio && e.dataFim && e.dataInicio !== e.dataFim
      ? `${formatDate(e.dataInicio)} a ${formatDate(e.dataFim)}`
      : e.dataInicio
        ? formatDate(e.dataInicio)
        : e.status === "concluida" && e.dataResultadoPrevista
          ? `Resultado em ${formatDate(e.dataResultadoPrevista)}`
          : "A definir"
  return (
    <li className={cn("relative flex gap-3 px-4 py-3", destaque && "bg-primary/5")}>
      {!ultima && <span className="bg-border absolute top-11 bottom-0 left-[31px] w-px" aria-hidden="true" />}
      <span className={cn("relative z-10 grid size-8 shrink-0 place-items-center rounded-full", cls)} aria-hidden="true">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="font-medium">{e.nome}</p>
          <StageStatusBadge status={e.status} />
        </div>
        {e.descricao && <p className="text-muted-foreground mt-0.5 text-sm">{e.descricao}</p>}
        {e.publicacao && (
          <a
            href={e.publicacao.url ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-primary mt-1 inline-flex max-w-full items-center gap-1 text-xs underline-offset-2 hover:underline"
          >
            <span className="truncate">{e.publicacao.titulo}</span>
            <ExternalLinkIcon className="size-3 shrink-0" />
          </a>
        )}
      </div>
      <div className="shrink-0 text-right text-sm">
        <span className="inline-flex items-center gap-1 tabular">
          <CalendarDaysIcon className="text-muted-foreground size-3.5" aria-hidden="true" />
          {periodo}
        </span>
        {contagem && !contagem.passou && (
          <p className="text-primary text-xs font-medium tabular">
            em {contagem.dias} {contagem.dias === 1 ? "dia" : "dias"}
            {contagem.dias < 3 ? ` e ${contagem.horas} h` : ""}
          </p>
        )}
      </div>
    </li>
  )
}
