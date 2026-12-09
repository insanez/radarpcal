import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CARGO_LABEL, MODALIDADE_LABEL, ETAPAS_SENSIVEIS, type CargoSlug, type TipoEtapa } from "@radar/shared"
import { BarChart3Icon, InfoIcon } from "lucide-react"
import { useState } from "react"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Label, Pie, PieChart, XAxis, YAxis } from "recharts"
import { DataSourceIndicator } from "@/components/data-source-indicator"
import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { MetricCard } from "@/components/metric-card"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { comparativoQuery, estatisticasQuery } from "@/features/candidato/queries"
import type { Estatisticas, ResumoNotas } from "@/features/candidato/types"
import { sessaoQuery } from "@/features/sessao/queries"
import { formatDate, formatInt, formatPct, formatScore } from "@/lib/format"

export const Route = createFileRoute("/_app/estatisticas")({
  component: Page,
})

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null)

function Page() {
  const { data: sessao } = useSuspenseQuery(sessaoQuery)
  const [cargo, setCargo] = useState<CargoSlug>(sessao?.cargo ?? "agente")
  const { data, error, isPending, refetch } = useQuery(estatisticasQuery(cargo))

  return (
    <div className="space-y-4">
      <PageHeader
        title="Estatísticas do concurso"
        description="Indicadores calculados sobre os candidatos monitorados, sempre com o denominador e a fonte."
        actions={
          <ToggleGroup type="single" variant="outline" size="sm" value={cargo} onValueChange={(v) => v && setCargo(v as CargoSlug)} aria-label="Cargo">
            <ToggleGroupItem value="agente">{CARGO_LABEL.agente}</ToggleGroupItem>
            <ToggleGroupItem value="escrivao">{CARGO_LABEL.escrivao}</ToggleGroupItem>
          </ToggleGroup>
        }
      />
      <Tabs defaultValue="geral" className="gap-4">
        <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
          <TabsTrigger value="geral">Visão geral</TabsTrigger>
          <TabsTrigger value="etapas">Eliminação por etapa</TabsTrigger>
          <TabsTrigger value="distribuicao">Distribuição de notas</TabsTrigger>
          <TabsTrigger value="comparativos">Comparativos</TabsTrigger>
        </TabsList>
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isPending ? (
          <LoadingSkeleton variant="cards" />
        ) : !data.atual ? (
          <EmptyState icon={BarChart3Icon} title="Aguardando publicação" description="As estatísticas aparecem após a primeira lista oficial importada." />
        ) : (
          <>
            <TabsContent value="geral">
              <VisaoGeral data={data} />
            </TabsContent>
            <TabsContent value="etapas">
              <PorEtapa data={data} />
            </TabsContent>
            <TabsContent value="distribuicao">
              <Distribuicao data={data} />
            </TabsContent>
            <TabsContent value="comparativos">
              <Comparativos />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  )
}

function VisaoGeral({ data }: { data: Estatisticas }) {
  const a = data.atual!
  const eliminados = a.porSituacao.eliminado + a.porSituacao.ausente + a.porSituacao.desistente
  const taxa = pct(eliminados, a.totalMonitorados)
  const historico = data.historico.map((h) => ({ ...h, rotulo: `${h.numero}` }))
  const situacaoConfig = {
    concorrendo: { label: "Concorrendo", color: "var(--success)" },
    eliminados: { label: "Fora da disputa", color: "var(--destructive)" },
    pendentes: { label: "Pendentes", color: "var(--warning)" },
  } satisfies ChartConfig
  const pendentes = a.porSituacao.pendente + a.porSituacao.aguardando
  const pizza = [
    { chave: "concorrendo", valor: a.concorrendo - pendentes, fill: "var(--color-concorrendo)" },
    { chave: "eliminados", valor: eliminados, fill: "var(--color-eliminados)" },
    { chave: "pendentes", valor: pendentes, fill: "var(--color-pendentes)" },
  ].filter((p) => p.valor > 0)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Candidatos monitorados" value={formatInt(a.totalMonitorados)} hint="Presentes em ao menos uma lista oficial" />
        <MetricCard label="Concorrendo" tone="positive" value={formatInt(a.concorrendo)} hint={`${formatPct(pct(a.concorrendo, a.totalMonitorados))} dos monitorados`} />
        <MetricCard label="Fora da disputa" tone="negative" value={formatInt(eliminados)} hint="Eliminados, ausentes ou desistentes" />
        <MetricCard label="Taxa de eliminação" tone="negative" value={formatPct(taxa)} hint={`${formatInt(eliminados)} ÷ ${formatInt(a.totalMonitorados)}`} />
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="gap-2 py-4 lg:col-span-2">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Candidatos concorrendo por publicação</CardTitle>
            <CardDescription>Número de cada versão no eixo horizontal; passe o cursor para ver a publicação.</CardDescription>
          </CardHeader>
          <CardContent className="px-2 md:px-4">
            <ChartContainer config={{ concorrendo: { label: "Concorrendo", color: "var(--chart-1)" } }} className="aspect-auto h-[240px] w-full">
              <AreaChart data={historico} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="g-conc" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-concorrendo)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--color-concorrendo)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="rotulo" tickLine={false} axisLine={false} fontSize={11} />
                <YAxis tickLine={false} axisLine={false} width={44} fontSize={11} tickFormatter={(v: number) => formatInt(v)} />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      labelFormatter={(_, p) => {
                        const d = p?.[0]?.payload as (typeof historico)[number] | undefined
                        return d ? `${d.numero}. ${d.descricao} · ${formatDate(d.publicadaEm)}` : ""
                      }}
                    />
                  }
                />
                <Area dataKey="concorrendo" type="monotone" stroke="var(--color-concorrendo)" strokeWidth={2} fill="url(#g-conc)" dot={{ r: 2.5 }} />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Situação atual</CardTitle>
            <CardDescription>Base: {formatInt(a.totalMonitorados)} monitorados</CardDescription>
          </CardHeader>
          <CardContent className="px-4">
            <ChartContainer config={situacaoConfig} className="mx-auto aspect-square h-[180px]">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent nameKey="chave" hideLabel />} />
                <Pie data={pizza} dataKey="valor" nameKey="chave" innerRadius={58} outerRadius={80} strokeWidth={2}>
                  {pizza.map((p) => (
                    <Cell key={p.chave} fill={p.fill} />
                  ))}
                  <Label
                    content={({ viewBox }) =>
                      viewBox && "cx" in viewBox ? (
                        <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                          <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-2xl font-semibold">
                            {formatInt(a.concorrendo)}
                          </tspan>
                          <tspan x={viewBox.cx} y={(viewBox.cy ?? 0) + 20} className="fill-muted-foreground text-xs">
                            concorrendo
                          </tspan>
                        </text>
                      ) : null
                    }
                  />
                </Pie>
              </PieChart>
            </ChartContainer>
            <ul className="mt-2 space-y-1 text-sm">
              {pizza.map((p) => (
                <li key={p.chave} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full" style={{ background: situacaoConfig[p.chave as keyof typeof situacaoConfig].color }} />
                    {situacaoConfig[p.chave as keyof typeof situacaoConfig].label}
                  </span>
                  <span className="text-muted-foreground tabular">
                    {formatInt(p.valor)} ({formatPct(pct(p.valor, a.totalMonitorados))})
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Nota de corte observada</CardTitle>
            <CardDescription>Nota total do último candidato dentro das vagas na classificação recalculada.</CardDescription>
          </CardHeader>
          <CardContent className="px-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lista</TableHead>
                  <TableHead className="text-right">Vagas</TableHead>
                  <TableHead className="text-right">Corte</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {a.cortes
                  .filter((c) => (data.regras?.vagas[c.modalidade] ?? 0) > 0)
                  .map((c) => (
                    <TableRow key={c.modalidade}>
                      <TableCell>{MODALIDADE_LABEL[c.modalidade]}</TableCell>
                      <TableCell className="text-right tabular">{formatInt(data.regras?.vagas[c.modalidade])}</TableCell>
                      <TableCell className="text-right font-semibold tabular">{c.imediatas !== null ? formatScore(c.imediatas) : "Aguardando publicação"}</TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Notas de quem concorre</CardTitle>
            <CardDescription>Base: {formatInt(a.notasTotal.n)} candidatos com nota total</CardDescription>
          </CardHeader>
          <CardContent className="px-4">
            <ResumoTabela linhas={[["Total", a.notasTotal], ["Objetivas", a.notasObjetiva], ["Discursiva", a.notasDiscursiva]]} />
            {a.empatesPendentes > 0 && (
              <p className="text-muted-foreground mt-3 flex gap-1.5 text-xs">
                <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {formatInt(a.empatesPendentes)} candidatos têm empate na nota total que depende de critério não publicado nas listas (ex.: idade).
              </p>
            )}
          </CardContent>
        </Card>
      </div>
      <DataSourceIndicator fonte={a.fonte ? { titulo: a.fonte.titulo, url: a.fonte.url, atualizadoEm: a.versao.publicadaEm } : null} />
    </div>
  )
}

function ResumoTabela({ linhas }: { linhas: [string, ResumoNotas][] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead />
          <TableHead className="text-right">Média</TableHead>
          <TableHead className="text-right">Mediana</TableHead>
          <TableHead className="text-right">Maior</TableHead>
          <TableHead className="text-right">Menor</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {linhas.map(([nome, r]) => (
          <TableRow key={nome}>
            <TableCell className="font-medium">{nome}</TableCell>
            <TableCell className="text-right tabular">{formatScore(r.media)}</TableCell>
            <TableCell className="text-right tabular">{formatScore(r.mediana)}</TableCell>
            <TableCell className="text-right tabular">{formatScore(r.maior)}</TableCell>
            <TableCell className="text-right tabular">{formatScore(r.menor)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function PorEtapa({ data }: { data: Estatisticas }) {
  if (data.etapas.length === 0) return <EmptyState title="Aguardando publicação" />
  const grafico = data.etapas.map((e) => ({ nome: e.etapaNome, eliminados: e.eliminados + e.ausentes + e.desistentes, aprovados: e.aprovados }))
  return (
    <div className="space-y-4">
      <Card className="gap-2 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Saídas por etapa</CardTitle>
          <CardDescription>Considera o resultado definitivo de cada etapa (ou o provisório, se for o único publicado).</CardDescription>
        </CardHeader>
        <CardContent className="px-2 md:px-4">
          <ChartContainer
            config={{ aprovados: { label: "Seguiram", color: "var(--chart-1)" }, eliminados: { label: "Saíram", color: "var(--destructive)" } }}
            className="aspect-auto h-[260px] w-full"
          >
            <BarChart data={grafico} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="nome" tickLine={false} axisLine={false} fontSize={10} interval={0} tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)} />
              <YAxis tickLine={false} axisLine={false} width={44} fontSize={11} tickFormatter={(v: number) => formatInt(v)} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="aprovados" stackId="a" fill="var(--color-aprovados)" radius={[0, 0, 0, 0]} />
              <Bar dataKey="eliminados" stackId="a" fill="var(--color-eliminados)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>
      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>Etapa</TableHead>
              <TableHead className="text-right">Considerados</TableHead>
              <TableHead className="text-right">Seguiram</TableHead>
              <TableHead className="text-right">Saíram</TableHead>
              <TableHead className="text-right">Taxa de saída</TableHead>
              <TableHead className="hidden md:table-cell">Fonte</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.etapas.map((e) => {
              const saidas = e.eliminados + e.ausentes + e.desistentes
              const sensivel = ETAPAS_SENSIVEIS.includes(e.etapaTipo as TipoEtapa)
              return (
                <TableRow key={e.etapaId}>
                  <TableCell>
                    <span className="font-medium">{e.etapaNome}</span>
                    {e.tipoResultado === "provisorio" && <span className="text-warning ml-1 text-xs">(provisório)</span>}
                    {sensivel && <span className="text-muted-foreground block text-xs">Somente agregados; motivos individuais não são exibidos.</span>}
                  </TableCell>
                  <TableCell className="text-right tabular">{formatInt(e.convocados)}</TableCell>
                  <TableCell className="text-right tabular">{formatInt(e.aprovados)}</TableCell>
                  <TableCell className="text-destructive text-right tabular">{formatInt(saidas)}</TableCell>
                  <TableCell className="text-right font-medium tabular">
                    {formatPct(pct(saidas, e.convocados))}
                    <span className="text-muted-foreground block text-[11px] font-normal">
                      {formatInt(saidas)} ÷ {formatInt(e.convocados)}
                    </span>
                  </TableCell>
                  <TableCell className="hidden max-w-[260px] md:table-cell">
                    {e.fonte?.url ? (
                      <a href={e.fonte.url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-primary block truncate text-xs underline-offset-2 hover:underline">
                        {e.fonte.titulo}
                      </a>
                    ) : (
                      <span className="text-muted-foreground text-xs">{e.fonte?.titulo ?? "—"}</span>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </Card>
      <p className="text-muted-foreground text-xs">
        "Considerados" são os candidatos concorrendo quando a etapa foi publicada. Ausência em uma lista só conta como saída quando o edital determina
        (ex.: relação final de aptos).
      </p>
    </div>
  )
}

function Distribuicao({ data }: { data: Estatisticas }) {
  const a = data.atual!
  const hist = a.histogramaTotal.map((h) => ({ faixa: `${formatScore(h.inicio)}–${formatScore(h.fim)}`, quantidade: h.quantidade }))
  return (
    <div className="space-y-4">
      <Card className="gap-2 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Distribuição da nota total</CardTitle>
          <CardDescription>
            Faixas de {formatScore(a.larguraFaixa)} pontos · base: {formatInt(a.notasTotal.n)} candidatos concorrendo
          </CardDescription>
        </CardHeader>
        <CardContent className="px-2 md:px-4">
          <ChartContainer config={{ quantidade: { label: "Candidatos", color: "var(--chart-1)" } }} className="aspect-auto h-[280px] w-full">
            <BarChart data={hist} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="faixa" tickLine={false} axisLine={false} fontSize={10} />
              <YAxis tickLine={false} axisLine={false} width={40} fontSize={11} allowDecimals={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="quantidade" fill="var(--color-quantidade)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>
      <Card className="gap-2 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Percentis</CardTitle>
          <CardDescription>Ex.: P90 = nota que supera 90% dos candidatos concorrendo.</CardDescription>
        </CardHeader>
        <CardContent className="px-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead />
                {(["p10", "p25", "p50", "p75", "p90"] as const).map((p) => (
                  <TableHead key={p} className="text-right uppercase">
                    {p}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(
                [
                  ["Total", a.notasTotal],
                  ["Objetivas", a.notasObjetiva],
                  ["Discursiva", a.notasDiscursiva],
                ] as const
              ).map(([nome, r]) => (
                <TableRow key={nome}>
                  <TableCell className="font-medium">{nome}</TableCell>
                  {(["p10", "p25", "p50", "p75", "p90"] as const).map((p) => (
                    <TableCell key={p} className="text-right tabular">
                      {formatScore(r.percentis[p])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

function Comparativos() {
  const { data, isPending, error, refetch } = useQuery(comparativoQuery)
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (isPending) return <LoadingSkeleton variant="cards" />
  const linhas: { label: string; valor: (e: Estatisticas) => string }[] = [
    { label: "Monitorados", valor: (e) => formatInt(e.atual?.totalMonitorados) },
    { label: "Concorrendo", valor: (e) => formatInt(e.atual?.concorrendo) },
    {
      label: "Taxa de eliminação",
      valor: (e) =>
        e.atual ? formatPct(pct(e.atual.porSituacao.eliminado + e.atual.porSituacao.ausente + e.atual.porSituacao.desistente, e.atual.totalMonitorados)) : "Aguardando publicação",
    },
    { label: "Vagas imediatas", valor: (e) => formatInt(e.atual?.vagas.imediatas) },
    { label: "Concorrentes por vaga", valor: (e) => (e.atual && e.atual.vagas.imediatas > 0 ? (e.atual.concorrendo / e.atual.vagas.imediatas).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : "—") },
    { label: "Corte (ampla)", valor: (e) => formatScore(e.atual?.cortes.find((c) => c.modalidade === "ampla")?.imediatas ?? null) },
    { label: "Média da nota total", valor: (e) => formatScore(e.atual?.notasTotal.media ?? null) },
    { label: "Mediana da nota total", valor: (e) => formatScore(e.atual?.notasTotal.mediana ?? null) },
  ]
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Indicador</TableHead>
            <TableHead className="text-right">{CARGO_LABEL.agente}</TableHead>
            <TableHead className="text-right">{CARGO_LABEL.escrivao}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {linhas.map((l) => (
            <TableRow key={l.label}>
              <TableCell className="font-medium">{l.label}</TableCell>
              <TableCell className="text-right tabular">{l.valor(data.agente)}</TableCell>
              <TableCell className="text-right tabular">{l.valor(data.escrivao)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  )
}
