import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CATEGORIAS_PUBLICACAO, CATEGORIA_LABEL } from "@radar/shared"
import { ExternalLinkIcon, FileTextIcon, SearchIcon } from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { publicacoesQuery } from "@/features/candidato/queries"
import { useDebouncedValue } from "@/hooks/use-debounce"
import { formatDate, formatInt } from "@/lib/format"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_app/publicacoes")({
  component: Page,
})

const TODAS = "todas"
const CATEGORIA_TONE: Record<string, string> = {
  resultado_definitivo: "border-success/30 text-success",
  resultado_provisorio: "border-warning/30 text-warning",
  convocacao: "border-primary/40 text-primary",
  retificacao: "border-info/30 text-info",
}

function Page() {
  const [busca, setBusca] = useState("")
  const [categoria, setCategoria] = useState(TODAS)
  const [etapa, setEtapa] = useState(TODAS)
  const [de, setDe] = useState("")
  const [ate, setAte] = useState("")
  const buscaD = useDebouncedValue(busca.trim(), 300)
  const { data, error, isPending, isFetching, refetch } = useQuery(
    publicacoesQuery({
      busca: buscaD || undefined,
      categoria: categoria === TODAS ? undefined : categoria,
      etapa: etapa === TODAS ? undefined : etapa,
      de: de || undefined,
      ate: ate || undefined,
    }),
  )
  const filtros = busca || categoria !== TODAS || etapa !== TODAS || de || ate

  return (
    <div className="space-y-4">
      <PageHeader title="Publicações oficiais" description="Editais, resultados e comunicados divulgados pela banca. Os links abrem o documento original no site oficial." />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_200px_220px_auto_auto]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden="true" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar por título ou número…" className="pl-9" aria-label="Pesquisar publicações" maxLength={80} />
        </div>
        <Select value={categoria} onValueChange={setCategoria}>
          <SelectTrigger className="w-full" aria-label="Categoria">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODAS}>Todas as categorias</SelectItem>
            {CATEGORIAS_PUBLICACAO.map((c) => (
              <SelectItem key={c} value={c}>
                {CATEGORIA_LABEL[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={etapa} onValueChange={setEtapa}>
          <SelectTrigger className="w-full" aria-label="Etapa">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODAS}>Todas as etapas</SelectItem>
            {data?.etapas.map((e) => (
              <SelectItem key={e.id} value={e.id}>
                {e.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input type="date" value={de} onChange={(e) => setDe(e.target.value)} aria-label="Data inicial" className="w-full lg:w-[150px]" />
        <Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} aria-label="Data final" className="w-full lg:w-[150px]" />
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <LoadingSkeleton variant="table" rows={8} />
      ) : data.publicacoes.length === 0 ? (
        <EmptyState
          icon={FileTextIcon}
          title={filtros ? "Nenhuma publicação encontrada" : "Aguardando publicação"}
          action={
            filtros ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setBusca("")
                  setCategoria(TODAS)
                  setEtapa(TODAS)
                  setDe("")
                  setAte("")
                }}
              >
                Limpar filtros
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <p className="text-muted-foreground text-xs">{formatInt(data.publicacoes.length)} publicações</p>
          <Card className={cn("gap-0 py-0 transition-opacity", isFetching && "opacity-60")}>
            <ul className="divide-y">
              {data.publicacoes.map((p) => (
                <li key={p.id}>
                  <a
                    href={p.url ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:bg-muted/40 focus-visible:bg-muted/40 flex items-center gap-3 px-4 py-3 outline-none"
                  >
                    <span className="bg-destructive/15 text-destructive grid size-9 shrink-0 place-items-center rounded-md" aria-hidden="true">
                      <FileTextIcon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm font-medium">{p.titulo}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className={cn("h-5 text-[11px]", CATEGORIA_TONE[p.categoria])}>
                          {CATEGORIA_LABEL[p.categoria as keyof typeof CATEGORIA_LABEL] ?? p.categoria}
                        </Badge>
                        {p.etapa && <span className="text-muted-foreground text-xs">{p.etapa.nome}</span>}
                      </span>
                    </span>
                    <span className="text-muted-foreground hidden shrink-0 text-sm tabular sm:block">{formatDate(p.data)}</span>
                    {p.url && <ExternalLinkIcon className="text-muted-foreground size-4 shrink-0" aria-label="Abrir documento original" />}
                  </a>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  )
}
