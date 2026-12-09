import { useQuery } from "@tanstack/react-query"
import { Link, createFileRoute } from "@tanstack/react-router"
import { ActivityIcon, ArrowRightIcon, FileUpIcon, RadioIcon, UsersIcon } from "lucide-react"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { MetricCard } from "@/components/metric-card"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { adminQuery } from "@/features/admin/api"
import { StatusImportacao } from "@/features/admin/status-importacao"
import { formatDateTime, formatInt } from "@/lib/format"

export const Route = createFileRoute("/admin/")({
  component: Page,
})

interface Dashboard {
  concurso: { nome: string; ambiente: string }
  exibirNomes: boolean
  cargos: { slug: string; nome: string; versaoAtiva: { numero: number; descricao: string; publicadaEm: string } | null; total: number; concorrendo: number; pendentes: number; versoes: number }[]
  ultimasImportacoes: { id: string; status: string; arquivo_nome: string; cargo: string; etapa: string | null; criado_em: string; publicada_em: string | null; criado_por: string; previa: Record<string, number> | null; total_registros: number | null }[]
  rascunhos: number
  auditoria: { id: number; ator_id: string | null; acao: string; entidade: string; criado_em: string }[]
  acessos: { online: number; visualizacoesHoje: number; visitantesHoje: number; visualizacoesUltimaHora: number }
}

function Page() {
  const { data, error, isPending, refetch } = useQuery(adminQuery<Dashboard>("/dashboard", undefined, { refetchInterval: 30_000 }))
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (isPending) return <LoadingSkeleton />
  return (
    <div className="space-y-4">
      <PageHeader
        title="Dashboard"
        description={
          <>
            Concurso ativo: <strong>{data.concurso.nome}</strong> <Badge variant="outline">{data.concurso.ambiente}</Badge>
          </>
        }
        actions={
          <Button asChild size="sm">
            <Link to="/admin/importacao">
              <FileUpIcon /> Nova importação
            </Link>
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Online agora" icon={RadioIcon} tone="positive" value={formatInt(data.acessos.online)} />
        <MetricCard label="Visualizações hoje" icon={ActivityIcon} value={formatInt(data.acessos.visualizacoesHoje)} hint={`${formatInt(data.acessos.visualizacoesUltimaHora)} na última hora`} />
        <MetricCard label="Visitantes únicos hoje" icon={UsersIcon} value={formatInt(data.acessos.visitantesHoje)} />
        <MetricCard label="Rascunhos de importação" icon={FileUpIcon} tone={data.rascunhos > 0 ? "warning" : "default"} value={formatInt(data.rascunhos)} hint="Aguardando confirmação" />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {data.cargos.map((c) => (
          <Card key={c.slug} className="gap-2 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">{c.nome}</CardTitle>
              <CardDescription>
                {c.versaoAtiva ? `Versão ${c.versaoAtiva.numero}: ${c.versaoAtiva.descricao} (${formatDateTime(c.versaoAtiva.publicadaEm)})` : "Nenhuma versão publicada"}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-4 gap-2 px-4 text-center">
              {[
                ["Monitorados", c.total],
                ["Concorrendo", c.concorrendo],
                ["Pendentes", c.pendentes],
                ["Versões", c.versoes],
              ].map(([l, v]) => (
                <div key={l as string} className="bg-muted/40 rounded-md border px-2 py-2">
                  <p className="text-muted-foreground text-[11px]">{l}</p>
                  <p className="font-semibold tabular">{formatInt(v as number)}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="gap-0 py-0 lg:col-span-2">
          <CardHeader className="px-4 py-4">
            <CardTitle className="text-base">Últimas importações</CardTitle>
            <CardAction>
              <Button asChild variant="ghost" size="sm">
                <Link to="/admin/historico">
                  Histórico <ArrowRightIcon />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Arquivo</TableHead>
                <TableHead>Cargo</TableHead>
                <TableHead className="text-right">Registros</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.ultimasImportacoes.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="max-w-[240px]">
                    <span className="block truncate text-sm">{i.arquivo_nome}</span>
                    <span className="text-muted-foreground text-xs">
                      {i.etapa} · {formatDateTime(i.publicada_em ?? i.criado_em)}
                    </span>
                  </TableCell>
                  <TableCell>{i.cargo}</TableCell>
                  <TableCell className="text-right tabular">{formatInt(i.total_registros ?? i.previa?.totalRegistros ?? null)}</TableCell>
                  <TableCell>
                    <StatusImportacao status={i.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Atividade recente</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 px-4">
            {data.auditoria.map((l) => (
              <div key={l.id} className="text-sm">
                <p className="font-medium">{l.acao.replace(/_/g, " ")}</p>
                <p className="text-muted-foreground text-xs">
                  {l.ator_id ?? "sistema"} · {formatDateTime(l.criado_em)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
