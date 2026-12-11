import { useQuery } from "@tanstack/react-query"
import { Link, createFileRoute, redirect } from "@tanstack/react-router"
import { MODALIDADE_LABEL, ZONA_LABEL, type Zona } from "@radar/shared"
import {
  ArrowRightIcon,
  CalendarClockIcon,
  FlagIcon,
  TargetIcon,
  TrophyIcon,
  UserRoundIcon,
} from "lucide-react"
import { DataSourceIndicator } from "@/components/data-source-indicator"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { MetricCard } from "@/components/metric-card"
import { PositionChange } from "@/components/position-change"
import { StageStatusBadge, StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { EmpateHint } from "@/components/empate-hint"
import { painelQuery } from "@/features/candidato/queries"
import { EvolucaoMiniChart } from "@/features/candidato/evolucao-chart"
import { formatDate, formatInt, formatPct, formatScore } from "@/lib/format"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_app/painel")({
  // Visitantes (sem inscrição) não têm painel pessoal: vão para a visão geral do concurso.
  beforeLoad: ({ context }) => {
    if (context.sessao.visitante) throw redirect({ to: "/concurso", replace: true })
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(painelQuery),
  pendingComponent: () => <LoadingSkeleton />,
  component: Page,
})

const ZONA_TONE: Record<Zona, string> = {
  imediatas: "border-success/30 bg-success/10 text-success",
  reserva: "border-info/30 bg-info/10 text-info",
  demais: "border-border bg-muted text-muted-foreground",
  fora: "border-destructive/30 bg-destructive/10 text-destructive",
}

