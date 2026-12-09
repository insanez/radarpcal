import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CARGO_LABEL, SITUACAO_LABEL, formatScore, type CargoSlug, type Situacao } from "@radar/shared"
import { AlertTriangleIcon, CheckCircle2Icon, FileJsonIcon, FileTextIcon, Loader2Icon, TerminalIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { useMemo, useState } from "react"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { errorMessage } from "@/components/error-state"
import { MetricCard } from "@/components/metric-card"
import { PageHeader } from "@/components/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { adminQuery, referenciasQuery, useAdminMutation } from "@/features/admin/api"
import { lerArquivo, type ArquivoLido } from "@/features/admin/arquivo-importacao"
import { StatusImportacao } from "@/features/admin/status-importacao"
import { api } from "@/lib/api"
import { formatDateTime, formatInt } from "@/lib/format"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/admin/importacao")({
  component: Page,
})

type Acao = "manter" | "pendente" | "eliminado"
interface Alteracao {
  inscricao: string
  nome: string | null
  antes: { notaObjetiva: number | null; notaDiscursiva: number | null; situacao: Situacao; classificacaoOficial: number | null } | null
  depois: { notaObjetiva: number | null; notaDiscursiva: number | null; situacao: Situacao; classificacaoOficial: number | null }
}
interface Lista<T> {
  total: number
  itens: T[]
}
interface RespostaPrevia {
  id: string
  previa: {
    totalRegistros: number
    existentes: number
    novos: Lista<Alteracao>
    notasAlteradas: Lista<Alteracao>
    eliminacoes: Lista<Alteracao>
    eliminacoesPorNotaMinima: number
    reintegracoes: Lista<Alteracao>
    outrasSituacoes: Lista<Alteracao>
    pendentesRevisao: Lista<Alteracao>
    naoLocalizados: Lista<{ inscricao: string; nome: string }>
    duplicados: Lista<{ linha: number; inscricao: string; motivo: string }>
    inconsistentes: Lista<{ linha: number; inscricao: string; motivo: string }>
    acaoNaoLocalizados: Acao
    classificacoesAlteradas: number
  }
  impacto: { concorrendo: number; cortes: { modalidade: string; imediatas: number | null }[]; empatesPendentes: number }
  avisos: string[]
}

const ETAPAS_FLUXO = [
  "Envio do arquivo",
  "Leitura e validação do formato",
  "Cargo, etapa e publicação de origem",
  "Regras do edital",
  "Comparação com o estado atual",
  "Prévia das alterações",
  "Confirmação com justificativa",
  "Publicação atômica e auditoria",
]

const ACAO_INFO: Record<Acao, { label: string; desc: string }> = {
  manter: { label: "Manter situação", desc: "Padrão. Ausência na lista não altera ninguém (ex.: resultado provisório, lista parcial)." },
  pendente: { label: "Marcar como pendente", desc: "Use em resultado provisório de aptos: quem não aparece fica em análise/recurso." },
  eliminado: { label: "Eliminar quem não aparece", desc: "Somente quando o edital determinar (ex.: relação FINAL de aptos ou convocação com cláusula de barreira)." },
}

