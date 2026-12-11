import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import { Link, createFileRoute } from "@tanstack/react-router"
import { CARGO_LABEL, type CargoSlug, type InfoCargo } from "@radar/shared"
import {
  BanknoteIcon,
  BarChart3Icon,
  CalendarClockIcon,
  ExternalLinkIcon,
  FileTextIcon,
  HourglassIcon,
  ListOrderedIcon,
  ScaleIcon,
  UsersIcon,
} from "lucide-react"
import { useState } from "react"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { MetricCard } from "@/components/metric-card"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { visaoGeralQuery } from "@/features/candidato/queries"
import type { VisaoGeral } from "@/features/candidato/types"
import { sessaoQuery } from "@/features/sessao/queries"
import { useCountdown } from "@/hooks/use-countdown"
import { formatDate, formatInt } from "@/lib/format"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_app/concurso")({
  loader: ({ context }) => context.queryClient.ensureQueryData(visaoGeralQuery),
  pendingComponent: () => <LoadingSkeleton />,
  component: Page,
})

const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10) // horário de Alagoas (UTC−3)

function Page() {
  const { data: sessao } = useSuspenseQuery(sessaoQuery)
  const [cargo, setCargo] = useState<CargoSlug>(sessao?.cargo ?? "agente")
  const { data, error, isPending, refetch } = useQuery(visaoGeralQuery)
  if (isPending) return <LoadingSkeleton />
  if (error || !data) return <ErrorState error={error} onRetry={() => void refetch()} />

  const { concurso, info } = data
  const c = data.cargos.find((x) => x.slug === cargo) ?? data.cargos[0]
  const ic: InfoCargo | null = info?.cargos[cargo] ?? null

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${concurso.nome} · ${concurso.orgao}`}
        description={
          <>
            Banca {concurso.banca}. Dados transcritos apenas de publicações oficiais. Em caso de divergência, prevalecem os documentos oficiais.
            {info?.atualizadoEm && <> Conferido em {formatDate(info.atualizadoEm)}.</>}
          </>
        }
        actions={
          <>
            {info?.paginaOficial && (
              <Button asChild variant="outline" size="sm">
                <a href={info.paginaOficial} target="_blank" rel="noopener noreferrer">
                  Página oficial <ExternalLinkIcon />
                </a>
              </Button>
            )}
            <ToggleGroup type="single" variant="outline" size="sm" value={cargo} onValueChange={(v) => v && setCargo(v as CargoSlug)} aria-label="Cargo">
              <ToggleGroupItem value="agente">{CARGO_LABEL.agente}</ToggleGroupItem>
              <ToggleGroupItem value="escrivao">{CARGO_LABEL.escrivao}</ToggleGroupItem>
            </ToggleGroup>
          </>
        }
      />

      {!data.temResultados && <AguardandoResultados data={data} />}
      {info?.situacao && data.temResultados && <p className="text-muted-foreground text-sm">{info.situacao}</p>}

      {/* Números do cargo */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Vagas imediatas"
          icon={UsersIcon}
          value={ic ? formatInt(ic.vagas.imediatas.total) : c?.vagas ? formatInt(c.vagas.vagas.ampla + c.vagas.vagas.negros + c.vagas.vagas.pcd) : null}
          hint={
            ic
              ? `AC ${ic.vagas.imediatas.ac} · PcD ${ic.vagas.imediatas.pcd} · PPIQ ${ic.vagas.imediatas.ppiq}`
              : c?.vagas
                ? `Ampla ${c.vagas.vagas.ampla} · Negros ${c.vagas.vagas.negros} · PcD ${c.vagas.vagas.pcd}`
                : undefined
          }
        />
        <MetricCard
          label="Cadastro de reserva"
          icon={UsersIcon}
          value={
            ic
              ? formatInt(ic.vagas.cadastroReserva.total)
              : c?.vagas
                ? formatInt(c.vagas.cadastroReserva.ampla + c.vagas.cadastroReserva.negros + c.vagas.cadastroReserva.pcd)
                : null
          }
          hint={ic ? `AC ${ic.vagas.cadastroReserva.ac} · PcD ${ic.vagas.cadastroReserva.pcd} · PPIQ ${ic.vagas.cadastroReserva.ppiq}` : undefined}
        />
        <MetricCard
          label="Inscritos"
          icon={UsersIcon}
          value={ic?.inscritos ? formatInt(ic.inscritos.total) : null}
          hint={
            ic?.inscritos
              ? `${formatInt(ic.inscritos.autodeclaradosPcd)} PcD e ${formatInt(ic.inscritos.autodeclaradosPpiq)} PPIQ autodeclarados (${formatDate(ic.inscritos.data)})`
              : undefined
          }
        />
        <MetricCard
          label="Inscritos por vaga imediata"
          icon={ScaleIcon}
          value={ic?.inscritos ? (ic.inscritos.total / ic.vagas.imediatas.total).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : null}
          hint={ic?.inscritos ? "Cálculo da plataforma: inscritos ÷ vagas imediatas" : undefined}
        />
      </div>

      {/* Resultados */}
      <Card className="gap-3">
        <CardHeader>
          <CardTitle className="text-base">Resultados de {CARGO_LABEL[cargo]}</CardTitle>
          <CardDescription>
            {c?.versaoAtiva
              ? `Última publicação importada: ${c.versaoAtiva.descricao} (${formatDate(c.versaoAtiva.publicadaEm)}).`
              : "Nenhum resultado foi publicado ainda. Os números aparecem aqui assim que a banca divulgar a primeira lista."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Candidatos concorrendo" value={c?.concorrendo != null ? formatInt(c.concorrendo) : null} className="shadow-none" />
          <MetricCard
            label="Aprovados para correção da discursiva"
            value={ic ? formatInt(ic.aprovadosObjetivas.ac + ic.aprovadosObjetivas.pcd + ic.aprovadosObjetivas.ppiq) : null}
            hint={ic ? `Limite do edital: AC ${ic.aprovadosObjetivas.ac} · PcD ${ic.aprovadosObjetivas.pcd} · PPIQ ${ic.aprovadosObjetivas.ppiq}` : undefined}
            className="shadow-none"
          />
          <MetricCard label="Etapa atual" value={c?.etapaAtual?.nome ?? null} className="shadow-none [&_div.text-xl]:text-base" />
          <MetricCard label="Notas de corte" value={c?.versaoAtiva ? "Ver estatísticas" : null} className="shadow-none [&_div.text-xl]:text-base" />
        </CardContent>
        {c?.versaoAtiva && (
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link to="/ranking">
                <ListOrderedIcon /> Ranking geral
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/estatisticas">
                <BarChart3Icon /> Estatísticas e cortes
              </Link>
            </Button>
          </CardContent>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {ic && (
          <Card className="gap-3">
            <CardHeader>
              <CardTitle className="text-base">{ic.nomeOficial}</CardTitle>
              <CardDescription>{ic.vagas.fonte}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>
                <span className="text-muted-foreground">Requisitos: </span>
                {ic.requisitos}
              </p>
              <p className="flex items-center gap-1.5">
                <BanknoteIcon className="text-muted-foreground size-4" aria-hidden="true" />
                {ic.remuneracao} · {ic.jornada}
              </p>
            </CardContent>
          </Card>
        )}
        {info && (
          <Card className="gap-3">
            <CardHeader>
              <CardTitle className="text-base">Provas</CardTitle>
              <CardDescription>
                {formatDate(info.provas.data)} em {info.provas.cidades}. {info.provas.horario}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {info.provas.itens.map((p) => (
                <p key={p.codigo}>
                  <Badge variant="secondary" className="mr-1.5">
                    {p.codigo}
                  </Badge>
                  <strong>{p.nome}.</strong> <span className="text-muted-foreground">{p.detalhe}</span>
                </p>
              ))}
              <p className="text-muted-foreground text-xs">Fonte: {info.provas.fonte}</p>
            </CardContent>
          </Card>
        )}
        {info && (
          <Card className="gap-3 lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Regras de aprovação e classificação</CardTitle>
              <CardDescription>Fonte: {info.regras.fonte}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm md:grid-cols-3">
              <ListaRegras titulo="Notas mínimas" itens={info.regras.notasMinimas} />
              <ListaRegras titulo="Nota final" itens={info.regras.notaFinal} />
              <ListaRegras titulo="Desempate (nesta ordem)" itens={info.regras.desempate} ordenada />
            </CardContent>
          </Card>
        )}
      </div>

      {info && <CronogramaEdital data={data} />}

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/publicacoes">
            <FileTextIcon /> Documentos oficiais
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to="/cronograma">
            <CalendarClockIcon /> Etapas do concurso
          </Link>
        </Button>
      </div>
    </div>
  )
}

function AguardandoResultados({ data }: { data: VisaoGeral }) {
  const prox = data.info?.proximaPublicacao ?? null
  const contagem = useCountdown(prox?.dataPrevista ?? null)
  return (
    <Card className="border-warning/40 bg-warning/5 flex-row items-start gap-3 px-4 py-4">
      <span className="bg-warning/15 text-warning grid size-10 shrink-0 place-items-center rounded-full" aria-hidden="true">
        <HourglassIcon className="size-5" />
      </span>
      <div className="min-w-0 space-y-1 text-sm">
        <p className="font-semibold">Resultados: aguardando publicação</p>
        {data.info?.situacao && <p className="text-muted-foreground">{data.info.situacao}</p>}
        {prox && (
          <p>
            Próxima publicação prevista: <strong>{prox.titulo}</strong>, em {formatDate(prox.dataPrevista)}
            {contagem && !contagem.passou && (
              <span className="text-primary font-medium">
                {" "}
                (em {contagem.dias} {contagem.dias === 1 ? "dia" : "dias"})
              </span>
            )}
            . <span className="text-muted-foreground text-xs">Fonte: {prox.fonte}; a data pode mudar.</span>
          </p>
        )}
        <p className="text-muted-foreground text-xs">
          Ranking, notas, notas de corte e estatísticas aparecem depois que a banca publicar o primeiro resultado. Até lá, o acesso é livre, sem número de
          inscrição.
        </p>
      </div>
    </Card>
  )
}

function ListaRegras({ titulo, itens, ordenada }: { titulo: string; itens: string[]; ordenada?: boolean }) {
  const L = ordenada ? "ol" : "ul"
  return (
    <div>
      <p className="mb-1.5 font-medium">{titulo}</p>
      <L className={cn("text-muted-foreground space-y-1 pl-4", ordenada ? "list-decimal" : "list-disc")}>
        {itens.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </L>
    </div>
  )
}

function CronogramaEdital({ data }: { data: VisaoGeral }) {
  const cr = data.info!.cronograma
  const dia = hoje()
  const proximo = cr.itens.find((i) => i.fim >= dia)
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="text-base">Cronograma previsto no edital</CardTitle>
        <CardDescription>
          {cr.fonte}. {cr.observacao}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0 md:px-6">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Atividade</TableHead>
              <TableHead className="w-[170px]">Data prevista</TableHead>
              <TableHead className="w-[200px]">Publicação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cr.itens.map((i) => {
              const pub = i.publicacaoId ? data.publicacoes[i.publicacaoId] : undefined
              const passado = i.fim < dia
              return (
                <TableRow key={i.atividade} className={cn(i === proximo && "bg-primary/5", passado && "text-muted-foreground")}>
                  <TableCell className="whitespace-normal">
                    {i.atividade}
                    {i === proximo && (
                      <Badge variant="secondary" className="ml-2">
                        {i.inicio <= dia ? "Em andamento" : "Próximo"}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="tabular">{i.inicio === i.fim ? formatDate(i.inicio) : `${formatDate(i.inicio)} a ${formatDate(i.fim)}`}</TableCell>
                  <TableCell className="whitespace-normal">
                    {pub ? (
                      <a
                        href={pub.url ?? undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-primary inline-flex items-center gap-1 text-xs underline-offset-2 hover:underline"
                      >
                        Publicado em {formatDate(pub.data)} <ExternalLinkIcon className="size-3" />
                      </a>
                    ) : (
                      <span className="text-muted-foreground text-xs">{passado ? "—" : "Aguardando publicação"}</span>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
