import { describe, expect, it } from "vitest"
import { simular, simularMultiplasEtapas } from "../../packages/shared/src/simulator"

describe("simulador de classificação", () => {
  it("aplica as fórmulas da especificação", () => {
    const r = simular({ posicaoAtual: 501, limiteReferencia: 400, taxaEliminacao: 15 })
    expect(r.candidatosAFrente).toBe(500)
    expect(r.posicoesConquistadas).toBe(75) // round(500 * 0.15)
    expect(r.posicaoProjetada).toBe(426)
    expect(r.eliminacaoNecessaria).toBe(101)
    expect(r.percentualNecessario).toBeCloseTo(20.2)
    expect(r.distanciaLimite).toBe(26)
    expect(r.dentroDoLimite).toBe(false)
  })
  it("trata posição 1 sem divisão por zero", () => {
    const r = simular({ posicaoAtual: 1, limiteReferencia: 10, taxaEliminacao: 50 })
    expect(r.candidatosAFrente).toBe(0)
    expect(r.percentualNecessario).toBeNull()
    expect(r.posicaoProjetada).toBe(1)
    expect(r.dentroDoLimite).toBe(true)
  })
  it("quando já está dentro do limite, eliminação necessária é zero", () => {
    const r = simular({ posicaoAtual: 50, limiteReferencia: 100, taxaEliminacao: 0 })
    expect(r.eliminacaoNecessaria).toBe(0)
    expect(r.percentualNecessario).toBe(0)
  })
  it("limita a taxa entre 0 e 100", () => {
    expect(simular({ posicaoAtual: 11, limiteReferencia: 1, taxaEliminacao: 250 }).posicaoProjetada).toBe(1)
    expect(simular({ posicaoAtual: 11, limiteReferencia: 1, taxaEliminacao: -5 }).posicaoProjetada).toBe(11)
  })
  it("aplica múltiplas etapas sucessivamente, sem somar percentuais", () => {
    const r = simularMultiplasEtapas(1001, [
      { nome: "A", taxaEliminacao: 10 },
      { nome: "B", taxaEliminacao: 10 },
    ])
    expect(r.passos[0]!.eliminados).toBe(100)
    expect(r.passos[1]!.eliminados).toBe(90)
    expect(r.posicaoFinal).toBe(811)
    expect(r.taxaAcumulada).toBeCloseTo(19)
  })
})
