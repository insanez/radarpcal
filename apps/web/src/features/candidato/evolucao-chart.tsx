import { CartesianGrid, LabelList, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { EmptyState } from "@/components/empty-state"
import { formatDate, formatInt } from "@/lib/format"
import { LineChartIcon } from "lucide-react"

const config = {
  posicao: { label: "Posição", color: "var(--chart-1)" },
} satisfies ChartConfig

interface Ponto {
  numero: number
  descricao: string
  publicadaEm: string
  posicao: number | null
}

/** Abrevia descrições longas das publicações para o eixo X. */
function rotulo(d: string) {
  return d
    .replace(/^Resultado (provisório|final) (na|nas|nos|no) /i, (_, t: string) => (t.toLowerCase() === "final" ? "" : "Prov. "))
    .replace(/^Convocação para (a|o|os|as) /i, "Conv. ")
    .replace(/prova de capacidade física/i, "TAF")
    .replace(/prova prática de digitação/i, "Digitação")
    .replace(/avaliação psicológica/i, "Psicológica")
    .replace(/investigação social/i, "Invest. social")
    .replace(/Curso de Formação Profissional/i, "Curso de formação")
    .replace(/^./, (c) => c.toUpperCase())
}

/**
 * Evolução com eixo Y invertido: subir no gráfico = melhorar de posição.
 */
export function EvolucaoMiniChart({ pontos, height = 220, referencias }: { pontos: Ponto[]; height?: number; referencias?: { valor: number; label: string }[] }) {
  const dados = pontos.map((p) => ({ ...p, rotulo: rotulo(p.descricao) }))
  if (!dados.some((p) => p.posicao !== null)) {
    return <EmptyState icon={LineChartIcon} title="Aguardando publicação" description="A evolução aparece após a primeira classificação publicada." className="py-8" />
  }
  const poucos = dados.length <= 8
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      <LineChart data={dados} margin={{ top: 22, right: 18, left: 4, bottom: 4 }} accessibilityLayer>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="numero" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(n: number) => `${n}`} fontSize={11} />
        <YAxis
          reversed
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          width={44}
          fontSize={11}
          domain={[(min: number) => Math.max(1, Math.floor(min - Math.max(1, min * 0.1))), (max: number) => Math.ceil(max + Math.max(1, max * 0.05))]}
          tickFormatter={(v: number) => (v >= 1 ? `${formatInt(Math.round(v))}º` : "")}
        />
        {referencias?.map((r) => (
          <ReferenceLine key={r.label} y={r.valor} stroke="var(--success)" strokeDasharray="4 4" label={{ value: r.label, position: "insideTopRight", fontSize: 10, fill: "var(--success)" }} />
        ))}
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(_, p) => {
                const d = p?.[0]?.payload as (typeof dados)[number] | undefined
                return d ? `${d.numero}. ${d.descricao} · ${formatDate(d.publicadaEm)}` : ""
              }}
              formatter={(v) => (
                <span className="flex w-full justify-between gap-4">
                  <span className="text-muted-foreground">Posição</span>
                  <span className="font-medium tabular">{v == null ? "—" : `${formatInt(Number(v))}º`}</span>
                </span>
              )}
            />
          }
        />
        <Line dataKey="posicao" type="monotone" stroke="var(--color-posicao)" strokeWidth={2.25} dot={{ r: 3.5, fill: "var(--color-posicao)" }} activeDot={{ r: 5 }} connectNulls>
          {poucos && <LabelList dataKey="posicao" position="top" offset={10} fontSize={11} className="fill-foreground" formatter={(v: unknown) => (v == null ? "" : `${formatInt(Number(v))}º`)} />}
        </Line>
      </LineChart>
    </ChartContainer>
  )
}
