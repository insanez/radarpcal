import { expect, test } from "@playwright/test"
import { entrar, inscricao, vigiarErros } from "./dados"

const AGENTE = inscricao("agente", /Bem classificado/)

test("acesso com cargo e inscrição abre o ranking @celular", async ({ page, context }) => {
  const erros = vigiarErros(page)
  await entrar(page, "Agente", AGENTE)
  await expect(page.getByRole("heading", { name: "Ranking geral", level: 1 }).first()).toBeVisible()

  // A inscrição nunca vai para a URL e o cookie de sessão é HttpOnly, por 30 dias.
  expect(page.url()).not.toContain(AGENTE)
  const cookie = (await context.cookies()).find((c) => c.httpOnly)
  expect(cookie, "cookie de sessão HttpOnly").toBeTruthy()
  expect(cookie!.sameSite).toBe("Lax")
  const dias = (cookie!.expires * 1000 - Date.now()) / 86_400_000
  expect(dias).toBeGreaterThan(29)
  expect(dias).toBeLessThanOrEqual(30.01)
  expect(erros).toEqual([])
})

test("inscrição inexistente mostra erro sem revelar dados", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("radio", { name: "Escrivão" }).click()
  await page.getByLabel("Número de inscrição").fill("99999999")
  await page.getByRole("button", { name: "Acessar meu ranking" }).click()
  await expect(page.getByRole("alert")).toBeVisible()
  await expect(page).toHaveURL(/\/$/)
})

test.describe("com sessão de Agente", () => {
  test.use({ storageState: "test-results/.sessao-agente.json" })

  test("todas as páginas do candidato carregam sem erros", async ({ page }) => {
    const erros = vigiarErros(page)
    for (const [rota, titulo] of [
      ["/ranking", /Ranking/],
      ["/estatisticas", /Estatísticas/],
      ["/evolucao", /Evolução/],
      ["/simulador", /Simulador/],
      ["/cronograma", /Cronograma/],
      ["/publicacoes", /Publicações/],
      ["/privacidade", /privacidade/i],
    ] as const) {
      await page.goto(rota)
      await expect(page.getByRole("heading", { name: titulo, level: 1 })).toBeVisible()
    }
    // A linha do próprio candidato aparece destacada no ranking, com inscrição mascarada.
    await page.goto("/ranking")
    await page.getByRole("button", { name: "Minha posição" }).click()
    await expect(page.getByText("Você", { exact: true }).first()).toBeVisible()
    await expect(page.getByText(AGENTE, { exact: true })).toHaveCount(0)
    expect(erros).toEqual([])
  })

  test("ranking só da cota PPP ou PcD, com posição dentro da cota @celular", async ({ page, isMobile }) => {
    const erros = vigiarErros(page)
    await page.goto("/ranking")
    await expect(page.getByRole("heading", { name: "Ranking geral", level: 1 })).toBeVisible()
    for (const [aba, titulo, selo] of [
      ["PPP", "Ranking PPP", "PPP"],
      ["PcD", "Ranking PcD", "PcD"],
    ] as const) {
      await page.getByRole("tab", { name: aba, exact: true }).click()
      await expect(page.getByRole("heading", { name: titulo, level: 1 })).toBeVisible()
      // A lista começa em 1º e todos os candidatos são da cota.
      const linhas = isMobile ? page.locator("main ul[aria-busy] > li") : page.locator("tbody tr")
      await expect(linhas.first()).toContainText("1º")
      const n = await linhas.count()
      expect(n).toBeGreaterThan(5)
      for (let i = 0; i < n; i++) await expect(linhas.nth(i)).toContainText(selo)
      // A posição na classificação geral continua visível.
      if (isMobile) await expect(linhas.first()).toContainText("Geral")
      else await expect(page.getByRole("columnheader", { name: "Geral" })).toBeVisible()
    }
    await page.getByRole("tab", { name: "Todos", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Ranking geral", level: 1 })).toBeVisible()
    expect(erros).toEqual([])
  })
})

test("sair encerra a sessão", async ({ page }) => {
  await entrar(page, "Agente", AGENTE)
  await page.getByRole("button", { name: /Sair/ }).first().click()
  await expect(page).toHaveURL(/\/$/)
  await page.goto("/painel")
  await expect(page).toHaveURL(/\/$/)
})

test("PCAL 2026 sem resultado: entra sem inscrição e vê os dados do edital", async ({ page }) => {
  const erros = vigiarErros(page)
  await page.goto("/")
  await page.getByRole("radio", { name: /PCAL 2026 · Polícia Civil do Estado de Alagoas/ }).click()
  await page.getByRole("radio", { name: "Escrivão" }).click()
  // Sem resultado publicado não há inscrição a validar: o campo some.
  await expect(page.getByLabel("Número de inscrição")).toHaveCount(0)
  await page.getByRole("button", { name: "Entrar sem inscrição" }).click()
  await expect(page).toHaveURL(/\/concurso$/)
  await expect(page.getByText("Resultados: aguardando publicação")).toBeVisible()
  await expect(page.getByText("Aguardando publicação").first()).toBeVisible()
  await expect(page.getByText("3.917", { exact: true })).toBeVisible() // inscritos de Escrivão
  // Sem painel pessoal: /painel leva à visão geral; ranking e documentos ficam restritos à PCAL.
  await page.goto("/painel")
  await expect(page).toHaveURL(/\/concurso$/)
  await page.goto("/publicacoes")
  await expect(page.getByText("Edital nº 1 – Abertura")).toBeVisible()
  expect(erros).toEqual([])
})

test("concurso com resultados exige inscrição e não mistura concursos", async ({ request }) => {
  const headers = { "X-Radar-Request": "1" }
  const lista = (await (await request.get("/api/concursos")).json()) as { slug: string; acesso: string; ambiente: string }[]
  const demo = lista.find((c) => c.ambiente === "demonstracao")!
  expect(demo.acesso).toBe("inscricao")
  expect(lista.find((c) => c.slug === "pcal-2026")?.acesso).toBe("aguardando_resultados")
  // O concurso de referência (PCPE 2023) não aparece no site.
  expect(lista.some((c) => c.ambiente === "referencia")).toBe(false)

  const semInscricao = await request.post("/api/sessao", { headers, data: { concurso: demo.slug, cargo: "agente" } })
  expect(semInscricao.status()).toBe(400)

  // Inscrição válida no concurso de demonstração não serve para a PCAL 2026.
  const outro = await request.post("/api/sessao", { headers, data: { concurso: "pcal-2026", cargo: "agente", inscricao: AGENTE } })
  expect(outro.status()).toBe(401)
})
