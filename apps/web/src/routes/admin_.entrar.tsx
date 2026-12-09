import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { Loader2Icon, LockKeyholeIcon } from "lucide-react"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LogoMark } from "@/components/logo"
import { ThemeToggle } from "@/components/theme-toggle"
import { errorMessage } from "@/components/error-state"
import { adminEuQuery } from "@/features/admin/api"
import { api } from "@/lib/api"

/** Login administrativo próprio: e-mail + senha + código do aplicativo autenticador. */
export const Route = createFileRoute("/admin_/entrar")({
  validateSearch: z.object({ voltar: z.string().optional() }),
  component: EntrarAdmin,
})

/** Só aceita voltar para dentro de /admin (evita redirecionamento aberto). */
function destinoSeguro(voltar?: string) {
  return voltar && /^\/admin(\/|$|\?)/.test(voltar) ? voltar : "/admin"
}

function EntrarAdmin() {
  const { voltar } = Route.useSearch()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [email, setEmail] = useState("")
  const [senha, setSenha] = useState("")
  const [codigo, setCodigo] = useState("")
  const [erro, setErro] = useState<string | null>(null)

  const entrar = useMutation({
    mutationFn: () => api("/admin/auth/entrar", { method: "POST", body: { email, senha, codigo } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: adminEuQuery.queryKey })
      await navigate({ href: destinoSeguro(voltar), replace: true })
    },
    onError: (e) => {
      setErro(errorMessage(e))
      setCodigo("")
    },
  })

  return (
    <div className="relative flex min-h-dvh flex-col">
      <div className="absolute top-3 right-3">
        <ThemeToggle />
      </div>
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[400px] animate-fade-in space-y-6">
          <header className="flex flex-col items-center text-center">
            <LogoMark className="mb-3 size-12" />
            <h1 className="text-2xl font-semibold tracking-tight">Administração</h1>
            <p className="text-muted-foreground mt-1.5 text-sm">Radar Policial</p>
          </header>
          <Card className="gap-4 shadow-lg shadow-black/10">
            <CardHeader className="text-center">
              <CardTitle className="flex items-center justify-center gap-2 text-base">
                <LockKeyholeIcon className="size-4" /> Entrar
              </CardTitle>
              <CardDescription>Use o seu e-mail, a sua senha e o código de 6 dígitos do aplicativo autenticador.</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="space-y-4"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault()
                  setErro(null)
                  entrar.mutate()
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="email">E-mail</Label>
                  <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="senha">Senha</Label>
                  <Input id="senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="codigo">Código do aplicativo</Label>
                  <Input
                    id="codigo"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{6}"
                    maxLength={6}
                    placeholder="000000"
                    required
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
                {erro && (
                  <p role="alert" className="text-destructive text-sm">
                    {erro}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={entrar.isPending || !email || !senha || codigo.length !== 6}>
                  {entrar.isPending && <Loader2Icon className="animate-spin" />}
                  Entrar
                </Button>
              </form>
            </CardContent>
          </Card>
          <p className="text-muted-foreground text-center text-xs text-balance">
            Primeiro acesso ou esqueceu a senha? Peça a um administrador um novo link de acesso.
          </p>
        </div>
      </main>
    </div>
  )
}
