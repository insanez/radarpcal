import { useEffect, useState } from "react"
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
import { concursosQuery, configPublicaQuery, sessaoQuery, type ConcursoDisponivel, type Sessao } from "@/features/sessao/queries"
import { Turnstile } from "@/features/sessao/turnstile"
import { errorMessage } from "@/components/error-state"

export const Route = createFileRoute("/")({
  beforeLoad: async ({ context }) => {
    // Com sessão válida, a tela de acesso leva direto ao ranking.
    const sessao = await context.queryClient.ensureQueryData(sessaoQuery).catch(() => null)
    if (sessao) throw redirect({ to: sessao.visitante ? "/concurso" : "/ranking", replace: true })
  },
  component: AccessPage,
})

const formSchema = z.object({
  concurso: z.string({ error: "Selecione o concurso." }).min(1, "Selecione o concurso."),
  cargo: z.enum(CARGOS, { error: "Selecione o cargo." }),
  /** Vazio = entrar como visitante, quando o concurso permite. */
  inscricao: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[\d.\-\s]+$/.test(v), "Use apenas números.")
    .refine((v) => v === "" || (v.replace(/\D/g, "").length >= 5 && v.replace(/\D/g, "").length <= 12), "Número de inscrição inválido."),
})
type FormValues = z.infer<typeof formSchema>

function AccessPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { data: config } = useQuery(configPublicaQuery)
  const { data: concursos } = useQuery(concursosQuery)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const [erro, setErro] = useState<string | null>(null)

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { concurso: "", cargo: undefined as unknown as CargoSlug, inscricao: "" },
  })
  // Pré-seleciona o concurso padrão (Admin → Configurações → Concurso exibido no site).
  const concursoSlug = form.watch("concurso")
  useEffect(() => {
    const padrao = concursos?.find((c) => c.ativo) ?? concursos?.[0]
    if (!form.getValues("concurso") && padrao) form.setValue("concurso", padrao.slug)
  }, [concursos, form])
  const escolhido = concursos?.find((c) => c.slug === concursoSlug) ?? null
  const inscricaoDigitada = form.watch("inscricao").trim() !== ""

  const acesso = useMutation({
    mutationFn: (v: FormValues) =>
      api<Sessao>("/sessao", {
        method: "POST",
        body: { concurso: v.concurso, cargo: v.cargo, inscricao: v.inscricao || undefined, turnstileToken: token ?? undefined },
      }),
    onSuccess: async (sessao) => {
      qc.clear()
      qc.setQueryData(sessaoQuery.queryKey, sessao)
      await navigate({ to: sessao.visitante ? "/concurso" : "/ranking", replace: true })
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
    if (escolhido?.acesso === "inscricao" && !v.inscricao) {
      form.setError("inscricao", { message: "Informe o número de inscrição." })
      return
    }
    // Sem resultado publicado, não há inscrição a validar: entra como visitante.
    acesso.mutate(escolhido?.acesso === "aguardando_resultados" ? { ...v, inscricao: "" } : v)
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
              <CardTitle className="text-base">Acesse o concurso</CardTitle>
              <CardDescription>Escolha o concurso e o cargo. O acesso fica restrito ao concurso escolhido.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmit} noValidate className="space-y-4">
                <fieldset className="space-y-2">
                  <legend className="mb-2 text-sm font-medium">Concurso</legend>
                  <Controller
                    control={form.control}
                    name="concurso"
                    render={({ field, fieldState }) => (
                      <>
                        <RadioGroup value={field.value} onValueChange={field.onChange} className="grid gap-2" aria-invalid={Boolean(fieldState.error)}>
                          {(concursos ?? []).map((c) => (
                            <Label
                              key={c.slug}
                              htmlFor={`concurso-${c.slug}`}
                              className={cn(
                                "bg-background/40 hover:bg-accent/50 flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm transition-colors",
                                field.value === c.slug && "border-primary bg-primary/10 ring-primary/30 ring-1",
                              )}
                            >
                              <RadioGroupItem id={`concurso-${c.slug}`} value={c.slug} className="mt-0.5" />
                              <span className="grid gap-0.5">
                                <span className="font-medium">
                                  {c.nome} <span className="text-muted-foreground font-normal">· {c.orgao}</span>
                                </span>
                                <span className="text-muted-foreground text-xs font-normal">{ACESSO_DESCRICAO[c.acesso]}</span>
                              </span>
                            </Label>
                          ))}
                        </RadioGroup>
                        {fieldState.error && <p className="text-destructive text-xs">{fieldState.error.message}</p>}
                      </>
                    )}
                  />
                </fieldset>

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

                {escolhido?.acesso !== "aguardando_resultados" && (
                <div className="space-y-2">
                  <Label htmlFor="inscricao">
                    Número de inscrição{escolhido?.acesso === "livre" && <span className="text-muted-foreground font-normal"> (opcional)</span>}
                  </Label>
                  <div className="relative">
                    <HashIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden="true" />
                    <Input
                      id="inscricao"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder={escolhido?.acesso === "livre" ? "Deixe em branco para entrar sem inscrição" : "Digite seu número de inscrição"}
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
                )}

                {exigeTurnstile && config?.turnstileSiteKey && <Turnstile siteKey={config.turnstileSiteKey} onToken={setToken} resetKey={resetKey} />}

                {erro && (
                  <p role="alert" className="border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
                    {erro}
                  </p>
                )}

                <Button type="submit" className="h-10 w-full" disabled={acesso.isPending || (exigeTurnstile && !token)}>
                  {acesso.isPending ? <Loader2Icon className="animate-spin" /> : <ArrowRightIcon />}
                  {escolhido?.acesso === "inscricao" || inscricaoDigitada ? "Acessar meu ranking" : "Entrar sem inscrição"}
                </Button>
              </form>
            </CardContent>
          </Card>

          {escolhido?.ambiente === "referencia" && (
            <p role="note" className="border-warning/30 bg-warning/10 text-warning rounded-lg border px-3 py-2 text-xs">
              Concurso de referência: dados reais do <strong>PCPE 2023</strong> (Cebraspe), já finalizado. Para ver a sua posição, use uma inscrição que
              conste nos editais desse concurso.
            </p>
          )}

          {escolhido?.ambiente === "demonstracao" && config?.ambiente === "demonstracao" && config.inscricoesDemo.length > 0 && (
            <DemoHints
              itens={config.inscricoesDemo}
              onPick={(cargo, inscricao) => {
                form.setValue("cargo", cargo, { shouldValidate: true })
                if (config?.ambiente === "demonstracao") {
                  const demo = concursos?.find((c) => c.ambiente === "demonstracao")
                  if (demo) form.setValue("concurso", demo.slug)
                }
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

const ACESSO_DESCRICAO: Record<ConcursoDisponivel["acesso"], string> = {
  aguardando_resultados: "Resultados ainda não publicados: entre sem inscrição para ver edital, vagas e cronograma.",
  livre: "Acesso livre. Informe a inscrição só se quiser ver a sua posição.",
  inscricao: "Entre com a sua inscrição para ver a sua posição.",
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
