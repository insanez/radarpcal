import { test as setup } from "@playwright/test"
import { entrar, inscricao } from "./dados"

// Entra uma vez por cargo e reaproveita o cookie: o acesso tem limite de tentativas por minuto.
for (const [cargo, slug] of [
  ["Agente", "agente"],
  ["Escrivão", "escrivao"],
] as const) {
  setup(`sessão ${slug}`, async ({ page }) => {
    await entrar(page, cargo, inscricao(slug, /Bem classificado/))
    await page.context().storageState({ path: `test-results/.sessao-${slug}.json` })
  })
}
