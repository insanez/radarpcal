import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CARGO_LABEL, type CargoSlug } from "@radar/shared"
import { HistoryIcon, RotateCcwIcon } from "lucide-react"
import { useState } from "react"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { adminQuery, useAdminMutation } from "@/features/admin/api"
import { api } from "@/lib/api"
import { formatDateTime, formatInt } from "@/lib/format"

export const Route = createFileRoute("/admin/historico")({
  component: Page,
})

interface Versao {
  id: string
  numero: number
  descricao: string
  publicada_em: string
  ativa: number
  tipo_resultado: string | null
  criado_por: string
  etapa: string | null
  publicacao: string | null
  restaurada_de_numero: number | null
  concorrendo: number | null
}
interface Log {
  id: number
  ator_tipo: string
  ator_id: string | null
  acao: string
  entidade: string
  entidade_id: string | null
  antes: string | null
  depois: string | null
  justificativa: string | null
  criado_em: string
}

function Page() {
  return (
    <div className="space-y-4">
      <PageHeader title="Histórico de alterações" description="Versões publicadas do ranking e registro de auditoria de todas as ações administrativas." />
      <Tabs defaultValue="versoes" className="gap-4">
        <TabsList>
          <TabsTrigger value="versoes">Versões do ranking</TabsTrigger>
          <TabsTrigger value="auditoria">Auditoria</TabsTrigger>
        </TabsList>
        <TabsContent value="versoes">
          <Versoes />
        </TabsContent>
        <TabsContent value="auditoria">
          <Auditoria />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function Versoes() {
  const [cargo, setCargo] = useState<CargoSlug>("agente")
  const { data, error, isPending, refetch } = useQuery(adminQuery<Versao[]>("/versoes", { cargo }))
  const [alvo, setAlvo] = useState<Versao | null>(null)
  const [just, setJust] = useState("")
  const restaurar = useAdminMutation(
    (v: Versao) => api<{ numero: number }>(`/admin/versoes/${v.id}/restaurar`, { method: "POST", body: { justificativa: just } }),
    (r) => `Restaurado como versão ${r.numero}.`,
  )
  return (
    <div className="space-y-3">
      <ToggleGroup type="single" variant="outline" size="sm" value={cargo} onValueChange={(v) => v && setCargo(v as CargoSlug)}>
        <ToggleGroupItem value="agente">{CARGO_LABEL.agente}</ToggleGroupItem>
        <ToggleGroupItem value="escrivao">{CARGO_LABEL.escrivao}</ToggleGroupItem>
      </ToggleGroup>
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
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Etapa</TableHead>
                  <TableHead className="text-right">Concorrendo</TableHead>
                  <TableHead>Publicada</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((v) => (
                  <TableRow key={v.id} className={v.ativa ? "bg-primary/5" : undefined}>
                    <TableCell className="font-semibold tabular">{v.numero}</TableCell>
                    <TableCell className="max-w-[340px]">
                      <span className="block truncate font-medium">{v.descricao}</span>
                      <span className="text-muted-foreground block truncate text-xs">{v.publicacao ?? "Sem publicação vinculada"}</span>
                      <span className="mt-1 flex gap-1">
                        {v.ativa ? <Badge className="bg-success text-success-foreground">Ativa</Badge> : null}
                        {v.tipo_resultado === "provisorio" && <Badge variant="outline">Provisório</Badge>}
                        {v.restaurada_de_numero && <Badge variant="outline">Restauração da v{v.restaurada_de_numero}</Badge>}
                      </span>
                    </TableCell>
                    <TableCell className="text-sm">{v.etapa ?? "—"}</TableCell>
                    <TableCell className="text-right tabular">{formatInt(v.concorrendo)}</TableCell>
                    <TableCell className="text-xs">
                      {formatDateTime(v.publicada_em)}
                      <span className="text-muted-foreground block">{v.criado_por}</span>
                    </TableCell>
                    <TableCell>
                      {!v.ativa && (
                        <Button variant="outline" size="sm" onClick={() => setAlvo(v)}>
                          <RotateCcwIcon /> Restaurar
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
      <ConfirmDialog
        open={!!alvo}
        onOpenChange={(o) => !o && setAlvo(null)}
        title={`Restaurar a versão ${alvo?.numero}?`}
        description="Será criada uma NOVA versão com o mesmo estado (notas, situações e classificações oficiais). Nenhum histórico é apagado."
        confirmLabel="Restaurar"
        disabled={just.trim().length < 5}
        onConfirm={() => alvo && restaurar.mutate(alvo, { onSuccess: () => (setAlvo(null), setJust("")) })}
      >
        <div className="space-y-1.5">
          <Label htmlFor="just-rest">Justificativa (obrigatória)</Label>
          <Textarea id="just-rest" value={just} onChange={(e) => setJust(e.target.value)} maxLength={500} />
        </div>
      </ConfirmDialog>
    </div>
  )
}

function Auditoria() {
  const [pagina, setPagina] = useState(1)
  const { data, error, isPending, refetch } = useQuery(adminQuery<{ total: number; linhas: Log[]; porPagina: number }>("/auditoria", { pagina }))
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (isPending) return <LoadingSkeleton variant="table" />
  const paginas = Math.max(1, Math.ceil(data.total / data.porPagina))
  return (
    <div className="space-y-3">
      <Card className="gap-0 overflow-hidden py-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead>Quando</TableHead>
                <TableHead>Quem</TableHead>
                <TableHead>Ação</TableHead>
                <TableHead>Entidade</TableHead>
                <TableHead>Justificativa</TableHead>
                <TableHead>Detalhes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.linhas.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="text-xs whitespace-nowrap">{formatDateTime(l.criado_em)}</TableCell>
                  <TableCell className="text-xs">{l.ator_id ?? l.ator_tipo}</TableCell>
                  <TableCell className="text-sm font-medium">{l.acao.replace(/_/g, " ")}</TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {l.entidade}
                    {l.entidade_id ? ` · ${l.entidade_id.slice(0, 24)}` : ""}
                  </TableCell>
                  <TableCell className="max-w-[260px] text-xs">{l.justificativa ?? "—"}</TableCell>
                  <TableCell>
                    {(l.antes || l.depois) && (
                      <details className="text-xs">
                        <summary className="text-primary cursor-pointer">ver</summary>
                        <pre className="bg-muted mt-1 max-h-48 max-w-[360px] overflow-auto rounded p-2 text-[11px]">
                          {JSON.stringify({ antes: l.antes ? JSON.parse(l.antes) : null, depois: l.depois ? JSON.parse(l.depois) : null }, null, 1)}
                        </pre>
                      </details>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>
      <div className="flex items-center justify-end gap-2 text-sm">
        <HistoryIcon className="text-muted-foreground size-4" />
        <span className="text-muted-foreground">{formatInt(data.total)} registros</span>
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
  )
}
