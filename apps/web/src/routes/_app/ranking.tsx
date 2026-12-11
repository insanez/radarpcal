import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable, type SortingState } from "@tanstack/react-table"
import { CARGO_LABEL, SITUACOES, SITUACAO_LABEL, type CargoSlug, type Situacao } from "@radar/shared"
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
  CrosshairIcon,
  FilterIcon,
  ListOrderedIcon,
  SearchIcon,
  XIcon,
} from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { EmpateHint } from "@/components/empate-hint"
import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/error-state"
import { LastUpdated } from "@/components/last-updated"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { PageHeader } from "@/components/page-header"
import { PositionChange } from "@/components/position-change"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { rankingQuery, type RankingParams } from "@/features/candidato/queries"
import type { LinhaRanking } from "@/features/candidato/types"
import { sessaoQuery } from "@/features/sessao/queries"
import { useDebouncedValue } from "@/hooks/use-debounce"
import { useIsMobile } from "@/hooks/use-mobile"
import { api } from "@/lib/api"
import { formatInt, formatScore } from "@/lib/format"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_app/ranking")({
  component: Page,
})

type Ordem = RankingParams["ordem"]
type Lista = "geral" | NonNullable<RankingParams["cota"]>
const LISTAS: { valor: Lista; rotulo: string; titulo: string }[] = [
  { valor: "geral", rotulo: "Todos", titulo: "Ranking geral" },
  { valor: "negros", rotulo: "PPP", titulo: "Ranking PPP" },
  { valor: "pcd", rotulo: "PcD", titulo: "Ranking PcD" },
]
const DESCRICAO_COTA: Record<NonNullable<RankingParams["cota"]>, string> = {
  negros: "Só os candidatos que concorrem às vagas reservadas a pessoas pretas e pardas (PPIQ no edital, que inclui indígenas e quilombolas).",
  pcd: "Só os candidatos que concorrem às vagas reservadas a pessoas com deficiência.",
}
const TITULO_ETAPA = "Posições ganhas ou perdidas desde o resultado da etapa anterior"
const TITULO_INICIO = "Posições ganhas ou perdidas desde o resultado da primeira etapa"
const TITULO_REDACAO = "Posições ganhas ou perdidas com a redação, comparando com a classificação só pela nota da objetiva"
const col = createColumnHelper<LinhaRanking>()
const ZONA_BORDA: Record<string, string> = {
  imediatas: "shadow-[inset_3px_0_0_var(--success)]",
  reserva: "shadow-[inset_3px_0_0_var(--info)]",
  demais: "",
  fora: "",
}

function SelosCota({ modalidades }: { modalidades: string[] }) {
  return (
    <>
      {modalidades.includes("pcd") && (
        <Badge variant="outline" className="h-4 shrink-0 px-1 text-[10px]">
          PcD
        </Badge>
      )}
      {modalidades.includes("negros") && (
        <Badge variant="outline" className="h-4 shrink-0 px-1 text-[10px]">
          PPP
        </Badge>
      )}
    </>
  )
}