function Page() {
  const { data: ref } = useQuery(referenciasQuery)
  const [arquivo, setArquivo] = useState<ArquivoLido | null>(null)
  const [erroArquivo, setErroArquivo] = useState<string | null>(null)
  const [pdf, setPdf] = useState(false)
  const [cargo, setCargo] = useState<CargoSlug | "">("")
  const [etapaId, setEtapaId] = useState("")
  const [publicacaoId, setPublicacaoId] = useState("")
  const [tipoResultado, setTipoResultado] = useState<"provisorio" | "definitivo">("definitivo")
  const [acao, setAcao] = useState<Acao>("manter")
  const [minObj, setMinObj] = useState("")
  const [minDisc, setMinDisc] = useState("")
  const [resultado, setResultado] = useState<RespostaPrevia | null>(null)
  const [descricao, setDescricao] = useState("")
  const [justificativa, setJustificativa] = useState("")

  const etapasDoCargo = useMemo(() => (ref?.etapas ?? []).filter((e) => !cargo || e.cargos.split(";").includes(cargo)), [ref, cargo])

  const aoEscolher = async (f: File | undefined) => {
    setResultado(null)
    setErroArquivo(null)
    setPdf(false)
    setArquivo(null)
    if (!f) return
    try {
      const a = await lerArquivo(f)
      setArquivo(a)
      if (a.meta?.cargo === "agente" || a.meta?.cargo === "escrivao") setCargo(a.meta.cargo)
      if (a.meta?.tipoResultado === "provisorio" || a.meta?.tipoResultado === "definitivo") setTipoResultado(a.meta.tipoResultado)
      if (a.meta?.edital && ref) {
        const p = ref.publicacoes.find((x) => x.numero === String(a.meta!.edital))
        if (p) setPublicacaoId(p.id)
      }
    } catch (e) {
      if (e instanceof Error && e.message === "PDF") setPdf(true)
      else setErroArquivo(e instanceof Error ? e.message : "Não foi possível ler o arquivo.")
    }
  }

  const previa = useAdminMutation(
    () =>
      api<RespostaPrevia>("/admin/importacoes/previa", {
        method: "POST",
        body: {
          cargo,
          etapaId,
          publicacaoId,
          tipoResultado,
          acaoNaoLocalizados: acao,
          notasMinimas: { objetiva: minObj || undefined, discursiva: minDisc || undefined },
          formato: arquivo!.formato,
          arquivoNome: arquivo!.nome,
          registros: arquivo!.registros,
        },
      }),
  )
  const publicar = useAdminMutation(
    () => api<{ numero: number }>(`/admin/importacoes/${resultado!.id}/publicar`, { method: "POST", body: { descricao, justificativa: justificativa || undefined } }),
    (r) => `Versão ${r.numero} publicada.`,
  )
  const descartar = useAdminMutation((id: string) => api(`/admin/importacoes/${id}/descartar`, { method: "POST" }), "Rascunho descartado.")

  const podePrevia = arquivo && cargo && etapaId && publicacaoId && !previa.isPending
  const etapaAtual = !arquivo ? 0 : !(cargo && etapaId && publicacaoId) ? 2 : !resultado ? 3 : publicar.isSuccess ? 7 : 5

  const gerar = () =>
    previa.mutate(undefined, {
      onSuccess: (r) => {
        setResultado(r)
        const pub = ref?.publicacoes.find((p) => p.id === publicacaoId)
        if (!descricao && pub) setDescricao(pub.titulo.replace(/^Edital n[º°]\s*\d+\s*[–-]\s*/i, "").slice(0, 160))
      },
    })

  const reiniciar = () => {
    setArquivo(null)
    setResultado(null)
    setDescricao("")
    setJustificativa("")
    publicar.reset()
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Importação de resultados" description="Nada fica público antes da sua confirmação. Cada publicação gera uma nova versão do ranking, com auditoria e possibilidade de restauração." />

      <ol className="flex flex-wrap gap-1.5" aria-label="Etapas da importação">
        {ETAPAS_FLUXO.map((e, i) => (
          <li
            key={e}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs",
              i < etapaAtual ? "border-success/30 bg-success/10 text-success" : i === etapaAtual ? "border-primary/50 bg-primary/10 text-primary font-medium" : "text-muted-foreground",
            )}
          >
            {i + 1}. {e}
          </li>
        ))}
      </ol>

      {publicar.isSuccess ? (
        <Alert className="border-success/40">
          <CheckCircle2Icon className="text-success" />
          <AlertTitle>Versão {publicar.data.numero} publicada</AlertTitle>
          <AlertDescription>
            O ranking, as estatísticas e a evolução já refletem esta publicação.
            <Button variant="outline" size="sm" className="mt-2 w-fit" onClick={reiniciar}>
              Nova importação
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
          <Card className="h-fit gap-4 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">1. Arquivo e origem</CardTitle>
              <CardDescription>JSON da ferramenta de conversão ou CSV com cabeçalho.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 px-4">
              <label className="hover:bg-muted/40 flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center">
                <UploadIcon className="text-muted-foreground size-6" />
                <span className="text-sm font-medium">{arquivo ? arquivo.nome : "Escolher arquivo (.json, .csv ou .pdf)"}</span>
                {arquivo && (
                  <span className="text-muted-foreground text-xs">
                    {arquivo.formato.toUpperCase()} · {formatInt(arquivo.registros.length)} registros
                  </span>
                )}
                <input type="file" accept=".json,.csv,.pdf,application/json,text/csv,application/pdf" className="sr-only" onChange={(e) => void aoEscolher(e.target.files?.[0])} />
              </label>
              {erroArquivo && <p className="text-destructive text-sm">{erroArquivo}</p>}
              {arquivo?.meta?.avisos && arquivo.meta.avisos.length > 0 && (
                <Alert>
                  <AlertTriangleIcon />
                  <AlertTitle>Avisos da conversão</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc pl-4 text-xs">
                      {arquivo.meta.avisos.slice(0, 6).map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
              {pdf && <InstrucoesPdf />}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Cargo</Label>
                  <Select value={cargo} onValueChange={(v) => setCargo(v as CargoSlug)}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      {ref?.cargos.map((c) => (
                        <SelectItem key={c.slug} value={c.slug}>
                          {CARGO_LABEL[c.slug]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Tipo de resultado</Label>
                  <Select value={tipoResultado} onValueChange={(v) => setTipoResultado(v as "provisorio")}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="provisorio">Provisório</SelectItem>
                      <SelectItem value="definitivo">Definitivo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Etapa</Label>
                <Select value={etapaId} onValueChange={setEtapaId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecione a etapa" />
                  </SelectTrigger>
                  <SelectContent>
                    {etapasDoCargo.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Publicação oficial de origem</Label>
                <Select value={publicacaoId} onValueChange={setPublicacaoId}>
                  <SelectTrigger className="w-full [&>span]:truncate">
                    <SelectValue placeholder="Selecione o edital" />
                  </SelectTrigger>
                  <SelectContent className="max-w-[min(90vw,560px)]">
                    {ref?.publicacoes.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        <span className="truncate">{p.titulo}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-muted-foreground text-xs">Não está na lista? Cadastre em Publicações antes de importar.</p>
              </div>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Candidatos ativos que NÃO aparecem no arquivo</legend>
                <RadioGroup value={acao} onValueChange={(v) => setAcao(v as Acao)} className="gap-2">
                  {(Object.keys(ACAO_INFO) as Acao[]).map((k) => (
                    <label key={k} className={cn("flex cursor-pointer gap-2 rounded-md border p-2.5", acao === k && "border-primary/50 bg-primary/5")}>
                      <RadioGroupItem value={k} className="mt-0.5" />
                      <span>
                        <span className={cn("block text-sm font-medium", k === "eliminado" && "text-destructive")}>{ACAO_INFO[k].label}</span>
                        <span className="text-muted-foreground block text-xs">{ACAO_INFO[k].desc}</span>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              </fieldset>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="min-obj">Nota mínima objetiva</Label>
                  <Input id="min-obj" inputMode="decimal" placeholder="Opcional" value={minObj} onChange={(e) => setMinObj(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="min-disc">Nota mínima discursiva</Label>
                  <Input id="min-disc" inputMode="decimal" placeholder="Opcional" value={minDisc} onChange={(e) => setMinDisc(e.target.value)} />
                </div>
              </div>
              <Button className="w-full" disabled={!podePrevia} onClick={gerar}>
                {previa.isPending ? <Loader2Icon className="animate-spin" /> : <FileJsonIcon />} Gerar prévia
              </Button>
              {previa.error && <p className="text-destructive text-sm">{errorMessage(previa.error)}</p>}
            </CardContent>
          </Card>

          <div className="min-w-0 space-y-4">
            {!resultado ? (
              <Card className="text-muted-foreground grid min-h-[300px] place-items-center p-8 text-center text-sm">
                A prévia aparece aqui. Ela compara o arquivo com o estado atual e mostra exatamente o que mudará, sem publicar nada.
              </Card>
            ) : (
              <Previa
                r={resultado}
                descricao={descricao}
                setDescricao={setDescricao}
                justificativa={justificativa}
                setJustificativa={setJustificativa}
                publicando={publicar.isPending}
                onPublicar={() => publicar.mutate(undefined)}
                onDescartar={() => descartar.mutate(resultado.id, { onSuccess: () => setResultado(null) })}
              />
            )}
          </div>
        </div>
      )}
      <Importacoes onDescartar={(id) => descartar.mutate(id)} />
    </div>
  )
}

function Previa(p: {
  r: RespostaPrevia
  descricao: string
  setDescricao: (v: string) => void
  justificativa: string
  setJustificativa: (v: string) => void
  publicando: boolean
  onPublicar: () => void
  onDescartar: () => void
}) {
  const v = p.r.previa
  const exigeJustificativa = v.acaoNaoLocalizados === "eliminado" || v.eliminacoes.total > 0
  const podePublicar = p.descricao.trim().length >= 3 && (!exigeJustificativa || p.justificativa.trim().length >= 5)
  const abas: { id: string; label: string; total: number; tone?: string; conteudo: React.ReactNode }[] = [
    { id: "elim", label: "Eliminações", total: v.eliminacoes.total, tone: "text-destructive", conteudo: <TabelaAlt itens={v.eliminacoes.itens} /> },
    { id: "nao", label: "Não localizados", total: v.naoLocalizados.total, conteudo: <TabelaSimples itens={v.naoLocalizados.itens.map((x) => ({ inscricao: x.inscricao, texto: x.nome }))} /> },
    { id: "novos", label: "Novos", total: v.novos.total, conteudo: <TabelaAlt itens={v.novos.itens} /> },
    { id: "notas", label: "Notas alteradas", total: v.notasAlteradas.total, conteudo: <TabelaAlt itens={v.notasAlteradas.itens} /> },
    { id: "reint", label: "Reintegrações", total: v.reintegracoes.total, conteudo: <TabelaAlt itens={v.reintegracoes.itens} /> },
    { id: "outras", label: "Outras situações", total: v.outrasSituacoes.total, conteudo: <TabelaAlt itens={v.outrasSituacoes.itens} /> },
    { id: "pend", label: "Pendentes de revisão", total: v.pendentesRevisao.total, tone: "text-warning", conteudo: <TabelaAlt itens={v.pendentesRevisao.itens} /> },
    {
      id: "inc",
      label: "Inconsistências",
      total: v.inconsistentes.total + v.duplicados.total,
      tone: "text-warning",
      conteudo: <TabelaSimples itens={[...v.inconsistentes.itens, ...v.duplicados.itens].map((x) => ({ inscricao: x.inscricao, texto: `Linha ${x.linha}: ${x.motivo}` }))} />,
    },
  ]
  const primeira = abas.find((a) => a.total > 0)?.id ?? "elim"
  return (
    <>
      {p.r.avisos.map((a) => (
        <Alert key={a}>
          <AlertTriangleIcon />
          <AlertDescription>{a}</AlertDescription>
        </Alert>
      ))}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard label="Registros no arquivo" value={formatInt(v.totalRegistros)} hint={`${formatInt(v.existentes)} já monitorados`} />
        <MetricCard label="Eliminações" tone="negative" value={formatInt(v.eliminacoes.total)} hint={v.eliminacoesPorNotaMinima ? `${formatInt(v.eliminacoesPorNotaMinima)} por nota mínima` : undefined} />
        <MetricCard label="Classificações alteradas" tone="primary" value={formatInt(v.classificacoesAlteradas)} />
        <MetricCard label="Concorrendo após publicar" tone="positive" value={formatInt(p.r.impacto.concorrendo)} />
      </div>
      <Card className="gap-0 overflow-hidden py-0">
        <Tabs defaultValue={primeira}>
          <div className="overflow-x-auto border-b px-2 pt-2">
            <TabsList className="bg-transparent">
              {abas.map((a) => (
                <TabsTrigger key={a.id} value={a.id} className="gap-1.5">
                  {a.label}
                  <Badge variant="secondary" className={cn("h-5 px-1.5 tabular", a.total > 0 && a.tone)}>
                    {formatInt(a.total)}
                  </Badge>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {abas.map((a) => (
            <TabsContent key={a.id} value={a.id} className="max-h-[420px] overflow-auto">
              {a.total === 0 ? <p className="text-muted-foreground p-6 text-center text-sm">Nada nesta categoria.</p> : a.conteudo}
              {a.total > 300 && <p className="text-muted-foreground p-2 text-center text-xs">Mostrando 300 de {formatInt(a.total)}.</p>}
            </TabsContent>
          ))}
        </Tabs>
      </Card>
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Confirmar publicação</CardTitle>
          <CardDescription>A publicação é atômica: tudo é aplicado de uma vez ou nada muda.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 px-4">
          <div className="space-y-1.5">
            <Label htmlFor="desc">Descrição da versão (aparece para os candidatos)</Label>
            <Input id="desc" maxLength={160} value={p.descricao} onChange={(e) => p.setDescricao(e.target.value)} placeholder="Ex.: Resultado final na prova de capacidade física" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="just">Justificativa {exigeJustificativa ? "(obrigatória: há eliminações)" : "(opcional)"}</Label>
            <Textarea id="just" maxLength={500} value={p.justificativa} onChange={(e) => p.setJustificativa(e.target.value)} placeholder="Ex.: Edital nº 19, relação final de aptos; não listados eliminados conforme subitem 11.3." />
          </div>
          <div className="flex flex-wrap gap-2">
            <ConfirmDialog
              trigger={
                <Button disabled={!podePublicar || p.publicando}>
                  {p.publicando ? <Loader2Icon className="animate-spin" /> : <CheckCircle2Icon />} Publicar nova versão
                </Button>
              }
              title="Publicar esta importação?"
              description={`${formatInt(v.eliminacoes.total)} eliminações, ${formatInt(v.classificacoesAlteradas)} classificações alteradas. A nova versão fica visível imediatamente e pode ser revertida no Histórico.`}
              confirmLabel="Publicar"
              onConfirm={p.onPublicar}
            />
            <Button variant="ghost" onClick={p.onDescartar}>
              <Trash2Icon /> Descartar
            </Button>
          </div>
        </CardContent>
      </Card>
    </>
  )
}

const notaSit = (x: Alteracao["depois"] | null) =>
  x ? `${formatScore(x.notaObjetiva)} / ${formatScore(x.notaDiscursiva)} · ${SITUACAO_LABEL[x.situacao]}${x.classificacaoOficial ? ` · ${x.classificacaoOficial}º` : ""}` : "—"

function TabelaAlt({ itens }: { itens: Alteracao[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Inscrição</TableHead>
          <TableHead>Nome</TableHead>
          <TableHead>Antes (obj. / disc. · situação)</TableHead>
          <TableHead>Depois</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {itens.map((a, i) => (
          <TableRow key={`${a.inscricao}-${i}`}>
            <TableCell className="font-mono text-xs">{a.inscricao}</TableCell>
            <TableCell className="max-w-[220px] truncate">{a.nome ?? "—"}</TableCell>
            <TableCell className="text-muted-foreground text-xs tabular">{notaSit(a.antes)}</TableCell>
            <TableCell className="text-xs tabular">{notaSit(a.depois)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function TabelaSimples({ itens }: { itens: { inscricao: string; texto: string }[] }) {
  return (
    <Table>
      <TableBody>
        {itens.map((a, i) => (
          <TableRow key={`${a.inscricao}-${i}`}>
            <TableCell className="w-28 font-mono text-xs">{a.inscricao}</TableCell>
            <TableCell className="text-sm">{a.texto}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function InstrucoesPdf() {
  return (
    <Alert>
      <TerminalIcon />
      <AlertTitle>PDF: converta com a ferramenta local</AlertTitle>
      <AlertDescription className="space-y-2 text-xs">
        <p>A leitura de PDFs do Cebraspe é feita no seu computador (Python + PyMuPDF), e o resultado é enviado aqui como JSON:</p>
        <pre className="bg-muted overflow-x-auto rounded p-2 font-mono text-[11px] leading-relaxed">
          {`pip install pymupdf
python scripts/importador/importador.py inspecionar EDITAL.pdf
python scripts/importador/importador.py converter EDITAL.pdf \\
  --cargo agente --saida agente.json`}
        </pre>
        <p>Para guardar uma cópia do PDF, anexe-o à publicação em Publicações.</p>
      </AlertDescription>
    </Alert>
  )
}

interface ImportacaoLinha {
  id: string
  status: string
  arquivo_nome: string
  cargo: string
  etapa: string | null
  publicacao: string | null
  versao: number | null
  total_registros: number
  criado_em: string
  criado_por: string
  publicada_em: string | null
}

function Importacoes({ onDescartar }: { onDescartar: (id: string) => void }) {
  const { data } = useQuery(adminQuery<ImportacaoLinha[]>("/importacoes"))
  if (!data?.length) return null
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="px-4 py-4">
        <CardTitle className="text-base">Importações</CardTitle>
      </CardHeader>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Arquivo</TableHead>
              <TableHead>Cargo</TableHead>
              <TableHead>Etapa</TableHead>
              <TableHead className="text-right">Registros</TableHead>
              <TableHead>Versão</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.slice(0, 50).map((i) => (
              <TableRow key={i.id}>
                <TableCell className="max-w-[260px]">
                  <span className="flex items-center gap-1.5 text-sm">
                    <FileTextIcon className="text-muted-foreground size-3.5 shrink-0" />
                    <span className="truncate">{i.arquivo_nome}</span>
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {i.criado_por} · {formatDateTime(i.publicada_em ?? i.criado_em)}
                  </span>
                </TableCell>
                <TableCell>{i.cargo}</TableCell>
                <TableCell className="max-w-[200px] truncate text-sm">{i.etapa}</TableCell>
                <TableCell className="text-right tabular">{formatInt(i.total_registros)}</TableCell>
                <TableCell className="tabular">{i.versao ?? "—"}</TableCell>
                <TableCell>
                  <StatusImportacao status={i.status} />
                </TableCell>
                <TableCell>
                  {i.status === "rascunho" && (
                    <Button variant="ghost" size="sm" onClick={() => onDescartar(i.id)}>
                      Descartar
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  )
}
