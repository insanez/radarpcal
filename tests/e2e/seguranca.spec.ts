import { expect, test } from "@playwright/test"
import { inscricao } from "./dados"

test("API exige cabeçalho anti-CSRF em requisições que alteram estado", async ({ request }) => {
  const r = await request.post("/api/acesso", {
    data: { cargo: "agente", inscricao: inscricao("agente", /Bem/) },
  })
  expect(r.status()).toBe(403)
})

test("API recusa origem de outro site", async ({ request }) => {
  const r = await request.post("/api/acesso", {
    headers: {
      "X-Radar-Request": "1",
      Origin: "https://exemplo-malicioso.test",
    },
    data: { cargo: "agente", inscricao: inscricao("agente", /Bem/) },
  })
  expect(r.status()).toBe(403)
})

test("dados protegidos exigem sessão e nunca são cacheáveis", async ({ request }) => {
  for (const rota of ["/api/painel", "/api/ranking", "/api/estatisticas"]) {
    const r = await request.get(rota)
    expect(r.status(), rota).toBe(401)
    expect(r.headers()["cache-control"]).toBe("private, no-store")
  }
})

test("páginas estáticas têm CSP e cabeçalhos de segurança", async ({ request }) => {
  const r = await request.get("/")
  const h = r.headers()
  expect(h["content-security-policy"]).toContain("default-src 'self'")
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'")
  expect(h["x-content-type-options"]).toBe("nosniff")
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin")
})
