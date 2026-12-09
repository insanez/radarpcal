import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CARGO_LABEL } from "@radar/shared"
import { ActivityIcon, EyeIcon, RadioIcon, UsersIcon } from "lucide-react"
import { useState } from "react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { MetricCard } from "@/components/metric-card"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Progress } from "@/components/ui/progress"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { adminQuery } from "@/features/admin/api"
import { formatDateTime, formatInt } from "@/lib/format"

export const Route = createFileRoute("/admin/metricas")({
  component: Page,
})

type Periodo = "24h" | "7d" | "30d" | "90d"
interface Metricas {
  periodo: Periodo
  geradoEm: string
  agora: {
    online: number
    onlinePorCargo: Record<string, number>
    onlinePorPagina: { pagina: string; n: number }[]
    visualizacoesUltimaHora: number
    visualizacoesHoje: number
    visitantesHoje: number
  }
  serie: { periodo: string; visualizacoes: number; visitantes: number; agente: number; escrivao: number }[]
  agregacao: "hora" | "dia"
  paginas: { pagina: string; visualizacoes: number }[]
  cargos: { cargo: string; visitantes: number }[]
  totais: { visualizacoes: number; visitantesDiariosSomados: number | null }
}

const PAGINA_LABEL: Record<string, string> = {
  acesso: "Entradas (login)",
  painel: "Meu painel",
  ranking: "Ranking",
  estatisticas: "Estatísticas",
  evolucao: "Evolução",
  simulador: "Simulador",
  cronograma: "Cronograma",
  publicacoes: "Publicações",
  privacidade: "Privacidade",
}

const serieConfig = {
  agente: { label: CARGO_LABEL.agente, color: "var(--chart-1)" },
  escrivao: { label: CARGO_LABEL.escrivao, color: "var(--chart-3)" },
} satisfies ChartConfig

/** Rótulo local (America/Maceio) para horas e dias UTC agregados no servidor. */
function rotulo(periodo: string, agregacao: "hora" | "dia") {
  if (agregacao === "hora") {
    const d = new Date(`${periodo}:00:00Z`)
    return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Maceio" })
  }
  const d = new Date(`${periodo}T12:00:00Z`)
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })
}

function Page() {
  const [periodo, setPeriodo] = useState<Periodo>("24h")
  // Tempo real por consulta periódica (sem WebSockets): a cada 15 s enquanto a aba está aberta.
  const { data, error, isPending, refetch, dataUpdatedAt } = useQuery(adminQuery<Metricas>("/metricas", { periodo }, { refetchInterval: 15_000 }))

  return (
    <div className="space-y-4">
      <PageHeader
        title="Métricas de acesso"
        description="Dados anônimos: nenhum acesso é ligado a candidato, inscrição ou IP."
        actions={
          <ToggleGroup type="single" variant="outline" size="sm" value={periodo} onValueChange={(v) => v && setPeriodo(v as Periodo)} aria-label="Período">
            <ToggleGroupItem value="24h">24 horas</ToggleGroupItem>
            <ToggleGroupItem value="7d">7 dias</ToggleGroupItem>
            <ToggleGroupItem value="30d">30 dias</ToggleGroupItem>
            <ToggleGroupItem value="90d">90 dias</ToggleGroupItem>
          </ToggleGroup>
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <LoadingSkeleton variant="cards" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard
              label="Online agora"
              icon={RadioIcon}
              tone="positive"
              value={
                <span className="inline-flex items-center gap-2">
                  <span className="relative flex size-2.5">
                    <span className="bg-success absolute inline-flex size-full animate-ping rounded-full opacity-60" />
                    <span className="bg-success relative inline-flex size-2.5 rounded-full" />
                  </span>
                  {formatInt(data.agora.online)}
                </span>
              }
              hint={Object.entries(data.agora.onlinePorCargo)
                .map(([k, v]) => `${CARGO_LABEL[k as keyof typeof CARGO_LABEL] ?? k}: ${formatInt(v)}`)
                .join(" · ") || "Ativos nos últimos 5 minutos"}
            />
            <MetricCard label="Visualizações na última hora" icon={ActivityIcon} value={formatInt(data.agora.visualizacoesUltimaHora)} />
            <MetricCard label="Visualizações hoje" icon={EyeIcon} value={formatInt(data.agora.visualizacoesHoje)} hint="Desde 00h (horário de Alagoas)" />
            <MetricCard label="Visitantes únicos hoje" icon={UsersIcon} value={formatInt(data.agora.visitantesHoje)} />
          </div>

          <Card className="gap-2 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">Visualizações por {data.agregacao === "hora" ? "hora" : "dia"}</CardTitle>
              <CardDescription>
                {formatInt(data.totais.visualizacoes)} no período
                {data.totais.visitantesDiariosSomados !== null && ` · ${formatInt(data.totais.visitantesDiariosSomados)} visitantes-dia`}
              </CardDescription>
            </CardHeader>
            <CardContent className="px-2 md:px-4">
              <ChartContainer config={serieConfig} className="aspect-auto h-[280px] w-full">
                <BarChart data={data.serie.map((s) => ({ ...s, rotulo: rotulo(s.periodo, data.agregacao) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="rotulo" tickLine={false} axisLine={false} fontSize={10} minTickGap={16} />
                  <YAxis tickLine={false} axisLine={false} width={40} fontSize={11} allowDecimals={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  <Bar dataKey="agente" stackId="v" fill="var(--color-agente)" />
                  <Bar dataKey="escrivao" stackId="v" fill="var(--color-escrivao)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base">Páginas mais vistas</CardTitle>
                <CardDescription>No período selecionado</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 px-4">
                {data.paginas.length === 0 && <p className="text-muted-foreground text-sm">Nenhum acesso no período.</p>}
                {data.paginas.map((p) => (
                  <div key={p.pagina} className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span>{PAGINA_LABEL[p.pagina] ?? p.pagina}</span>
                      <span className="text-muted-foreground tabular">{formatInt(p.visualizacoes)}</span>
                    </div>
                    <Progress value={(p.visualizacoes / (data.paginas[0]?.visualizacoes || 1)) * 100} className="h-1.5" />
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base">Agora, por página</CardTitle>
                <CardDescription>Onde estão os visitantes online</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 px-4">
                {data.agora.onlinePorPagina.length === 0 ? (
                  <p className="text-muted-foreground text-sm">Ninguém online neste momento.</p>
                ) : (
                  data.agora.onlinePorPagina.map((p) => (
                    <div key={p.pagina} className="flex justify-between text-sm">
                      <span>{PAGINA_LABEL[p.pagina] ?? p.pagina}</span>
                      <span className="font-medium tabular">{formatInt(p.n)}</span>
                    </div>
                  ))
                )}
                <p className="text-muted-foreground pt-2 text-xs">
                  Atualizado automaticamente a cada 15 s · última leitura {formatDateTime(new Date(dataUpdatedAt).toISOString())}
                </p>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
