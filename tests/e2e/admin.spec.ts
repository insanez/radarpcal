import { expect, test } from "@playwright/test"
import { inscricao, vigiarErros } from "./dados"

// Em desenvolvimento, ADMIN_DEV_EMAIL substitui o Cloudflare Access (somente ENVIRONMENT=development).

test("telas administrativas carregam sem erros", async ({ page }) => {
  const erros = vigiarErros(page)
  for (const [rota, titulo] of [
    ["/admin", "Dashboard"],
    ["/admin/importacao", "Importação de resultados"],
    ["/admin/candidatos", "Candidatos"],
    ["/admin/etapas", "Etapas"],
    ["/admin/publicacoes", "Publicações"],
    ["/admin/historico", "Histórico de alterações"],
    ["/admin/metricas", "Métricas de acesso"],
    ["/admin/configuracoes", "Configurações"],
  ] as const) {
    await page.goto(rota)
    await expect(page.getByRole("heading", { name: titulo, level: 1 })).toBeVisible()
  }
  expect(erros).toEqual([])
})

test("métricas mostram o candidato online, sem identificá-lo", async ({ browser, page }) => {
  const ctx = await browser.newContext({
    storageState: "test-results/.sessao-escrivao.json",
  })
  const cand = await ctx.newPage()
  const numero = inscricao("escrivao", /Bem/)
  await cand.goto("/ranking")
  await expect(cand.getByRole("heading", { name: /Ranking/, level: 1 })).toBeVisible()

  await page.goto("/admin/metricas")
  await expect(page.getByText("Online agora")).toBeVisible()
  await expect(page.getByText(/Escrivão: [1-9]/)).toBeVisible()
  await expect(page.locator("body")).not.toContainText(numero)
  await ctx.close()
})

test("importação: prévia não altera dados públicos; publicação cria versão; restauração volta", async ({ request }) => {
  const H = { "X-Radar-Request": "1" }
  const ref = await (await request.get("/api/admin/referencias")).json()
  const agente = ref.cargos.find((c: { slug: string }) => c.slug === "agente")
  const versaoAntes: number = agente.versaoAtiva.numero
  const rankingAntes = await (await request.get("/api/admin/candidatos?cargo=agente")).json()
  const primeiro = rankingAntes.itens?.[0] ?? rankingAntes.linhas?.[0]
  expect(primeiro).toBeTruthy()

  const etapa = ref.etapas.find((e: { cargos: string }) => String(e.cargos).includes("agente")) ?? ref.etapas[0]
  const prev = await request.post("/api/admin/importacoes/previa", {
    headers: H,
    data: {
      cargo: "agente",
      etapaId: etapa.id,
      publicacaoId: ref.publicacoes[0].id,
      tipoResultado: "provisorio",
      acaoNaoLocalizados: "manter",
      formato: "csv",
      arquivoNome: "e2e.csv",
      registros: [{ inscricao: primeiro.inscricao, notaObjetiva: "1,00" }],
    },
  })
  expect(prev.status(), await prev.text()).toBe(200)
  const { id } = await prev.json()

  // Rascunho: versão ativa inalterada.
  const ref2 = await (await request.get("/api/admin/referencias")).json()
  expect(ref2.cargos.find((c: { slug: string }) => c.slug === "agente").versaoAtiva.numero).toBe(versaoAntes)

  const pub = await request.post(`/api/admin/importacoes/${id}/publicar`, {
    headers: H,
    data: { descricao: "Teste E2E", justificativa: "Teste automatizado" },
  })
  expect(pub.status(), await pub.text()).toBe(200)
  const versoes = await (await request.get("/api/admin/versoes?cargo=agente")).json()
  const lista = versoes.versoes ?? versoes
  expect(lista[0].numero).toBe(versaoAntes + 1)

  const anterior = lista.find((v: { numero: number }) => v.numero === versaoAntes)
  const rest = await request.post(`/api/admin/versoes/${anterior.id}/restaurar`, { headers: H, data: { justificativa: "Desfazer teste E2E" } })
  expect(rest.status(), await rest.text()).toBe(200)
  const ref3 = await (await request.get("/api/admin/referencias")).json()
  expect(ref3.cargos.find((c: { slug: string }) => c.slug === "agente").versaoAtiva.numero).toBe(versaoAntes + 2)
})
