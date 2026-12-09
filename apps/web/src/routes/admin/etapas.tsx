import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CARGOS, CARGO_LABEL, STATUS_ETAPA, STATUS_ETAPA_LABEL, TIPOS_ETAPA, TIPO_ETAPA_LABEL, type CargoSlug, type StatusEtapa, type TipoEtapa } from "@radar/shared"
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { PageHeader } from "@/components/page-header"
import { StageStatusBadge } from "@/components/status-badge"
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
import { formatDate } from "@/lib/format"

export const Route = createFileRoute("/admin/etapas")({
  component: Page,
})

interface Etapa {
  id: string
  tipo: TipoEtapa
  nome: string
  descricao: string | null
  ordem: number
  cargos: string
  data_inicio: string | null
  data_fim: string | null
  data_resultado_prevista: string | null
  status: StatusEtapa
  publicacao_id: string | null
  publicacao_titulo: string | null
}

const NENHUMA = "nenhuma"

function Page() {
  const { data, error, isPending, refetch } = useQuery(adminQuery<Etapa[]>("/etapas"))
  const [edit, setEdit] = useState<Etapa | "nova" | null>(null)
  const [excluir, setExcluir] = useState<Etapa | null>(null)
  const remover = useAdminMutation((id: string) => api(`/admin/etapas/${id}`, { method: "DELETE" }), "Etapa excluída.")
  return (
    <div className="space-y-4">
      <PageHeader
        title="Etapas"
        description="Cronograma exibido aos candidatos. Cadastre datas somente quando confirmadas em publicação oficial."
        actions={
          <Button size="sm" onClick={() => setEdit("nova")}>
            <PlusIcon /> Nova etapa
          </Button>
        }
      />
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
                  <TableHead className="w-12">Ordem</TableHead>
                  <TableHead>Etapa</TableHead>
                  <TableHead>Cargos</TableHead>
                  <TableHead>Datas</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="tabular">{e.ordem}</TableCell>
                    <TableCell className="max-w-[320px]">
                      <span className="block font-medium">{e.nome}</span>
                      <span className="text-muted-foreground block truncate text-xs">{e.publicacao_titulo ?? TIPO_ETAPA_LABEL[e.tipo]}</span>
                    </TableCell>
                    <TableCell className="text-xs">{e.cargos.split(";").map((c) => CARGO_LABEL[c as CargoSlug]).join(", ")}</TableCell>
                    <TableCell className="text-xs tabular">
                      {e.data_inicio ? `${formatDate(e.data_inicio)}${e.data_fim && e.data_fim !== e.data_inicio ? ` a ${formatDate(e.data_fim)}` : ""}` : "A definir"}
                      {e.data_resultado_prevista && <span className="text-muted-foreground block">Resultado: {formatDate(e.data_resultado_prevista)}</span>}
                    </TableCell>
                    <TableCell>
                      <StageStatusBadge status={e.status} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Button variant="ghost" size="icon" aria-label="Editar" onClick={() => setEdit(e)}>
                        <PencilIcon />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label="Excluir" onClick={() => setExcluir(e)}>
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
      {edit && <FormEtapa key={edit === "nova" ? "nova" : edit.id} etapa={edit === "nova" ? null : edit} proximaOrdem={(data?.length ?? 0) + 1} onClose={() => setEdit(null)} />}
      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(o) => !o && setExcluir(null)}
        title={`Excluir "${excluir?.nome}"?`}
        description="Etapas com importações ou versões vinculadas não podem ser excluídas."
        destructive
        confirmLabel="Excluir"
        onConfirm={() => excluir && remover.mutate(excluir.id, { onSettled: () => setExcluir(null) })}
      />
    </div>
  )
}

function FormEtapa({ etapa, proximaOrdem, onClose }: { etapa: Etapa | null; proximaOrdem: number; onClose: () => void }) {
  const { data: ref } = useQuery(referenciasQuery)
  const [f, setF] = useState({
    tipo: etapa?.tipo ?? ("objetiva" as TipoEtapa),
    nome: etapa?.nome ?? "",
    descricao: etapa?.descricao ?? "",
    ordem: String(etapa?.ordem ?? proximaOrdem),
    cargos: (etapa?.cargos.split(";") ?? ["agente", "escrivao"]) as CargoSlug[],
    dataInicio: etapa?.data_inicio ?? "",
    dataFim: etapa?.data_fim ?? "",
    dataResultadoPrevista: etapa?.data_resultado_prevista ?? "",
    status: etapa?.status ?? ("aguardando" as StatusEtapa),
    publicacaoId: etapa?.publicacao_id ?? NENHUMA,
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const salvar = useAdminMutation(
    () =>
      api(etapa ? `/admin/etapas/${etapa.id}` : "/admin/etapas", {
        method: etapa ? "PATCH" : "POST",
        body: {
          ...f,
          ordem: Number(f.ordem) || 0,
          descricao: f.descricao || null,
          dataInicio: f.dataInicio || null,
          dataFim: f.dataFim || null,
          dataResultadoPrevista: f.dataResultadoPrevista || null,
          publicacaoId: f.publicacaoId === NENHUMA ? null : f.publicacaoId,
        },
      }),
    "Etapa salva.",
  )
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{etapa ? "Editar etapa" : "Nova etapa"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="e-nome">Nome</Label>
            <Input id="e-nome" value={f.nome} onChange={(e) => set("nome", e.target.value)} maxLength={120} />
          </div>
          <div className="space-y-1.5">
            <Label>Tipo</Label>
            <Select value={f.tipo} onValueChange={(v) => set("tipo", v as TipoEtapa)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIPOS_ETAPA.map((t) => (
                  <SelectItem key={t} value={t}>
                    {TIPO_ETAPA_LABEL[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={f.status} onValueChange={(v) => set("status", v as StatusEtapa)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_ETAPA.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_ETAPA_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-ini">Início</Label>
            <Input id="e-ini" type="date" value={f.dataInicio} onChange={(e) => set("dataInicio", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-fim">Fim</Label>
            <Input id="e-fim" type="date" value={f.dataFim} onChange={(e) => set("dataFim", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-res">Resultado previsto</Label>
            <Input id="e-res" type="date" value={f.dataResultadoPrevista} onChange={(e) => set("dataResultadoPrevista", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-ordem">Ordem</Label>
            <Input id="e-ordem" inputMode="numeric" value={f.ordem} onChange={(e) => set("ordem", e.target.value.replace(/\D/g, ""))} />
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
            <Label>Publicação vinculada</Label>
            <Select value={f.publicacaoId} onValueChange={(v) => set("publicacaoId", v)}>
              <SelectTrigger className="w-full [&>span]:truncate">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-w-[min(90vw,560px)]">
                <SelectItem value={NENHUMA}>Nenhuma</SelectItem>
                {ref?.publicacoes.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    <span className="truncate">{p.titulo}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="e-desc">Descrição</Label>
            <Textarea id="e-desc" value={f.descricao} onChange={(e) => set("descricao", e.target.value)} maxLength={500} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={f.nome.trim().length < 2 || f.cargos.length === 0 || salvar.isPending} onClick={() => salvar.mutate(undefined, { onSuccess: onClose })}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
