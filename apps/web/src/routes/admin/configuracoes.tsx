import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CRITERIOS_DESEMPATE, CRITERIO_DESEMPATE_LABEL, MODALIDADES, MODALIDADE_LABEL, type CriterioDesempate, type RegrasClassificacao } from "@radar/shared"
import { PlusIcon } from "lucide-react"
import { useState } from "react"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { adminEuQuery, adminQuery, useAdminMutation } from "@/features/admin/api"
import { api } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

export const Route = createFileRoute("/admin/configuracoes")({
  component: Page,
})

interface Config {
  exibirNomes: boolean
  turnstileObrigatorio: boolean
  concursos: { id: string; nome: string; ambiente: string; ativo: number; banca: string; orgao: string }[]
  administradores: { id: string; email: string; nome: string; papel: "admin" | "editor"; ativo: number; ultimo_acesso_em: string | null; login_configurado: number }[]
  cargos: { slug: string; nome: string; regras: RegrasClassificacao | null }[]
}

function Page() {
  const { data, error, isPending, refetch } = useQuery(adminQuery<Config>("/configuracoes"))
  const { data: eu } = useQuery(adminEuQuery)
  const somenteLeitura = eu?.papel !== "admin"
  const alterar = useAdminMutation((b: Partial<Pick<Config, "exibirNomes" | "turnstileObrigatorio">>) => api("/admin/configuracoes", { method: "PATCH", body: b }), "Configuração salva.")
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (isPending) return <LoadingSkeleton />
  return (
    <div className="space-y-4">
      <PageHeader title="Configurações" description={somenteLeitura ? "Seu papel é Editor: as configurações estão em modo leitura." : "Alterações ficam registradas na auditoria."} />
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Exibição</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 px-4">
          <Linha
            titulo="Exibir nomes dos candidatos"
            desc="As listas do Cebraspe são públicas e nominais. Desligado, o ranking mostra apenas inscrições mascaradas."
            checked={data.exibirNomes}
            disabled={somenteLeitura}
            onChange={(v) => alterar.mutate({ exibirNomes: v })}
          />
          <Linha
            titulo="Exigir verificação anti-robô (Turnstile) no acesso"
            desc="Recomendado em produção. Requer as chaves do Turnstile configuradas no Worker."
            checked={data.turnstileObrigatorio}
            disabled={somenteLeitura}
            onChange={(v) => alterar.mutate({ turnstileObrigatorio: v })}
          />
        </CardContent>
      </Card>
      <Concursos concursos={data.concursos} disabled={somenteLeitura} />
      {data.cargos.map((c) => (
        <Regras key={c.slug} slug={c.slug} nome={c.nome} regras={c.regras} disabled={somenteLeitura} />
      ))}
      <Administradores admins={data.administradores} disabled={somenteLeitura} meuId={eu?.id} loginPorSenha={eu?.modo === "senha"} />
    </div>
  )
}

function Linha({ titulo, desc, checked, onChange, disabled }: { titulo: string; desc: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center justify-between gap-4 rounded-md border p-3">
      <span>
        <span className="block text-sm font-medium">{titulo}</span>
        <span className="text-muted-foreground block text-xs">{desc}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </label>
  )
}

function Concursos({ concursos, disabled }: { concursos: Config["concursos"]; disabled: boolean }) {
  const [alvo, setAlvo] = useState<string | null>(null)
  const [just, setJust] = useState("")
  const ativar = useAdminMutation((id: string) => api(`/admin/concursos/${id}/ativar`, { method: "POST", body: { justificativa: just } }), "Concurso ativado.")
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-base">Concurso exibido no site</CardTitle>
        <CardDescription>Troque para o concurso oficial quando a PCAL publicar resultados. Todas as sessões de candidatos são encerradas na troca.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 px-4">
        {concursos.map((k) => (
          <div key={k.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
            <span>
              <span className="block text-sm font-medium">{k.nome}</span>
              <span className="text-muted-foreground text-xs">
                {k.orgao} · {k.banca} · <Badge variant="outline">{k.ambiente}</Badge>
              </span>
            </span>
            {k.ativo ? (
              <Badge className="bg-success text-success-foreground">Ativo</Badge>
            ) : (
              <Button variant="outline" size="sm" disabled={disabled} onClick={() => setAlvo(k.id)}>
                Ativar
              </Button>
            )}
          </div>
        ))}
      </CardContent>
      <ConfirmDialog
        open={!!alvo}
        onOpenChange={(o) => !o && setAlvo(null)}
        title="Trocar o concurso exibido?"
        description="Os candidatos precisarão entrar novamente com a inscrição do novo concurso."
        disabled={just.trim().length < 5}
        onConfirm={() => alvo && ativar.mutate(alvo, { onSettled: () => setAlvo(null) })}
      >
        <Textarea placeholder="Justificativa" value={just} onChange={(e) => setJust(e.target.value)} />
      </ConfirmDialog>
    </Card>
  )
}

