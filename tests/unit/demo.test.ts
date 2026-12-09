import { describe, expect, it } from "vitest"
import { gerarDemo } from "../../packages/shared/src/demo"

describe("dados fictícios", () => {
  const demo = gerarDemo()
  it("são determinísticos", () => {
    expect(gerarDemo().candidatos.slice(0, 20)).toEqual(demo.candidatos.slice(0, 20))
  })
  it("geram ~1.500 candidatos por cargo com inscrições únicas", () => {
    expect(demo.candidatos.filter((c) => c.cargo === "agente")).toHaveLength(1500)
    expect(demo.candidatos.filter((c) => c.cargo === "escrivao")).toHaveLength(1500)
    expect(new Set(demo.candidatos.map((c) => c.inscricao)).size).toBe(3000)
  })
  it("são identificados como demonstração e não apontam para domínios oficiais", () => {
    expect(demo.ambiente).toBe("demonstracao")
    for (const p of demo.publicacoes) expect(new URL(p.url).hostname).toBe("example.org")
  })
})
