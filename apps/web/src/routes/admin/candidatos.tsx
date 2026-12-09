import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CARGO_LABEL, SITUACOES, SITUACAO_LABEL, formatScore, type CargoSlug, type Situacao } from "@radar/shared"
import { PencilIcon, SearchIcon } from "lucide-react"
import { useState } from "react"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { adminQuery, useAdminMutation } from "@/features/admin/api"
import { useDebouncedValue } from "@/hooks/use-debounce"
import { api } from "@/lib/api"
import { formatDateTime, formatInt } from "@/lib/format"

export const Route = createFileRoute("/admin/candidatos")({
  component: Page,
})

interface Linha {
  id: string
  inscricao: string
  nome: string
  modalidades: string
  situacao: Situacao
  nota_objetiva: number | null
  nota_discursiva: number | null
  classificacao_oficial: number | null
  classificacao_oficial_pcd: number | null
  sub_judice: number
  anonimizado: number
  atualizado_em: string
  posicao: number | null
  nota_total: number | null
}

const TODAS = "todas"

function Page() {
  const [cargo, setCargo] = useState<CargoSlug>("agente")
  const [busca, setBusca] = useState("")
  const [situacao, setSituacao] = useState(TODAS)
  const [pagina, setPagina] = useState(1)
  const buscaD = useDebouncedValue(busca.trim(), 300)
  const { data, error, isPending, refetch } = useQuery(
    adminQuery<{ total: number; porPagina: number; linhas: Linha[] }>("/candidatos", { cargo, busca: buscaD || undefined, situacao: situacao === TODAS ? undefined : situacao, pagina }),
  )
  const [edit, setEdit] = useState<Linha | null>(null)
  const paginas = data ? Math.max(1, Math.ceil(data.total / data.porPagina)) : 1

  return (
    <div className="space-y-4">
      <PageHeader
        title="Candidatos"
        description="Notas e situações só mudam por importação de publicação oficial. Aqui é possível corrigir o nome exibido e anonimizar a pedido do titular."
      />
      <div className="flex flex-col gap-2 md:flex-row">
        <ToggleGroup type="single" variant="outline" value={cargo} onValueChange={(v) => v && (setCargo(v as CargoSlug), setPagina(1))}>
          <ToggleGroupItem value="agente">{CARGO_LABEL.agente}</ToggleGroupItem>
          <ToggleGroupItem value="escrivao">{CARGO_LABEL.escrivao}</ToggleGroupItem>
        </ToggleGroup>
        <div className="relative flex-1">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input className="pl-9" placeholder="Nome ou inscrição" value={busca} onChange={(e) => (setBusca(e.target.value), setPagina(1))} />
        </div>
        <Select value={situacao} onValueChange={(v) => (setSituacao(v), setPagina(1))}>
          <SelectTrigger className="md:w-[220px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODAS}>Todas as situações</SelectItem>
            {SITUACOES.map((s) => (
              <SelectItem key={s} value={s}>
                {SITUACAO_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <LoadingSkeleton variant="table" />
      ) : (
        <>
          <Card className="gap-0 overflow-hidden py-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead>Pos.</TableHead>
                    <TableHead>Inscrição</TableHead>
                    <TableHead>Nome</TableHead>
                    <TableHead className="text-right">Obj.</TableHead>
                    <TableHead className="text-right">Disc.</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Oficial</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.linhas.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="tabular">{l.posicao ? `${l.posicao}º` : "—"}</TableCell>
                      <TableCell className="font-mono text-xs">{l.inscricao}</TableCell>
                      <TableCell className="max-w-[280px]">
                        <span className="block truncate">{l.nome}</span>
                        <span className="flex gap-1">
                          {l.modalidades.includes("pcd") && <Badge variant="outline" className="h-4 px-1 text-[10px]">PcD</Badge>}
                          {l.sub_judice === 1 && <Badge variant="outline" className="h-4 px-1 text-[10px]">Sub judice</Badge>}
                          {l.anonimizado === 1 && <Badge variant="outline" className="text-warning h-4 px-1 text-[10px]">Anonimizado</Badge>}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular">{formatScore(l.nota_objetiva)}</TableCell>
                      <TableCell className="text-right tabular">{formatScore(l.nota_discursiva)}</TableCell>
                      <TableCell className="text-right font-medium tabular">{formatScore(l.nota_total)}</TableCell>
                      <TableCell className="text-muted-foreground text-right tabular">{l.classificacao_oficial ?? "—"}</TableCell>
                      <TableCell>
                        <StatusBadge situacao={l.situacao} />
                      </TableCell>
                      <TableCell>
                        <Button variant="ghost" size="icon" aria-label={`Corrigir ${l.nome}`} onClick={() => setEdit(l)}>
                          <PencilIcon />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{formatInt(data.total)} candidatos</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
                Anterior
              </Button>
              <span className="tabular">
                {pagina}/{paginas}
              </span>
              <Button variant="outline" size="sm" disabled={pagina >= paginas} onClick={() => setPagina((p) => p + 1)}>
                Próxima
              </Button>
            </div>
          </div>
        </>
      )}
      {edit && <EditarCandidato key={edit.id} c={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function EditarCandidato({ c, onClose }: { c: Linha; onClose: () => void }) {
  const [nome, setNome] = useState(c.nome)
  const [anon, setAnon] = useState(c.anonimizado === 1)
  const [just, setJust] = useState("")
  const salvar = useAdminMutation(() => api(`/admin/candidatos/${c.id}`, { method: "PATCH", body: { nome, anonimizado: anon, justificativa: just } }), "Correção registrada.")
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Corrigir candidato</DialogTitle>
          <DialogDescription>
            Inscrição <span className="font-mono">{c.inscricao}</span> · atualizado em {formatDateTime(c.atualizado_em)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="nome">Nome exibido</Label>
            <Input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} />
          </div>
          <label className="flex items-center justify-between gap-3 rounded-md border p-3">
            <span>
              <span className="block text-sm font-medium">Anonimizar</span>
              <span className="text-muted-foreground block text-xs">Exibe "Candidato •••123" no lugar do nome (pedido do titular).</span>
            </span>
            <Switch checked={anon} onCheckedChange={setAnon} />
          </label>
          <div className="space-y-1.5">
            <Label htmlFor="just-c">Justificativa (obrigatória)</Label>
            <Textarea id="just-c" value={just} onChange={(e) => setJust(e.target.value)} maxLength={500} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={just.trim().length < 5 || salvar.isPending} onClick={() => salvar.mutate(undefined, { onSuccess: onClose })}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
