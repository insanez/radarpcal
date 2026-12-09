import { describe, expect, it } from "vitest"
import { calcularClassificacao, type CandidatoRanking, type RegrasClassificacao } from "../../packages/shared/src/ranking"

const regras = (over: Partial<RegrasClassificacao> = {}): RegrasClassificacao => ({
  pesos: { objetiva: 1, discursiva: 1 },
  criteriosDesempate: ["maior_discursiva", "maior_objetiva"],
  vagas: { ampla: 2, negros: 1, pcd: 0 },
  cadastroReserva: { ampla: 2, negros: 0, pcd: 0 },
  reverterVagasNaoPreenchidas: false,
  ...over,
})
const c = (id: string, obj: number, disc: number | null, extra: Partial<CandidatoRanking> = {}): CandidatoRanking => ({
  id,
  modalidades: ["ampla"],
  situacao: "ativo",
  notaObjetiva: obj,
  notaDiscursiva: disc,
  ...extra,
})

describe("cálculo da classificação", () => {
  it("ordena por nota total", () => {
    const r = calcularClassificacao([c("a", 5000, 1000), c("b", 7000, 1000), c("c", 6000, 1000)], regras())
    expect(r.map((x) => [x.id, x.posicao])).toEqual([["a", 3], ["b", 1], ["c", 2]])
  })
  it("aplica pesos configurados", () => {
    const r = calcularClassificacao([c("a", 5000, 2000), c("b", 6000, 1000)], regras({ pesos: { objetiva: 1, discursiva: 2 } }))
    expect(r.find((x) => x.id === "a")!.notaTotal).toBe(9000)
    expect(r.find((x) => x.id === "a")!.posicao).toBe(1)
  })
  it("aplica critérios de desempate na ordem configurada", () => {
    const r = calcularClassificacao([c("a", 6000, 1000), c("b", 5000, 2000)], regras())
    expect(r.find((x) => x.id === "b")!.posicao).toBe(1)
    const r2 = calcularClassificacao([c("a", 6000, 1000), c("b", 5000, 2000)], regras({ criteriosDesempate: ["maior_objetiva"] }))
    expect(r2.find((x) => x.id === "a")!.posicao).toBe(1)
  })
  it("marca empate pendente quando os dados não permitem desempatar", () => {
    const r = calcularClassificacao([c("a", 6000, 1000), c("b", 6000, 1000), c("c", 1000, 1000)], regras({ criteriosDesempate: ["maior_discursiva", "maior_idade"] }))
    expect(r[0]!.posicao).toBe(1)
    expect(r[1]!.posicao).toBe(1)
    expect(r[0]!.empatePendente).toBe(true)
    expect(r[2]!.posicao).toBe(3)
    expect(r[2]!.empatePendente).toBe(false)
  })
  it("não classifica eliminados, desistentes e ausentes", () => {
    const r = calcularClassificacao(
      [c("a", 9000, 2000, { situacao: "eliminado" }), c("b", 5000, 1000), c("c", 8000, 1000, { situacao: "reintegrado" })],
      regras(),
    )
    expect(r.find((x) => x.id === "a")!.posicao).toBeNull()
    expect(r.find((x) => x.id === "a")!.zona).toBe("fora")
    expect(r.find((x) => x.id === "c")!.posicao).toBe(1)
  })
  it("respeita vagas por modalidade nas zonas estimadas", () => {
    const cands = [
      c("a1", 9000, 1000),
      c("n1", 8900, 1000, { modalidades: ["ampla", "negros"] }), // entra pela ampla
      c("a2", 8800, 1000),
      c("a3", 8700, 1000),
      c("n2", 5000, 1000, { modalidades: ["ampla", "negros"] }), // entra pela reserva de vagas para negros
      c("a4", 8600, 1000),
      c("a5", 4000, 1000),
    ]
    const r = Object.fromEntries(calcularClassificacao(cands, regras({ vagas: { ampla: 2, negros: 1, pcd: 0 } })).map((x) => [x.id, x]))
    expect(r.a1!.zona).toBe("imediatas")
    expect(r.n1!.zona).toBe("imediatas")
    expect(r.n1!.zonaModalidade).toBe("ampla")
    expect(r.n2!.zona).toBe("imediatas")
    expect(r.n2!.zonaModalidade).toBe("negros")
    expect(r.a2!.zona).toBe("reserva")
    expect(r.a3!.zona).toBe("reserva")
    expect(r.a4!.zona).toBe("demais")
    expect(r.a4!.distanciaImediatas).toBe(3) // posição 5 - corte 2
    expect(r.a2!.distanciaImediatas).toBe(1)
  })
  it("reverte vagas reservadas não preenchidas quando configurado", () => {
    const cands = [c("a", 9000, 0), c("b", 8000, 0), c("d", 7000, 0)]
    const sem = calcularClassificacao(cands, regras({ vagas: { ampla: 1, negros: 1, pcd: 0 }, cadastroReserva: { ampla: 0, negros: 0, pcd: 0 } }))
    expect(sem.filter((x) => x.zona === "imediatas")).toHaveLength(1)
    const com = calcularClassificacao(cands, regras({ vagas: { ampla: 1, negros: 1, pcd: 0 }, cadastroReserva: { ampla: 0, negros: 0, pcd: 0 }, reverterVagasNaoPreenchidas: true }))
    expect(com.filter((x) => x.zona === "imediatas")).toHaveLength(2)
  })
})