function Regras({ slug, nome, regras, disabled }: { slug: string; nome: string; regras: RegrasClassificacao | null; disabled: boolean }) {
  const base: RegrasClassificacao = regras ?? {
    pesos: { objetiva: 1, discursiva: 1 },
    criteriosDesempate: [],
    vagas: { ampla: 0, negros: 0, pcd: 0 },
    cadastroReserva: { ampla: 0, negros: 0, pcd: 0 },
    reverterVagasNaoPreenchidas: true,
  }
  const [r, setR] = useState(base)
  const [fonte, setFonte] = useState("")
  const [just, setJust] = useState("")
  const salvar = useAdminMutation(() => api(`/admin/cargos/${slug}/regras`, { method: "PUT", body: { regras: r, fonte: fonte || null, justificativa: just } }), "Regras salvas e ranking recalculado.")
  const num = (v: string) => Math.max(0, Math.min(10000, Number(v.replace(/\D/g, "")) || 0))
  const mudou = JSON.stringify(r) !== JSON.stringify(base)
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-base">Regras de classificação: {nome}</CardTitle>
        <CardDescription>Use apenas o que está no edital. Salvar gera uma nova versão recalculada do ranking.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 px-4">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead />
                {MODALIDADES.map((m) => (
                  <TableHead key={m}>{MODALIDADE_LABEL[m]}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(["vagas", "cadastroReserva"] as const).map((k) => (
                <TableRow key={k}>
                  <TableCell className="font-medium">{k === "vagas" ? "Vagas imediatas" : "Cadastro de reserva"}</TableCell>
                  {MODALIDADES.map((m) => (
                    <TableCell key={m}>
                      <Input className="w-24" inputMode="numeric" disabled={disabled} value={String(r[k][m])} onChange={(e) => setR({ ...r, [k]: { ...r[k], [m]: num(e.target.value) } })} aria-label={`${k} ${m}`} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Peso da objetiva</Label>
            <Input inputMode="numeric" disabled={disabled} value={String(r.pesos.objetiva)} onChange={(e) => setR({ ...r, pesos: { ...r.pesos, objetiva: Math.min(10, num(e.target.value)) } })} />
          </div>
          <div className="space-y-1.5">
            <Label>Peso da discursiva</Label>
            <Input inputMode="numeric" disabled={disabled} value={String(r.pesos.discursiva)} onChange={(e) => setR({ ...r, pesos: { ...r.pesos, discursiva: Math.min(10, num(e.target.value)) } })} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Critérios de desempate (na ordem do edital)</Label>
          <div className="flex flex-wrap items-center gap-2">
            {r.criteriosDesempate.map((c, i) => (
              <Badge key={c} variant="secondary" className="gap-1">
                {i + 1}. {CRITERIO_DESEMPATE_LABEL[c]}
                {!disabled && (
                  <button type="button" className="ml-1" aria-label="Remover" onClick={() => setR({ ...r, criteriosDesempate: r.criteriosDesempate.filter((x) => x !== c) })}>
                    ×
                  </button>
                )}
              </Badge>
            ))}
            {!disabled && r.criteriosDesempate.length < CRITERIOS_DESEMPATE.length && (
              <Select value="" onValueChange={(v) => setR({ ...r, criteriosDesempate: [...r.criteriosDesempate, v as CriterioDesempate] })}>
                <SelectTrigger size="sm" className="w-[200px]">
                  <PlusIcon className="size-3.5" />
                  <SelectValue placeholder="Adicionar critério" />
                </SelectTrigger>
                <SelectContent>
                  {CRITERIOS_DESEMPATE.filter((c) => !r.criteriosDesempate.includes(c)).map((c) => (
                    <SelectItem key={c} value={c}>
                      {CRITERIO_DESEMPATE_LABEL[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <p className="text-muted-foreground text-xs">Critérios que dependem de dados não publicados (ex.: idade) deixam o empate marcado como pendente.</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox disabled={disabled} checked={r.reverterVagasNaoPreenchidas} onCheckedChange={(v) => setR({ ...r, reverterVagasNaoPreenchidas: v === true })} />
          Vagas reservadas não preenchidas revertem para a ampla concorrência
        </label>
        {mudou && !disabled && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Input placeholder="Fonte (ex.: Edital nº 1, item 2.1)" value={fonte} onChange={(e) => setFonte(e.target.value)} maxLength={300} />
            <Input placeholder="Justificativa (obrigatória)" value={just} onChange={(e) => setJust(e.target.value)} maxLength={500} />
            <div className="flex gap-2 sm:col-span-2">
              <Button disabled={just.trim().length < 5 || salvar.isPending} onClick={() => salvar.mutate(undefined)}>
                Salvar e recalcular
              </Button>
              <Button variant="ghost" onClick={() => setR(base)}>
                Desfazer
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Administradores({ admins, disabled, meuId, loginPorSenha }: { admins: Config["administradores"]; disabled: boolean; meuId?: string; loginPorSenha: boolean }) {
  const [email, setEmail] = useState("")
  const [nome, setNome] = useState("")
  const [papel, setPapel] = useState<"admin" | "editor">("editor")
  const incluir = useAdminMutation(() => api("/admin/administradores", { method: "POST", body: { email, nome, papel } }), "Administrador incluído.")
  const alterar = useAdminMutation(({ id, ativo }: { id: string; ativo: boolean }) => api(`/admin/administradores/${id}`, { method: "PATCH", body: { ativo } }), "Acesso atualizado.")
  const [link, setLink] = useState<{ nome: string; url: string } | null>(null)
  const convite = useAdminMutation((id: string) => api<{ url: string }>(`/admin/administradores/${id}/convite`, { method: "POST" }), "Link de acesso gerado.")
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-base">Administradores</CardTitle>
        <CardDescription>
          {loginPorSenha
            ? "Cada pessoa entra com e-mail, senha e código do aplicativo autenticador. Gere um link de acesso para o primeiro login ou para redefinir a senha (vale 48 horas e um único uso)."
            : "Além desta lista, o e-mail precisa estar liberado na política do Cloudflare Access (com MFA)."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead>Papel</TableHead>
              <TableHead>Último acesso</TableHead>
              {loginPorSenha && <TableHead>Login</TableHead>}
              <TableHead>Ativo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {admins.map((a) => (
              <TableRow key={a.id}>
                <TableCell>
                  <span className="block text-sm">{a.nome}</span>
                  <span className="text-muted-foreground text-xs">{a.email}</span>
                </TableCell>
                <TableCell className="capitalize">{a.papel}</TableCell>
                <TableCell className="text-xs">{formatDateTime(a.ultimo_acesso_em)}</TableCell>
                {loginPorSenha && (
                  <TableCell className="space-y-1">
                    <Badge variant={a.login_configurado ? "secondary" : "outline"}>{a.login_configurado ? "Configurado" : "Pendente"}</Badge>
                    {!disabled && a.ativo === 1 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="block"
                        disabled={convite.isPending}
                        onClick={() => convite.mutate(a.id, { onSuccess: (r) => setLink({ nome: a.nome, url: r.url }) })}
                      >
                        {a.login_configurado ? "Redefinir acesso" : "Gerar link de acesso"}
                      </Button>
                    )}
                  </TableCell>
                )}
                <TableCell>
                  <Switch checked={a.ativo === 1} disabled={disabled || a.id === meuId} onCheckedChange={(v) => alterar.mutate({ id: a.id, ativo: v })} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {link && (
          <div className="bg-muted/50 space-y-2 rounded-md border p-3 text-sm">
            <p>
              Link de acesso de <strong>{link.nome}</strong>. Envie só para essa pessoa: ele vale 48 horas e funciona uma única vez.
            </p>
            <div className="flex gap-2">
              <Input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} aria-label="Link de acesso" />
              <Button variant="outline" onClick={() => void navigator.clipboard.writeText(link.url)}>
                Copiar
              </Button>
            </div>
          </div>
        )}
        {!disabled && (
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_140px_auto]">
            <Input placeholder="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input placeholder="Nome" value={nome} onChange={(e) => setNome(e.target.value)} />
            <Select value={papel} onValueChange={(v) => setPapel(v as "editor")}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="editor">Editor</SelectItem>
                <SelectItem value="admin">Administrador</SelectItem>
              </SelectContent>
            </Select>
            <Button disabled={!email.includes("@") || nome.trim().length < 2} onClick={() => incluir.mutate(undefined, { onSuccess: () => (setEmail(""), setNome("")) })}>
              Incluir
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
