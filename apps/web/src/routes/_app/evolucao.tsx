import { useQuery } from "@tanstack/react-query"
import { createFileRoute, redirect } from "@tanstack/react-router"
import { ExternalLinkIcon, LineChartIcon } from "lucide-react"
import { useState } from "react"
import { EmpateHint } from "@/components/empate-hint"
import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { MetricCard } from "@/components/metric-card"
import { PageHeader } from "@/components/page-header"
import { PositionChange } from "@/components/position-change"
import { StatusBadge } from "@/components/status-badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EvolucaoMiniChart } from "@/features/candidato/evolucao-chart"
import { compararQuery, evolucaoQuery } from "@/features/candidato/queries"
import type { Comparacao } from "@/features/candidato/types"
import { formatDate, formatInt, formatScore, formatSigned } from "@/lib/format"

export const Route = createFileRoute("/_app/evolucao")({
  beforeLoad: ({ context }) => {
    if (context.sessao.visitante) throw redirect({ to: "/concurso", replace: true })
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(evolucaoQuery),
  pendingComponent: () => <LoadingSkeleton />,
  component: Page,
})

function Page() {
  const { data, error, isPending, refetch } = useQuery(evolucaoQuery)
  if (isPending) return <LoadingSkeleton />
  if (error || !data) return <ErrorState error={error} onRetry={() => void refetch()} />
  const { resumo, pontos } = data

  return (
    <div className="space-y-4">
      <PageHeader title="Evolução da classificação" description="Sua posição após cada publicação oficial. Subir no gráfico significa melhorar de posição." />
      {pontos.length === 0 ? (
        <EmptyState icon={LineChartIcon} title="Aguardando publicação" />
      ) : (
        <>
          <Card className="gap-2 py-4">
            <CardContent className="px-2 md:px-4">
              <EvolucaoMiniChart pontos={pontos} height={300} />
            </CardContent>
          </Card>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard label="Classificação inicial" value={resumo.inicial ? `${formatInt(resumo.inicial)}º` : null} />
            <MetricCard label="Classificação atual" tone="primary" value={resumo.atual ? `${formatInt(resumo.atual)}º` : null} />
            <MetricCard label="Melhor posição" value={resumo.melhor ? `${formatInt(resumo.melhor)}º` : null} />
            <MetricCard
              label="Avanço"
              tone={resumo.conquistadas && resumo.conquistadas > 0 ? "positive" : resumo.conquistadas && resumo.conquistadas < 0 ? "negative" : "default"}
              value={resumo.conquistadas !== null ? `${formatSigned(resumo.conquistadas)} ${Math.abs(resumo.conquistadas) === 1 ? "posição" : "posições"}` : null}
            />
          </div>
          <Card className="gap-0 overflow-hidden py-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>Publicação</TableHead>
                    <TableHead className="text-right">Posição</TableHead>
                    <TableHead className="text-right">Variação</TableHead>
                    <TableHead className="text-right">Nota total</TableHead>
                    <TableHead className="text-right">Corte</TableHead>
                    <TableHead className="text-right">Distância</TableHead>
                    <TableHead>Situação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...pontos].reverse().map((p) => (
                    <TableRow key={p.versaoId}>
                      <TableCell className="text-muted-foreground tabular">{p.numero}</TableCell>
                      <TableCell className="min-w-[220px]">
                        <span className="font-medium">{p.descricao}</span>
                        <span className="text-muted-foreground flex items-center gap-1 text-xs">
                          {formatDate(p.publicadaEm)}
                          {p.tipoResultado === "provisorio" && <span className="text-warning">· provisório</span>}
                          {p.publicacao?.url && (
                            <a href={p.publicacao.url} target="_blank" rel="noopener noreferrer" className="hover:text-primary inline-flex items-center gap-0.5" title={p.publicacao.titulo}>
                              · edital <ExternalLinkIcon className="size-3" />
                            </a>
                          )}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular">
                        <span className="inline-flex items-center gap-1">
                          {p.posicao ? `${formatInt(p.posicao)}º` : "—"}
                          {p.empatePendente && <EmpateHint compact />}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <PositionChange value={p.variacao} />
                      </TableCell>
                      <TableCell className="text-right tabular">{formatScore(p.notaTotal)}</TableCell>
                      <TableCell className="text-muted-foreground text-right tabular">{formatScore(p.corteImediatas)}</TableCell>
                      <TableCell className="text-right tabular">
                        {p.distanciaImediatas === null ? "—" : p.distanciaImediatas === 0 ? <span className="text-success">Dentro</span> : formatInt(p.distanciaImediatas)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge situacao={p.situacao} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
          {pontos.length >= 2 && <Comparador numeros={pontos.map((p) => ({ numero: p.numero, descricao: p.descricao }))} />}
        </>
      )}
    </div>
  )
}

function Comparador({ numeros }: { numeros: { numero: number; descricao: string }[] }) {
  const [a, setA] = useState(numeros[numeros.length - 2]!.numero)
  const [b, setB] = useState(numeros[numeros.length - 1]!.numero)
  const { data, isPending, error } = useQuery({ ...compararQuery(a, b), enabled: a !== b })
  const sel = (v: number, set: (n: number) => void, label: string) => (
    <Select value={String(v)} onValueChange={(x) => set(Number(x))}>
      <SelectTrigger className="w-full sm:w-[300px]" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {numeros.map((n) => (
          <SelectItem key={n.numero} value={String(n.numero)}>
            {n.numero}. {n.descricao}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-base">Comparar publicações</CardTitle>
        <CardDescription>Veja o que mudou entre duas versões do ranking.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {sel(a, setA, "Versão inicial")}
          <span className="text-muted-foreground text-center text-sm">→</span>
          {sel(b, setB, "Versão final")}
        </div>
        {a === b ? (
          <p className="text-muted-foreground text-sm">Escolha duas versões diferentes.</p>
        ) : error ? (
          <ErrorState error={error} />
        ) : isPending ? (
          <LoadingSkeleton variant="cards" />
        ) : (
          <ResultadoComparacao c={data} />
        )}
      </CardContent>
    </Card>
  )
}

function ResultadoComparacao({ c }: { c: Comparacao }) {
  const linhas: [string, (r: Comparacao["a"]) => string][] = [
    ["Sua posição", (r) => (r.candidato?.posicao ? `${formatInt(r.candidato.posicao)}º` : "—")],
    ["Sua nota total", (r) => formatScore(r.candidato?.nota_total ?? null)],
    ["Concorrendo", (r) => formatInt(r.concorrendo)],
    ["Corte (vagas imediatas)", (r) => formatScore(r.corteImediatas)],
    ["Média da nota total", (r) => formatScore(r.media)],
  ]
  return (
    <div className="space-y-3">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead />
            <TableHead className="text-right">Versão {c.a.numero}</TableHead>
            <TableHead className="text-right">Versão {c.b.numero}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {linhas.map(([l, f]) => (
            <TableRow key={l}>
              <TableCell className="font-medium">{l}</TableCell>
              <TableCell className="text-right tabular">{f(c.a)}</TableCell>
              <TableCell className="text-right tabular">{f(c.b)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {c.movimentacao && (
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
          {(
            [
              ["Subiram", c.movimentacao.subiram, "text-success"],
              ["Desceram", c.movimentacao.desceram, "text-destructive"],
              ["Mantiveram", c.movimentacao.mantiveram, ""],
              ["Saíram", c.movimentacao.sairam, "text-destructive"],
              ["Entraram", c.movimentacao.entraram, "text-info"],
            ] as const
          ).map(([l, v, cls]) => (
            <div key={l} className="bg-muted/40 rounded-md border px-3 py-2">
              <p className="text-muted-foreground text-xs">{l}</p>
              <p className={`font-semibold tabular ${cls}`}>{formatInt(v)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
