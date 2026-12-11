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
})

test("sair encerra a sessão", async ({ page }) => {
  await entrar(page, "Agente", AGENTE)
  await page.getByRole("button", { name: /Sair/ }).first().click()
  await expect(page).toHaveURL(/\/$/)
  await page.goto("/painel")
  await expect(page).toHaveURL(/\/$/)
})
