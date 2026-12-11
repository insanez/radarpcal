import { readFileSync } from "node:fs"
import { expect, type Page } from "@playwright/test"

type Teste = {
  cargo: "agente" | "escrivao"
  inscricao: string
  perfil: string
}
const demo = JSON.parse(readFileSync(new URL("../../scripts/demo/out/demo.json", import.meta.url), "utf8")) as { inscricoesTeste: Teste[] }

export const inscricao = (cargo: Teste["cargo"], perfil: RegExp) => {
  const t = demo.inscricoesTeste.find((x) => x.cargo === cargo && perfil.test(x.perfil))
  if (!t) throw new Error(`Inscrição de teste não encontrada: ${cargo} ${perfil}`)
  return t.inscricao
}

export async function entrar(page: Page, cargo: "Agente" | "Escrivão", numero: string) {
  await page.goto("/")
  await page.getByRole("radio", { name: cargo }).click()
  await page.getByLabel("Número de inscrição").fill(numero)
  await page.getByRole("button", { name: "Acessar meu ranking" }).click()
  await expect(page).toHaveURL(/\/ranking$/)
}

/** Coleta erros de JavaScript e de console da página. */
export function vigiarErros(page: Page) {
  const erros: string[] = []
  page.on("pageerror", (e) => erros.push(e.message))
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource: the server responded with a status of 401/.test(m.text())) erros.push(m.text())
  })
  return erros
}