function Page() {
  const { data, error, refetch, isPending } = useQuery(painelQuery)
  if (isPending) return <LoadingSkeleton />
  if (error || !data) return <ErrorState error={error} onRetry={() => void refetch()} />

  const { candidato, classificacao: cl, notas, vagas } = data
  const primeiroNome = candidato.nome.split(" ")[0]
  const pctSuperados = cl?.superados && cl.superados.denominador > 0 ? (cl.superados.numerador / cl.superados.denominador) * 100 : null
  const totalVagas = vagas ? vagas.vagas.ampla + vagas.vagas.negros + vagas.vagas.pcd : null
  const totalReserva = vagas ? vagas.cadastroReserva.ampla + vagas.cadastroReserva.negros + vagas.cadastroReserva.pcd : null

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Meu painel</h1>
      {/* Saudação */}
      <Card className="flex-row items-center gap-4 px-4 py-4 md:px-5">
        <div className="bg-primary/15 text-primary grid size-12 shrink-0 place-items-center rounded-full" aria-hidden="true">
          <UserRoundIcon className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold tracking-tight md:text-xl">Olá, {primeiroNome}!</p>
          <p className="text-muted-foreground truncate text-sm">
            {candidato.cargoNome} · Inscrição <span className="tabular">{candidato.inscricaoMascarada}</span>
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <StatusBadge situacao={candidato.situacao} short={false} />
            {candidato.modalidades
              .filter((m) => m !== "ampla")
              .map((m) => (
                <Badge key={m} variant="outline">
                  {MODALIDADE_LABEL[m]}
                </Badge>
              ))}
          </div>
        </div>
        <EtapaChip etapa={data.etapaAtual} proxima={data.proximaEtapa} />
      </Card>

      {/* Indicadores principais */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Classificação atual"
          icon={TrophyIcon}
          tone="primary"
          value={cl?.atual ? `${formatInt(cl.atual)}º` : null}
          hint={
            cl?.atual ? (
              <span className="flex flex-wrap items-center gap-x-2">
                {cl.conquistadas !== null && (
                  <span>
                    <PositionChange value={cl.conquistadas} /> desde o início
                  </span>
                )}
                {cl.empatePendente && <EmpateHint />}
              </span>
            ) : undefined
          }
        />
        <MetricCard label="Nota objetiva" value={notas?.objetiva != null ? formatScore(notas.objetiva) : null} />
        <MetricCard label="Nota discursiva" value={notas?.discursiva != null ? formatScore(notas.discursiva) : null} />
        <MetricCard label="Nota total" tone="primary" value={notas?.total != null ? formatScore(notas.total) : null} hint="Objetivas + discursiva" />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {/* Distância das vagas */}
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Sua distância das vagas</CardTitle>
            <CardDescription>Calculada sobre a classificação recalculada pela plataforma.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 px-4">
            {cl?.atual ? (
              <>
                <LinhaDistancia
                  icon={TargetIcon}
                  label={`Vagas imediatas${totalVagas ? ` (${formatInt(totalVagas)})` : ""}`}
                  valor={cl.distanciaImediatas}
                />
                <LinhaDistancia
                  icon={FlagIcon}
                  label={`Cadastro de reserva${totalReserva ? ` (${formatInt(totalReserva)})` : ""}`}
                  valor={totalReserva === 0 ? null : cl.distanciaReserva}
                  vazio={totalReserva === 0 ? "Não previsto no edital" : undefined}
                />
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Badge variant="outline" className={cn("font-medium", ZONA_TONE[cl.zona])}>
                    {ZONA_LABEL[cl.zona]}
                  </Badge>
                  {cl.zonaModalidade && cl.zonaModalidade !== "ampla" && (
                    <span className="text-muted-foreground text-xs">pela lista de {MODALIDADE_LABEL[cl.zonaModalidade]}</span>
                  )}
                </div>
                {(cl.posicaoPcd || cl.posicaoNegros || cl.oficial) && (
                  <dl className="text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 pt-1 text-xs sm:grid-cols-3">
                    {cl.oficial && <Info label="Classificação oficial" valor={`${formatInt(cl.oficial)}º`} />}
                    {cl.posicaoPcd && <Info label="Lista PcD" valor={`${formatInt(cl.posicaoPcd)}º`} />}
                    {cl.posicaoNegros && <Info label="Lista de negros" valor={`${formatInt(cl.posicaoNegros)}º`} />}
                  </dl>
                )}
              </>
            ) : (
              <p className="text-muted-foreground text-sm">
                {candidato.situacao === "eliminado"
                  ? "Você não está mais concorrendo segundo a última publicação oficial considerada."
                  : "Aguardando publicação."}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Desempenho */}
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Seu desempenho</CardTitle>
            <CardDescription>Entre os candidatos que ainda concorrem no cargo.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 px-4">
            {pctSuperados !== null && cl?.superados ? (
              <>
                <div className="flex items-end justify-between gap-2">
                  <span className="text-muted-foreground text-sm">Candidatos superados</span>
                  <span className="text-2xl font-semibold tabular">{formatPct(pctSuperados)}</span>
                </div>
                <Progress value={pctSuperados} className="[&>div]:bg-success h-2" aria-label="Percentual de candidatos superados" />
                <p className="text-muted-foreground text-xs tabular">
                  {formatInt(cl.superados.numerador)} de {formatInt(cl.superados.denominador)} concorrentes
                  {cl.classificados ? ` · ${formatInt(cl.classificados)} classificados` : ""}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground text-sm">Aguardando publicação.</p>
            )}
            {cl?.ultimaVariacao !== null && cl?.ultimaVariacao !== undefined && (
              <p className="text-sm">
                Última publicação: <PositionChange value={cl.ultimaVariacao} /> {Math.abs(cl.ultimaVariacao) === 1 ? "posição" : "posições"}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Evolução resumida */}
      <Card className="gap-2 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Evolução da classificação</CardTitle>
          <CardDescription>Posição após cada publicação oficial.</CardDescription>
          <CardAction>
            <Button asChild variant="ghost" size="sm">
              <Link to="/evolucao">
                Detalhes <ArrowRightIcon />
              </Link>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="px-2 md:px-4">
          <EvolucaoMiniChart pontos={data.evolucao} />
        </CardContent>
      </Card>

      <DataSourceIndicator fonte={data.fonte ? { titulo: data.fonte.titulo, url: data.fonte.url, atualizadoEm: data.ultimaAtualizacao } : null} />
    </div>
  )
}

function EtapaChip({ etapa, proxima }: { etapa: { nome: string; status: Parameters<typeof StageStatusBadge>[0]["status"] } | null; proxima: { nome: string; dataInicio: string | null } | null }) {
  if (!etapa && !proxima) return null
  return (
    <Link
      to="/cronograma"
      className="border-warning/30 bg-warning/10 text-warning hover:bg-warning/15 hidden max-w-[220px] shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs sm:flex"
    >
      <CalendarClockIcon className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block font-medium">{etapa ? "Etapa atual" : "Próxima etapa"}</span>
        <span className="text-foreground/90 block truncate">{etapa?.nome ?? proxima?.nome}</span>
        {!etapa && proxima?.dataInicio && <span className="block">{formatDate(proxima.dataInicio)}</span>}
      </span>
    </Link>
  )
}

function LinhaDistancia({ icon: Icon, label, valor, vazio }: { icon: typeof TargetIcon; label: string; valor: number | null; vazio?: string }) {
  return (
    <div className="bg-muted/40 flex items-center justify-between gap-3 rounded-md border px-3 py-2.5">
      <span className="flex min-w-0 items-center gap-2 text-sm">
        <Icon className="text-primary size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
      </span>
      <span className="shrink-0 text-sm font-semibold tabular">
        {vazio ? (
          <span className="text-muted-foreground text-xs font-normal">{vazio}</span>
        ) : valor === null ? (
          <span className="text-muted-foreground text-xs font-normal">Aguardando publicação</span>
        ) : valor === 0 ? (
          <span className="text-success">Dentro</span>
        ) : (
          `${formatInt(valor)} ${valor === 1 ? "posição" : "posições"}`
        )}
      </span>
    </div>
  )
}

function Info({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="text-foreground font-medium tabular">{valor}</dd>
    </div>
  )
}
