import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CARGOS, CARGO_LABEL, CATEGORIAS_PUBLICACAO, CATEGORIA_LABEL, type CargoSlug, type CategoriaPublicacao } from "@radar/shared"
import { ExternalLinkIcon, FileUpIcon, PaperclipIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react"
import { useMemo, useState } from "react"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { adminQuery, referenciasQuery, useAdminMutation } from "@/features/admin/api"
import { api } from "@/lib/api"
import { formatDate, formatInt } from "@/lib/format"

export const Route = createFileRoute("/admin/publicacoes")({
  component: Page,
})

interface Pub {
  id: string
  titulo: string
  numero: string | null
  data: string
  categoria: CategoriaPublicacao
  etapa_id: string | null
  etapa_nome: string | null
  cargos: string
  descricao: string | null
  url: string | null
  arquivo_key: string | null
  importacoes: number
}
const NENHUMA = "nenhuma"

function Page() {
  const { data, error, isPending, refetch } = useQuery(adminQuery<Pub[]>("/publicacoes"))
  const [busca, setBusca] = useState("")
  const [edit, setEdit] = useState<Pub | "nova" | null>(null)
  const [excluir, setExcluir] = useState<Pub | null>(null)
  const remover = useAdminMutation((id: string) => api(`/admin/publicacoes/${id}`, { method: "DELETE" }), "Publicação excluída.")
  const anexar = useAdminMutation(({ id, file }: { id: string; file: File }) => {
    const form = new FormData()
    form.set("arquivo", file)
    return api(`/admin/publicacoes/${id}/arquivo`, { method: "POST", form })
  }, "PDF armazenado.")
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return (data ?? []).filter((p) => !q || p.titulo.toLowerCase().includes(q) || p.numero === q)
  }, [data, busca])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Publicações"
        description="Editais, resultados e comunicados oficiais. Toda importação precisa apontar a publicação de origem."
        actions={
          <Button size="sm" onClick={() => setEdit("nova")}>
            <PlusIcon /> Nova publicação
          </Button>
        }
      />
      <div className="relative">
        <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input className="pl-9" placeholder="Pesquisar por título ou número" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <LoadingSkeleton variant="table" />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Título</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead className="text-right">Importações</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtradas.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="text-xs whitespace-nowrap tabular">{formatDate(p.data)}</TableCell>
                    <TableCell className="max-w-[420px]">
                      <span className="line-clamp-2 text-sm">{p.titulo}</span>
                      <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                        {p.etapa_nome && <span>{p.etapa_nome}</span>}
                        {p.url && (
                          <a href={p.url} target="_blank" rel="noopener noreferrer" className="hover:text-primary inline-flex items-center gap-0.5">
                            link oficial <ExternalLinkIcon className="size-3" />
                          </a>
                        )}
                        {p.arquivo_key && (
                          <a href={`/api/admin/publicacoes/${p.id}/arquivo`} target="_blank" rel="noopener" className="hover:text-primary inline-flex items-center gap-0.5">
                            <PaperclipIcon className="size-3" /> cópia no R2
                          </a>
                        )}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{CATEGORIA_LABEL[p.categoria] ?? p.categoria}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular">{formatInt(p.importacoes)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      <label className="hover:bg-accent inline-flex size-9 cursor-pointer items-center justify-center rounded-md" title="Anexar PDF">
                        <FileUpIcon className="size-4" />
                        <span className="sr-only">Anexar PDF</span>
                        <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => e.target.files?.[0] && anexar.mutate({ id: p.id, file: e.target.files[0] })} />
                      </label>
                      <Button variant="ghost" size="icon" aria-label="Editar" onClick={() => setEdit(p)}>
                        <PencilIcon />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label="Excluir" onClick={() => setExcluir(p)}>
                        <Trash2Icon />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
      {edit && <FormPublicacao key={edit === "nova" ? "nova" : edit.id} pub={edit === "nova" ? null : edit} onClose={() => setEdit(null)} />}
      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(o) => !o && setExcluir(null)}
        title="Excluir publicação?"
        description="Publicações usadas como fonte de importações ou versões não podem ser excluídas."
        destructive
        confirmLabel="Excluir"
        onConfirm={() => excluir && remover.mutate(excluir.id, { onSettled: () => setExcluir(null) })}
      />
    </div>
  )
}

function FormPublicacao({ pub, onClose }: { pub: Pub | null; onClose: () => void }) {
  const { data: ref } = useQuery(referenciasQuery)
  const [f, setF] = useState({
    titulo: pub?.titulo ?? "",
    numero: pub?.numero ?? "",
    data: pub?.data ?? new Date().toISOString().slice(0, 10),
    categoria: pub?.categoria ?? ("resultado_definitivo" as CategoriaPublicacao),
    etapaId: pub?.etapa_id ?? NENHUMA,
    cargos: (pub?.cargos.split(";") ?? ["agente", "escrivao"]) as CargoSlug[],
    descricao: pub?.descricao ?? "",
    url: pub?.url ?? "",
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const salvar = useAdminMutation(
    () =>
      api(pub ? `/admin/publicacoes/${pub.id}` : "/admin/publicacoes", {
        method: pub ? "PATCH" : "POST",
        body: { ...f, numero: f.numero || null, descricao: f.descricao || null, url: f.url || null, etapaId: f.etapaId === NENHUMA ? null : f.etapaId },
      }),
    "Publicação salva.",
  )
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{pub ? "Editar publicação" : "Nova publicação"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="p-tit">Título</Label>
            <Input id="p-tit" value={f.titulo} onChange={(e) => set("titulo", e.target.value)} maxLength={300} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-num">Número do edital</Label>
            <Input id="p-num" value={f.numero} onChange={(e) => set("numero", e.target.value)} maxLength={20} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-data">Data</Label>
            <Input id="p-data" type="date" value={f.data} onChange={(e) => set("data", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Categoria</Label>
            <Select value={f.categoria} onValueChange={(v) => set("categoria", v as CategoriaPublicacao)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIAS_PUBLICACAO.map((c) => (
                  <SelectItem key={c} value={c}>
                    {CATEGORIA_LABEL[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Etapa</Label>
            <Select value={f.etapaId} onValueChange={(v) => set("etapaId", v)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NENHUMA}>Nenhuma</SelectItem>
                {ref?.etapas.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="p-url">Link oficial (HTTPS)</Label>
            <Input id="p-url" type="url" placeholder="https://" value={f.url} onChange={(e) => set("url", e.target.value)} />
          </div>
          <fieldset className="space-y-1.5 sm:col-span-2">
            <legend className="text-sm font-medium">Cargos</legend>
            <div className="flex gap-4">
              {CARGOS.map((c) => (
                <label key={c} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={f.cargos.includes(c)} onCheckedChange={(v) => set("cargos", v ? [...f.cargos, c] : f.cargos.filter((x) => x !== c))} />
                  {CARGO_LABEL[c]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="p-desc">Descrição</Label>
            <Textarea id="p-desc" value={f.descricao} onChange={(e) => set("descricao", e.target.value)} maxLength={1000} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={f.titulo.trim().length < 3 || f.cargos.length === 0 || salvar.isPending} onClick={() => salvar.mutate(undefined, { onSuccess: onClose })}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
