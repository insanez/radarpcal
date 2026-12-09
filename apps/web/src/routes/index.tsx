import { useState } from "react"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { ArrowRightIcon, BadgeCheckIcon, FileCheck2Icon, FlaskConicalIcon, HashIcon, Loader2Icon, ShieldCheckIcon } from "lucide-react"
import { z } from "zod"
import { CARGOS, CARGO_LABEL, type CargoSlug } from "@radar/shared"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { LogoMark } from "@/components/logo"
import { ThemeToggle } from "@/components/theme-toggle"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import { configPublicaQuery, sessaoQuery, type Sessao } from "@/features/sessao/queries"
import { Turnstile } from "@/features/sessao/turnstile"
import { errorMessage } from "@/components/error-state"

export const Route = createFileRoute("/")({
  beforeLoad: async ({ context }) => {
    // Com sessão válida, a tela de acesso leva direto ao painel.
    const sessao = await context.queryClient.ensureQueryData(sessaoQuery).catch(() => null)
    if (sessao) throw redirect({ to: "/painel", replace: true })
  },
  component: AccessPage,
})

const formSchema = z.object({
  cargo: z.enum(CARGOS, { error: "Selecione o cargo." }),
  inscricao: z
    .string()
    .trim()
    .min(1, "Informe o número de inscrição.")
    .refine((v) => /^[\d.\-\s]+$/.test(v), "Use apenas números.")
    .refine((v) => v.replace(/\D/g, "").length >= 5 && v.replace(/\D/g, "").length <= 12, "Número de inscrição inválido."),
})
type FormValues = z.infer<typeof formSchema>

function AccessPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { data: config } = useQuery(configPublicaQuery)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const [erro, setErro] = useState<string | null>(null)

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { cargo: undefined as unknown as CargoSlug, inscricao: "" },
  })

  const acesso = useMutation({
    mutationFn: (v: FormValues) =>
      api<Sessao>("/sessao", { method: "POST", body: { cargo: v.cargo, inscricao: v.inscricao, turnstileToken: token ?? undefined } }),
    onSuccess: async (sessao) => {
      qc.clear()
      qc.setQueryData(sessaoQuery.queryKey, sessao)
      await navigate({ to: "/painel", replace: true })
    },
    onError: (e) => {
      setErro(errorMessage(e))
      setToken(null)
      setResetKey((k) => k + 1)
    },
  })

  const exigeTurnstile = Boolean(config?.turnstileSiteKey)
  const onSubmit = form.handleSubmit((v) => {
    setErro(null)
    acesso.mutate(v)
  })

  return (
    <div className="relative flex min-h-dvh flex-col">
      <div className="absolute top-3 right-3">
        <ThemeToggle />
      </div>
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px] animate-fade-in space-y-6">
          <header className="flex flex-col items-center text-center">
            <LogoMark className="mb-3 size-12" />
            <h1 className="text-2xl font-semibold tracking-tight">Radar Policial</h1>
            <p className="text-muted-foreground mt-1.5 max-w-sm text-sm text-balance">
              Acompanhe sua classificação, evolução e estatísticas em concursos policiais. Concurso atual: PCAL 2026 (Polícia Civil de Alagoas).
            </p>
          </header>

          <Card className="gap-4 shadow-lg shadow-black/10">
            <CardHeader className="text-center">
              <CardTitle className="text-base">Acesse seu ranking</CardTitle>
              <CardDescription>Informe o cargo e o número de inscrição para ver sua classificação.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmit} noValidate className="space-y-4">
                <fieldset className="space-y-2">
                  <legend className="mb-2 text-sm font-medium">Cargo</legend>
                  <Controller
                    control={form.control}
                    name="cargo"
                    render={({ field, fieldState }) => (
                      <>
                        <RadioGroup
                          value={field.value ?? ""}
                          onValueChange={field.onChange}
                          className="grid grid-cols-2 gap-2"
                          aria-invalid={Boolean(fieldState.error)}
                          aria-describedby={fieldState.error ? "cargo-erro" : undefined}
                        >
                          {CARGOS.map((c) => (
                            <Label
                              key={c}
                              htmlFor={`cargo-${c}`}
                              className={cn(
                                "bg-background/40 hover:bg-accent/50 flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2.5 text-sm font-medium transition-colors",
                                field.value === c && "border-primary bg-primary/10 ring-primary/30 ring-1",
                              )}
                            >
                              <RadioGroupItem id={`cargo-${c}`} value={c} />
                              {CARGO_LABEL[c]}
                            </Label>
                          ))}
                        </RadioGroup>
                        {fieldState.error && (
                          <p id="cargo-erro" className="text-destructive text-xs">
                            {fieldState.error.message}
                          </p>
                        )}
                      </>
                    )}
                  />
                </fieldset>

                <div className="space-y-2">
                  <Label htmlFor="inscricao">Número de inscrição</Label>
                  <div className="relative">
                    <HashIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden="true" />
                    <Input
                      id="inscricao"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="Digite seu número de inscrição"
                      className="h-10 pl-9 font-mono tabular"
                      aria-invalid={Boolean(form.formState.errors.inscricao)}
                      aria-describedby={form.formState.errors.inscricao ? "inscricao-erro" : undefined}
                      {...form.register("inscricao")}
                    />
                  </div>
                  {form.formState.errors.inscricao && (
                    <p id="inscricao-erro" className="text-destructive text-xs">
                      {form.formState.errors.inscricao.message}
                    </p>
                  )}
                </div>

                {exigeTurnstile && config?.turnstileSiteKey && <Turnstile siteKey={config.turnstileSiteKey} onToken={setToken} resetKey={resetKey} />}

                {erro && (
                  <p role="alert" className="border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
                    {erro}
                  </p>
                )}

                <Button type="submit" className="h-10 w-full" disabled={acesso.isPending || (exigeTurnstile && !token)}>
                  {acesso.isPending ? <Loader2Icon className="animate-spin" /> : <ArrowRightIcon />}
                  Acessar meu ranking
                </Button>
              </form>
            </CardContent>
          </Card>

          {config?.ambiente === "referencia" && (
            <p role="note" className="border-warning/30 bg-warning/10 text-warning rounded-lg border px-3 py-2 text-xs">
              Ambiente de referência: enquanto a PCAL não publica resultados, a plataforma funciona com os dados reais do concurso{" "}
              <strong>PCPE 2023</strong> (Cebraspe). Use uma inscrição que conste nos editais desse concurso.
            </p>
          )}

          {config?.ambiente === "demonstracao" && config.inscricoesDemo.length > 0 && (
            <DemoHints
              itens={config.inscricoesDemo}
              onPick={(cargo, inscricao) => {
                form.setValue("cargo", cargo, { shouldValidate: true })
                form.setValue("inscricao", inscricao, { shouldValidate: true })
              }}
            />
          )}

          <ul className="text-muted-foreground space-y-2 text-xs">
            <li className="flex gap-2">
              <BadgeCheckIcon className="text-success mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>Gratuito. Não pedimos senha, CPF, telefone ou e-mail.</span>
            </li>
            <li className="flex gap-2">
              <FileCheck2Icon className="text-primary mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>Dados extraídos exclusivamente de publicações oficiais (banca e Diário Oficial). Em caso de divergência, prevalecem os documentos oficiais.</span>
            </li>
            <li className="flex gap-2">
              <ShieldCheckIcon className="text-warning mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>Plataforma independente, sem vínculo com as polícias, os governos estaduais ou as bancas organizadoras.</span>
            </li>
          </ul>
          <p className="text-center text-xs">
            <Link to="/privacidade" className="text-muted-foreground hover:text-foreground underline underline-offset-4">
              Política de privacidade e correção de dados
            </Link>
          </p>
        </div>
      </main>
    </div>
  )
}

function DemoHints({ itens, onPick }: { itens: { cargo: CargoSlug; inscricao: string; perfil: string }[]; onPick: (c: CargoSlug, i: string) => void }) {
  return (
    <div className="border-warning/30 bg-warning/5 rounded-lg border p-3">
      <p className="text-warning mb-2 flex items-center gap-1.5 text-xs font-semibold">
        <FlaskConicalIcon className="size-3.5" aria-hidden="true" /> Ambiente de demonstração com dados fictícios
      </p>
      <div className="flex flex-wrap gap-1.5">
        {itens.slice(0, 6).map((i) => (
          <button
            key={i.inscricao}
            type="button"
            title={i.perfil}
            onClick={() => onPick(i.cargo, i.inscricao)}
            className="bg-background hover:border-primary rounded border px-2 py-1 text-left text-[11px] transition-colors"
          >
            <span className="text-muted-foreground">{CARGO_LABEL[i.cargo]}</span> <span className="font-mono tabular">{i.inscricao}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
