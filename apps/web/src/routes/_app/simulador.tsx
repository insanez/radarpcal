import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CENARIOS_PADRAO, simular, simularMultiplasEtapas, type EtapaSimulada } from "@radar/shared"
import { CalculatorIcon, InfoIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { MetricCard } from "@/components/metric-card"
import { PageHeader } from "@/components/page-header"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { painelQuery, visaoGeralQuery } from "@/features/candidato/queries"
import { sessaoQuery } from "@/features/sessao/queries"
import { formatInt, formatPct } from "@/lib/format"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_app/simulador")({
  component: Page,
})

/** Tudo é calculado no navegador. Nada digitado aqui é enviado ao servidor ou salvo. */
function Page() {
  const { data: sessao } = useQuery(sessaoQuery)
  // Visitantes não têm painel pessoal: as vagas vêm da visão geral do concurso.
  const { data: painel } = useQuery({ ...painelQuery, enabled: sessao?.visitante === false })
  const { data: geral } = useQuery({ ...visaoGeralQuery, enabled: sessao?.visitante === true })
  const vagas = painel?.vagas ?? geral?.cargos.find((c) => c.slug === sessao?.cargo)?.vagas
  const limites = useMemo(() => {
    const l: { id: string; label: string; valor: number }[] = []
    if (vagas) {
      const imediatas = vagas.vagas.ampla + vagas.vagas.negros + vagas.vagas.pcd
      const reserva = vagas.cadastroReserva.ampla + vagas.cadastroReserva.negros + vagas.cadastroReserva.pcd
      if (vagas.vagas.ampla > 0) l.push({ id: "ampla", label: `Vagas da ampla concorrência (${formatInt(vagas.vagas.ampla)})`, valor: vagas.vagas.ampla })
      if (imediatas > 0) l.push({ id: "imediatas", label: `Total de vagas imediatas (${formatInt(imediatas)})`, valor: imediatas })
      if (reserva > 0) l.push({ id: "reserva", label: `Vagas + cadastro de reserva (${formatInt(imediatas + reserva)})`, valor: imediatas + reserva })
    }
    l.push({ id: "personalizado", label: "Personalizado", valor: 0 })
    return l
  }, [vagas])

  const [posicao, setPosicao] = useState("")
  const [limiteId, setLimiteId] = useState("personalizado")
  const [limiteCustom, setLimiteCustom] = useState("")
  const [taxa, setTaxa] = useState(20)

  // Pré-preenche com a posição atual e o limite do edital quando disponíveis.
  useEffect(() => {
    if (painel?.classificacao?.atual && !posicao) setPosicao(String(painel.classificacao.atual))
    if (limites.length > 1 && limiteId === "personalizado" && !limiteCustom) setLimiteId(limites[0]!.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [painel, limites])

  const pos = Number(posicao)
  const limite = limiteId === "personalizado" ? Number(limiteCustom) : (limites.find((l) => l.id === limiteId)?.valor ?? 0)
  const valido = Number.isInteger(pos) && pos >= 1 && Number.isInteger(limite) && limite >= 1
  const r = valido ? simular({ posicaoAtual: pos, limiteReferencia: limite, taxaEliminacao: taxa }) : null

  return (
    <div className="space-y-4">
      <PageHeader title="Simulador de classificação" description="Estime sua posição considerando eliminações de candidatos à sua frente nas próximas etapas." />
      <Alert>
        <InfoIcon />
        <AlertDescription>
          Simulação matemática, não uma probabilidade de aprovação. Os valores ficam só no seu navegador e não alteram nada no site.
        </AlertDescription>
      </Alert>

      <Tabs defaultValue="simples" className="gap-4">
        <TabsList>
          <TabsTrigger value="simples">Uma etapa</TabsTrigger>
          <TabsTrigger value="multiplas">Várias etapas</TabsTrigger>
        </TabsList>
        <TabsContent value="simples" className="space-y-4">
          <Card className="gap-4 py-4">
            <CardContent className="grid gap-4 px-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sim-pos">Sua posição atual</Label>
                <Input id="sim-pos" inputMode="numeric" value={posicao} onChange={(e) => setPosicao(e.target.value.replace(/\D/g, ""))} placeholder="Ex.: 180" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sim-limite">Limite de referência</Label>
                <div className="flex gap-2">
                  <Select value={limiteId} onValueChange={setLimiteId}>
                    <SelectTrigger id="sim-limite" className="min-w-0 flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {limites.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {limiteId === "personalizado" && (
                    <Input
                      className="w-28"
                      inputMode="numeric"
                      aria-label="Limite personalizado"
                      placeholder="Posição"
                      value={limiteCustom}
                      onChange={(e) => setLimiteCustom(e.target.value.replace(/\D/g, ""))}
                    />
                  )}
                </div>
              </div>
              <div className="space-y-3 md:col-span-2">
                <div className="flex items-center justify-between">
                  <Label id="sim-taxa-label">Eliminação dos candidatos à sua frente</Label>
                  <span className="bg-muted rounded-md px-2 py-0.5 text-sm font-semibold tabular">{formatPct(taxa, 0)}</span>
                </div>
                <Slider value={[taxa]} min={0} max={70} step={1} onValueChange={(v) => setTaxa(v[0] ?? 0)} aria-labelledby="sim-taxa-label" />
                <div className="text-muted-foreground flex justify-between text-xs tabular">
                  {[0, 10, 20, 30, 40, 50, 60, 70].map((n) => (
                    <span key={n}>{n}%</span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {CENARIOS_PADRAO.map((c) => (
                    <Button key={c.id} size="sm" variant={taxa === c.taxaEliminacao ? "default" : "outline"} onClick={() => setTaxa(c.taxaEliminacao)}>
                      {c.nome} ({c.taxaEliminacao}%)
                    </Button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard
              label="Posição projetada"
              tone={r?.dentroDoLimite ? "positive" : "primary"}
              value={r ? `${formatInt(r.posicaoProjetada)}º` : "—"}
              hint={r ? (r.dentroDoLimite ? "Dentro do limite escolhido" : "Fora do limite escolhido") : "Informe posição e limite"}
            />
            <MetricCard label="Posições conquistadas" value={r ? formatInt(r.posicoesConquistadas) : "—"} hint={r ? `de ${formatInt(r.candidatosAFrente)} candidatos à frente` : undefined} />
            <MetricCard label="Distância do limite" value={r ? formatInt(r.distanciaLimite) : "—"} hint={r && r.distanciaLimite > 0 ? "posições após a simulação" : undefined} />
            <MetricCard
              label="Eliminação necessária"
              tone="warning"
              value={r ? (r.eliminacaoNecessaria === 0 ? "0%" : formatPct(r.percentualNecessario)) : "—"}
              hint={r ? (r.eliminacaoNecessaria === 0 ? "Você já está dentro do limite" : `${formatInt(r.eliminacaoNecessaria)} candidatos à frente precisariam sair`) : undefined}
            />
          </div>

          {valido && (
            <Card className="gap-0 overflow-hidden py-0">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead>Cenário</TableHead>
                    <TableHead className="text-right">Eliminação</TableHead>
                    <TableHead className="text-right">Posição projetada</TableHead>
                    <TableHead className="text-right">Distância do limite</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {CENARIOS_PADRAO.map((c) => {
                    const s = simular({ posicaoAtual: pos, limiteReferencia: limite, taxaEliminacao: c.taxaEliminacao })
                    return (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.nome}</TableCell>
                        <TableCell className="text-right tabular">{c.taxaEliminacao}%</TableCell>
                        <TableCell className={cn("text-right font-semibold tabular", s.dentroDoLimite && "text-success")}>{formatInt(s.posicaoProjetada)}º</TableCell>
                        <TableCell className="text-right tabular">{s.distanciaLimite === 0 ? "Dentro" : formatInt(s.distanciaLimite)}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
          <Formulas />
        </TabsContent>

        <TabsContent value="multiplas">
          <MultiplasEtapas posicaoInicial={valido ? pos : (painel?.classificacao?.atual ?? null)} limite={valido ? limite : null} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function MultiplasEtapas({ posicaoInicial, limite }: { posicaoInicial: number | null; limite: number | null }) {
  const [etapas, setEtapas] = useState<EtapaSimulada[]>([
    { nome: "Exames médicos", taxaEliminacao: 10 },
    { nome: "Capacidade física", taxaEliminacao: 8 },
    { nome: "Avaliação psicológica", taxaEliminacao: 3 },
    { nome: "Investigação social", taxaEliminacao: 2 },
  ])
  if (!posicaoInicial) {
    return <p className="text-muted-foreground text-sm">Informe sua posição na aba "Uma etapa".</p>
  }
  const r = simularMultiplasEtapas(posicaoInicial, etapas)
  const atualizar = (i: number, patch: Partial<EtapaSimulada>) => setEtapas((cur) => cur.map((e, j) => (j === i ? { ...e, ...patch } : e)))
  return (
    <div className="space-y-4">
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Etapas e taxas estimadas</CardTitle>
          <CardDescription>As taxas são aplicadas em sequência sobre quem continua à sua frente (10% e 10% resultam em 19%, não 20%).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 px-4">
          {etapas.map((e, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input value={e.nome} onChange={(ev) => atualizar(i, { nome: ev.target.value })} aria-label={`Nome da etapa ${i + 1}`} className="min-w-0 flex-1" maxLength={40} />
              <div className="relative w-24">
                <Input
                  inputMode="decimal"
                  value={String(e.taxaEliminacao)}
                  onChange={(ev) => atualizar(i, { taxaEliminacao: Math.min(100, Number(ev.target.value.replace(",", ".")) || 0) })}
                  aria-label={`Taxa de eliminação da etapa ${i + 1}`}
                  className="pr-6 text-right tabular"
                />
                <span className="text-muted-foreground absolute top-1/2 right-2 -translate-y-1/2 text-sm">%</span>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setEtapas((cur) => cur.filter((_, j) => j !== i))} aria-label={`Remover etapa ${i + 1}`}>
                <Trash2Icon />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setEtapas((cur) => [...cur, { nome: `Etapa ${cur.length + 1}`, taxaEliminacao: 5 }])} disabled={etapas.length >= 10}>
            <PlusIcon /> Adicionar etapa
          </Button>
        </CardContent>
      </Card>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <MetricCard label="Posição inicial" value={`${formatInt(posicaoInicial)}º`} />
        <MetricCard label="Posição projetada" tone={limite && r.posicaoFinal <= limite ? "positive" : "primary"} value={`${formatInt(r.posicaoFinal)}º`} hint={limite ? (r.posicaoFinal <= limite ? "Dentro do limite" : `${formatInt(r.posicaoFinal - limite)} posições do limite`) : undefined} />
        <MetricCard label="Eliminação acumulada" value={formatPct(r.taxaAcumulada)} hint="dos candidatos à sua frente" />
      </div>
      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>Etapa</TableHead>
              <TableHead className="text-right">À frente antes</TableHead>
              <TableHead className="text-right">Eliminados</TableHead>
              <TableHead className="text-right">Posição após</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {r.passos.map((p, i) => (
              <TableRow key={i}>
                <TableCell className="font-medium">{p.nome}</TableCell>
                <TableCell className="text-right tabular">{formatInt(p.aFrenteAntes)}</TableCell>
                <TableCell className="text-destructive text-right tabular">{formatInt(p.eliminados)}</TableCell>
                <TableCell className="text-right font-semibold tabular">{formatInt(p.posicaoProjetada)}º</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  )
}

function Formulas() {
  return (
    <details className="text-muted-foreground rounded-lg border px-4 py-3 text-sm">
      <summary className="text-foreground cursor-pointer font-medium">
        <CalculatorIcon className="mr-1.5 inline size-4" aria-hidden="true" />
        Como o cálculo é feito
      </summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Candidatos à frente = posição atual − 1</li>
        <li>Posições conquistadas = candidatos à frente × taxa de eliminação (arredondado)</li>
        <li>Posição projetada = posição atual − posições conquistadas</li>
        <li>Eliminação necessária = (posição atual − limite) ÷ candidatos à frente</li>
        <li>Considera apenas candidatos à sua frente. Não prevê eliminações de quem está atrás nem recursos.</li>
      </ul>
    </details>
  )
}