function Page() {
  const { data: sessao } = useSuspenseQuery(sessaoQuery)
  const isMobile = useIsMobile()
  const [cargo, setCargo] = useState<CargoSlug>(sessao?.cargo ?? "agente")
  const [lista, setLista] = useState<Lista>("geral")
  const cota = lista === "geral" ? undefined : lista
  const [busca, setBusca] = useState("")
  const buscaDebounced = useDebouncedValue(busca.trim(), 350)
  const [situacoes, setSituacoes] = useState<Situacao[]>([])
  const [notaMin, setNotaMin] = useState("")
  const [notaMax, setNotaMax] = useState("")
  const [pagina, setPagina] = useState(1)
  const [porPagina, setPorPagina] = useState(25)
  const [sorting, setSorting] = useState<SortingState>([{ id: "posicao", desc: false }])
  const [destacar, setDestacar] = useState(false)
  const minhaLinhaRef = useRef<HTMLTableRowElement | HTMLLIElement | null>(null)

  const ordem = (sorting[0]?.id ?? "posicao") as Ordem
  const direcao = sorting[0] ? (sorting[0].desc ? "desc" : "asc") : undefined
  const params: RankingParams = {
    cargo,
    pagina,
    porPagina,
    busca: buscaDebounced || undefined,
    situacao: situacoes.length ? situacoes.join(",") : undefined,
    notaMin: notaMin || undefined,
    notaMax: notaMax || undefined,
    ordem,
    direcao,
    cota,
  }
  const { data, error, isPending, isFetching, refetch } = useQuery(rankingQuery(params))

  // Volta à primeira página quando os filtros mudam.
  // (exceto quando "Minha posição" acabou de definir a página de destino).
  const paginaPendente = useRef<number | null>(null)
  useEffect(() => {
    setPagina(paginaPendente.current ?? 1)
    paginaPendente.current = null
  }, [cargo, lista, buscaDebounced, situacoes, notaMin, notaMax, porPagina, ordem, direcao])

  useEffect(() => {
    if (destacar && data && minhaLinhaRef.current) {
      minhaLinhaRef.current.scrollIntoView({ block: "center", behavior: "smooth" })
      setDestacar(false)
    }
  }, [destacar, data])

  const irParaMinhaPosicao = async () => {
    if (!sessao) return
    setCargo(sessao.cargo)
    setBusca("")
    setSituacoes([])
    setNotaMin("")
    setNotaMax("")
    setSorting([{ id: "posicao", desc: false }])
    const buscar = (c?: string) =>
      api<{ pagina: number | null; linha: number | null } | null>("/ranking/minha-posicao", {
        query: { porPagina: String(porPagina), ordem: "posicao", cota: c },
      })
    // Na lista de uma cota da qual o candidato não faz parte, volta para o ranking geral.
    let r = await buscar(cota)
    if (!r?.pagina && cota) {
      setLista("geral")
      r = await buscar()
    }
    if (r?.pagina) {
      paginaPendente.current = r.pagina
      setPagina(r.pagina)
      setDestacar(true)
    }
  }

  const columns = useMemo(
    () => [
      col.accessor("posicao", {
        header: "Pos.",
        enableSorting: true,
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1 font-semibold tabular">
            {row.original.posicao ? `${formatInt(row.original.posicao)}º` : "—"}
            {row.original.empatePendente && <EmpateHint compact />}
          </span>
        ),
      }),
      col.accessor("posicaoGeral", {
        id: "geral",
        header: () => <span title="Posição na classificação geral (todos os candidatos)">Geral</span>,
        enableSorting: false,
        cell: ({ getValue }) => <span className="text-muted-foreground tabular">{getValue() ? `${formatInt(getValue())}º` : "—"}</span>,
      }),
      col.accessor("posicaoOficial", {
        header: () => <span title="Classificação publicada pelo Cebraspe">Oficial</span>,
        enableSorting: false,
        cell: ({ getValue }) => <span className="text-muted-foreground tabular">{getValue() ? `${formatInt(getValue())}º` : "—"}</span>,
      }),
      col.accessor("inscricao", {
        header: "Inscrição",
        enableSorting: false,
        cell: ({ getValue }) => <span className="text-muted-foreground font-mono text-xs">{getValue()}</span>,
      }),
      col.accessor("nome", {
        header: "Nome do candidato",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate">{row.original.nome}</span>
            <SelosCota modalidades={row.original.modalidades} />
          </span>
        ),
      }),
      col.accessor("notaObjetiva", { id: "objetiva", header: "Obj.", cell: ({ getValue }) => <span className="tabular">{formatScore(getValue())}</span> }),
      col.accessor("notaDiscursiva", { id: "discursiva", header: "Disc.", cell: ({ getValue }) => <span className="tabular">{formatScore(getValue())}</span> }),
      col.accessor("notaTotal", { id: "nota", header: "Total", cell: ({ getValue }) => <span className="font-semibold tabular">{formatScore(getValue())}</span> }),
      col.accessor("evolucao", {
        id: "evolucao",
        header: () => <span title="Posições ganhas ou perdidas em relação à lista anterior">Var.</span>,
        cell: ({ getValue }) => <PositionChange value={getValue()} showZero={false} />,
      }),
      col.accessor("variacaoEtapa", {
        id: "etapa",
        header: () => <span title={TITULO_ETAPA}>Etapa</span>,
        cell: ({ getValue }) => <PositionChange value={getValue()} />,
      }),
      col.accessor("variacaoInicio", {
        id: "inicio",
        header: () => <span title={TITULO_INICIO}>Início</span>,
        cell: ({ getValue }) => <PositionChange value={getValue()} />,
      }),
      col.accessor("ganhoRedacao", {
        id: "redacao",
        header: () => <span title={TITULO_REDACAO}>Redação</span>,
        cell: ({ row }) => (
          <span title={row.original.posicaoObjetiva ? `${formatInt(row.original.posicaoObjetiva)}º só com a objetiva` : undefined}>
            <PositionChange value={row.original.ganhoRedacao} />
          </span>
        ),
      }),
      col.accessor("situacao", {
        header: "Situação",
        enableSorting: false,
        cell: ({ row }) => (row.original.propria ? <Badge className="bg-primary">Você</Badge> : <StatusBadge situacao={row.original.situacao} />),
      }),
    ],
    [],
  )

  // A coluna "Redação" só aparece quando a versão tem a comparação objetiva × objetiva + redação.
  const temRedacao = data?.comparaRedacao ?? false
  // "Etapa" (vs. etapa anterior) substitui "Var." (vs. lista anterior) quando já há etapa anterior.
  const temEtapa = data?.comparaEtapa ?? false
  const temInicio = data?.comparaInicio ?? false
  const table = useReactTable({
    data: data?.linhas ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    state: {
      sorting,
      // No ranking por cota, "Pos." é a posição na cota e "Geral" mostra a posição na lista geral.
      // O Cebraspe só publica numeração própria para a lista de PcD.
      columnVisibility: { geral: !!cota, posicaoOficial: cota !== "negros", evolucao: !temEtapa, etapa: temEtapa, inicio: temInicio, redacao: temRedacao },
    },
    onSortingChange: setSorting,
    enableSortingRemoval: false,
  })

  const totalPaginas = data ? Math.max(1, Math.ceil(data.total / data.porPagina)) : 1
  const filtrosAtivos = situacoes.length + (notaMin ? 1 : 0) + (notaMax ? 1 : 0)
  const vagas = data?.regras ? (cota ? data.regras.vagas[cota] : data.regras.vagas.ampla + data.regras.vagas.negros + data.regras.vagas.pcd) : null
  const naCota = cota ? (cota === "negros" ? "na cota PPP" : "na cota PcD") : ""

  return (
    <div className="space-y-4">
      <PageHeader
        title={LISTAS.find((l) => l.valor === lista)!.titulo}
        description={
          <>
            {cota ? DESCRICAO_COTA[cota] : "Classificação recalculada pela plataforma a partir das publicações oficiais."}
            {vagas ? ` ${formatInt(vagas)} vagas imediatas${cota ? " reservadas" : ""} no edital.` : ""}
          </>
        }
        actions={
          sessao?.visitante ? undefined : (
            <Button onClick={() => void irParaMinhaPosicao()} size="sm">
              <CrosshairIcon /> Minha posição
            </Button>
          )
        }
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={cargo} onValueChange={(v) => setCargo(v as CargoSlug)}>
          <TabsList className="grid w-full grid-cols-2 sm:w-[360px]">
            <TabsTrigger value="agente">{CARGO_LABEL.agente}</TabsTrigger>
            <TabsTrigger value="escrivao">{CARGO_LABEL.escrivao}</TabsTrigger>
          </TabsList>
        </Tabs>
        <Tabs value={lista} onValueChange={(v) => setLista(v as Lista)}>
          <TabsList className="grid w-full grid-cols-3 sm:w-[270px]" aria-label="Lista de concorrência">
            {LISTAS.map((l) => (
              <TabsTrigger key={l.valor} value={l.valor}>
                {l.rotulo}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden="true" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Pesquisar por nome ou inscrição…"
            className="pl-9"
            aria-label="Pesquisar no ranking"
            maxLength={80}
            autoComplete="off"
          />
          {busca && (
            <button
              type="button"
              onClick={() => setBusca("")}
              className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2 rounded p-1"
              aria-label="Limpar pesquisa"
            >
              <XIcon className="size-4" />
            </button>
          )}
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" className="sm:w-auto">
              <FilterIcon /> Filtros
              {filtrosAtivos > 0 && <Badge className="ml-1 h-5 px-1.5">{filtrosAtivos}</Badge>}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Situação</legend>
              {SITUACOES.map((s) => (
                <label key={s} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={situacoes.includes(s)}
                    onCheckedChange={(v) => setSituacoes((cur) => (v ? [...cur, s] : cur.filter((x) => x !== s)))}
                  />
                  {SITUACAO_LABEL[s]}
                </label>
              ))}
            </fieldset>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="nota-min">Nota total mín.</Label>
                <Input id="nota-min" inputMode="decimal" placeholder="0,00" value={notaMin} onChange={(e) => setNotaMin(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="nota-max">Nota total máx.</Label>
                <Input id="nota-max" inputMode="decimal" placeholder="90,00" value={notaMax} onChange={(e) => setNotaMax(e.target.value)} />
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                setSituacoes([])
                setNotaMin("")
                setNotaMax("")
              }}
            >
              Limpar filtros
            </Button>
          </PopoverContent>
        </Popover>
        {isMobile && (
          <Select
            value={`${ordem}:${direcao ?? "asc"}`}
            onValueChange={(v) => {
              const [id, d] = v.split(":")
              setSorting([{ id: id!, desc: d === "desc" }])
            }}
          >
            <SelectTrigger aria-label="Ordenar por">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="posicao:asc">Melhor posição</SelectItem>
              <SelectItem value="nota:desc">Maior nota total</SelectItem>
              {temEtapa ? <SelectItem value="etapa:desc">Maior avanço na etapa</SelectItem> : <SelectItem value="evolucao:desc">Maior avanço</SelectItem>}
              {temInicio && <SelectItem value="inicio:desc">Maior avanço desde o início</SelectItem>}
              <SelectItem value="objetiva:desc">Maior objetiva</SelectItem>
              <SelectItem value="discursiva:desc">Maior discursiva</SelectItem>
              {temRedacao && <SelectItem value="redacao:desc">Mais ganhou com a redação</SelectItem>}
            </SelectContent>
          </Select>
        )}
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <LoadingSkeleton variant="table" rows={10} />
      ) : data.linhas.length === 0 ? (
        <EmptyState
          icon={ListOrderedIcon}
          title={data.versao ? "Nenhum candidato encontrado" : "Aguardando publicação"}
          description={
            !data.versao
              ? "O ranking aparece após a primeira lista oficial importada."
              : cota && !busca && filtrosAtivos === 0
                ? "Nenhum candidato desta cota nas listas importadas até agora."
                : "Ajuste a pesquisa ou os filtros."
          }
        />
      ) : isMobile ? (
        <ul className={cn("space-y-2 transition-opacity", isFetching && "opacity-60")} aria-busy={isFetching}>
          {data.linhas.map((l, i) => (
            <li
              key={`${l.inscricao}-${i}`}
              ref={l.propria ? (el) => void (minhaLinhaRef.current = el) : undefined}
              className={cn("bg-card rounded-lg border px-3 py-2.5", ZONA_BORDA[l.zona], l.propria && "ring-primary bg-primary/10 ring-2")}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-base font-semibold tabular">
                  {l.posicao ? `${formatInt(l.posicao)}º` : "—"}
                  {l.empatePendente && <EmpateHint compact />}
                </span>
                {l.propria ? <Badge className="bg-primary">Você</Badge> : <StatusBadge situacao={l.situacao} />}
              </div>
              <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                <span className="truncate">{l.nome}</span>
                <SelosCota modalidades={l.modalidades} />
              </p>
              <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 text-xs tabular">
                <span className="font-mono">{l.inscricao}</span>
                <span>Obj. {formatScore(l.notaObjetiva)}</span>
                <span>Disc. {formatScore(l.notaDiscursiva)}</span>
                <span className="text-foreground font-semibold">Total {formatScore(l.notaTotal)}</span>
                {cota && l.posicaoGeral && <span>Geral {formatInt(l.posicaoGeral)}º</span>}
                {l.posicaoOficial && <span>Oficial {formatInt(l.posicaoOficial)}º</span>}
                {temEtapa ? (
                  <span className="inline-flex items-center gap-1" title={TITULO_ETAPA}>
                    Etapa <PositionChange value={l.variacaoEtapa} />
                  </span>
                ) : (
                  <PositionChange value={l.evolucao} showZero={false} />
                )}
                {l.variacaoInicio !== null && (
                  <span className="inline-flex items-center gap-1" title={TITULO_INICIO}>
                    Início <PositionChange value={l.variacaoInicio} />
                  </span>
                )}
                {l.ganhoRedacao !== null && (
                  <span className="inline-flex items-center gap-1" title={TITULO_REDACAO}>
                    Redação <PositionChange value={l.ganhoRedacao} />
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Card className={cn("gap-0 overflow-hidden py-0 transition-opacity", isFetching && "opacity-60")} aria-busy={isFetching}>
          <Table>
            <TableHeader className="bg-muted/40">
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((h) => {
                    const sortable = h.column.getCanSort()
                    const s = h.column.getIsSorted()
                    return (
                      <TableHead
                        key={h.id}
                        className={cn("text-xs", ["objetiva", "discursiva", "nota", "evolucao", "etapa", "inicio", "redacao"].includes(h.id) && "text-right")}
                        aria-sort={s ? (s === "asc" ? "ascending" : "descending") : undefined}
                      >
                        {sortable ? (
                          <button
                            type="button"
                            onClick={() => {
                              // Primeiro clique: direção natural da coluna (posição ↑, notas ↓).
                              const natural = h.id === "posicao" ? false : true
                              setSorting([{ id: h.id, desc: s ? s === "asc" : natural }])
                            }}
                            className="hover:text-foreground inline-flex items-center gap-1"
                          >
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            {s === "asc" ? <ArrowUpIcon className="size-3" /> : s === "desc" ? <ArrowDownIcon className="size-3" /> : <ArrowUpDownIcon className="size-3 opacity-40" />}
                          </button>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                      </TableHead>
                    )
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  ref={row.original.propria ? (el) => void (minhaLinhaRef.current = el) : undefined}
                  data-state={row.original.propria ? "selected" : undefined}
                  className={cn(ZONA_BORDA[row.original.zona], row.original.propria && "bg-primary/15 hover:bg-primary/20 font-medium")}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={cn("py-2 text-sm", ["objetiva", "discursiva", "nota", "evolucao", "etapa", "inicio", "redacao"].includes(cell.column.id) && "text-right", cell.column.id === "nome" && "max-w-[280px]")}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {data && data.total > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            <span className="tabular">
              {formatInt((data.pagina - 1) * data.porPagina + 1)}–{formatInt(Math.min(data.total, data.pagina * data.porPagina))} de {formatInt(data.total)}
            </span>
            <Select value={String(porPagina)} onValueChange={(v) => setPorPagina(Number(v))}>
              <SelectTrigger size="sm" className="h-8 w-[76px]" aria-label="Linhas por página">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 25, 50, 100].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <nav className="flex items-center gap-1" aria-label="Paginação">
            <Button variant="outline" size="icon" className="size-8" disabled={pagina <= 1} onClick={() => setPagina(1)} aria-label="Primeira página">
              <ChevronsLeftIcon />
            </Button>
            <Button variant="outline" size="icon" className="size-8" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)} aria-label="Página anterior">
              <ChevronLeftIcon />
            </Button>
            <span className="px-2 text-sm tabular">
              {formatInt(pagina)} / {formatInt(totalPaginas)}
            </span>
            <Button variant="outline" size="icon" className="size-8" disabled={pagina >= totalPaginas} onClick={() => setPagina((p) => p + 1)} aria-label="Próxima página">
              <ChevronRightIcon />
            </Button>
            <Button variant="outline" size="icon" className="size-8" disabled={pagina >= totalPaginas} onClick={() => setPagina(totalPaginas)} aria-label="Última página">
              <ChevronsRightIcon />
            </Button>
          </nav>
        </div>
      )}

      <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="inline-flex items-center gap-1.5">
          <span className="bg-success inline-block h-3 w-1 rounded" /> Zona estimada de vagas imediatas
        </span>
        {data?.regras && data.regras.cadastroReserva.ampla + data.regras.cadastroReserva.pcd + data.regras.cadastroReserva.negros > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="bg-info inline-block h-3 w-1 rounded" /> Zona estimada de cadastro de reserva
          </span>
        )}
        {cota && <span>"Pos." = posição {naCota}; "Geral" = posição na classificação geral.</span>}
        {cota !== "negros" && <span>"Oficial" = posição publicada pelo Cebraspe{cota === "pcd" ? " na lista de PcD" : ""}.</span>}
        {temEtapa && <span>"Etapa" = posições ganhas (↑) ou perdidas (↓) {naCota ? `${naCota} ` : ""}desde o resultado da etapa anterior.</span>}
        {temInicio && <span>"Início" = posições ganhas ou perdidas {naCota ? `${naCota} ` : ""}desde o resultado da primeira etapa.</span>}
        {temRedacao && <span>"Redação" = posições ganhas (↑) ou perdidas (↓) {naCota ? `${naCota} ` : ""}com a redação, em relação à classificação só pela objetiva.</span>}
        {data?.versao && <LastUpdated at={data.versao.publicadaEm} label={`Versão ${data.versao.numero} · ${data.versao.descricao} ·`} />}
      </div>
    </div>
  )
}
