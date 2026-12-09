import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { KeyRoundIcon, Loader2Icon, ShieldAlertIcon } from "lucide-react"
import { renderSVG } from "uqr"
import { z } from "zod"
import { EmptyState } from "@/components/empty-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LogoMark } from "@/components/logo"
import { ThemeToggle } from "@/components/theme-toggle"
import { errorMessage } from "@/components/error-state"
import { adminEuQuery } from "@/features/admin/api"
import { api } from "@/lib/api"

/**
 * Primeiro acesso / redefinição do login administrativo a partir de um link de convite:
 * cria a senha e cadastra o aplicativo autenticador (QR code), confirmando com um código.
 */
export const Route = createFileRoute("/admin_/configurar")({
  validateSearch: z.object({ token: z.string().catch("") }),
  component: ConfigurarAdmin,
})

interface Convite {
  email: string
  nome: string
  segredo: string
  otpauth: string
}

function ConfigurarAdmin() {
  const { token } = Route.useSearch()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const convite = useQuery({
    queryKey: ["admin", "convite", token],
    queryFn: () => api<Convite>("/admin/auth/convite", { query: { token } }),
    retry: false,
    staleTime: Infinity,
    enabled: token !== "",
  })
  const [senha, setSenha] = useState("")
  const [confirma, setConfirma] = useState("")
  const [codigo, setCodigo] = useState("")
  const [erro, setErro] = useState<string | null>(null)
  const qr = useMemo(() => (convite.data ? renderSVG(convite.data.otpauth, { border: 2 }) : ""), [convite.data])

  const salvar = useMutation({
    mutationFn: () => api("/admin/auth/convite", { method: "POST", body: { token, senha, codigo } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: adminEuQuery.queryKey })
      await navigate({ to: "/admin", replace: true })
    },
    onError: (e) => {
      setErro(errorMessage(e))
      setCodigo("")
    },
  })

  const senhasDiferentes = confirma !== "" && senha !== confirma

  return (
    <div className="relative flex min-h-dvh flex-col">
      <div className="absolute top-3 right-3">
        <ThemeToggle />
      </div>
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[460px] animate-fade-in space-y-6">
          <header className="flex flex-col items-center text-center">
            <LogoMark className="mb-3 size-12" />
            <h1 className="text-2xl font-semibold tracking-tight">Configurar acesso</h1>
            <p className="text-muted-foreground mt-1.5 text-sm">Administração do Radar Policial</p>
          </header>
          {token === "" || convite.isError ? (
            <EmptyState
              icon={ShieldAlertIcon}
              title="Link inválido ou expirado"
              description={convite.error ? errorMessage(convite.error) : "Abra o link completo que você recebeu ou peça um novo."}
            />
          ) : convite.isPending ? (
            <LoadingSkeleton />
          ) : (
            <Card className="gap-4 shadow-lg shadow-black/10">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <KeyRoundIcon className="size-4" /> Olá, {convite.data.nome}
                </CardTitle>
                <CardDescription>
                  Você vai entrar com <strong>{convite.data.email}</strong>, uma senha e um código do celular.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  className="space-y-5"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault()
                    setErro(null)
                    salvar.mutate()
                  }}
                >
                  <section className="space-y-3">
                    <h2 className="text-sm font-medium">1. Crie a sua senha</h2>
                    <p className="text-muted-foreground text-xs">Pelo menos 12 caracteres, misturando letras maiúsculas, minúsculas, números ou símbolos.</p>
                    <input type="email" autoComplete="username" value={convite.data.email} readOnly hidden />
                    <div className="space-y-1.5">
                      <Label htmlFor="senha">Nova senha</Label>
                      <Input id="senha" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="confirma">Repita a senha</Label>
                      <Input id="confirma" type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} aria-invalid={senhasDiferentes} />
                      {senhasDiferentes && <p className="text-destructive text-xs">As senhas não são iguais.</p>}
                    </div>
                  </section>

                  <section className="space-y-3">
                    <h2 className="text-sm font-medium">2. Cadastre o aplicativo autenticador</h2>
                    <p className="text-muted-foreground text-xs">
                      No celular, abra o Google Authenticator, Microsoft Authenticator ou outro app de códigos, toque em adicionar e leia o QR code.
                    </p>
                    <div className="mx-auto w-48 rounded-md bg-white p-2" role="img" aria-label="QR code do aplicativo autenticador" dangerouslySetInnerHTML={{ __html: qr }} />
                    <p className="text-muted-foreground text-center text-xs">
                      Sem câmera? Digite esta chave no app: <code className="bg-muted rounded px-1 font-mono break-all select-all">{convite.data.segredo}</code>
                    </p>
                  </section>

                  <section className="space-y-3">
                    <h2 className="text-sm font-medium">3. Confirme com o código do app</h2>
                    <Input
                      id="codigo"
                      aria-label="Código de 6 dígitos"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="000000"
                      value={codigo}
                      onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
                    />
                  </section>

                  {erro && (
                    <p role="alert" className="text-destructive text-sm">
                      {erro}
                    </p>
                  )}
                  <Button type="submit" className="w-full" disabled={salvar.isPending || senha.length < 12 || senha !== confirma || codigo.length !== 6}>
                    {salvar.isPending && <Loader2Icon className="animate-spin" />}
                    Salvar e entrar
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
        </div>
      </main>
    </div>
  )
}
