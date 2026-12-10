import { describe, expect, it } from "vitest"
import { montarPublicacao } from "../../apps/api/src/services/publicar"
import type { EstadoCandidato } from "../../packages/shared/src/pipeline"
import { calcularClassificacao, calcularPosicoesSoObjetiva, type CandidatoRanking, type RegrasClassificacao } from "../../packages/shared/src/ranking"

const regras = (over: Partial<RegrasClassificacao> = {}): RegrasClassificacao => ({
  pesos: { objetiva: 1, discursiva: 1 },
  criteriosDesempate: ["maior_discursiva", "maior_objetiva"],
  vagas: { ampla: 2, negros: 0, pcd: 0 },
  cadastroReserva: { ampla: 2, negros: 0, pcd: 0 },
  reverterVagasNaoPreenchidas: false,
  ...over,
})
const c = (id: string, obj: number | null, disc: number | null, extra: Partial<CandidatoRanking> = {}): CandidatoRanking => ({
  id,
  modalidades: ["ampla"],
  situacao: "ativo",
  notaObjetiva: obj,
  notaDiscursiva: disc,
  ...extra,
})
const ganho = (cands: CandidatoRanking[], r = regras()) => {
  const cl = calcularClassificacao(cands, r)
  const po = calcularPosicoesSoObjetiva(cands, cl, r)
  return Object.fromEntries(cl.map((k) => [k.id, po.has(k.id) && k.posicao !== null ? po.get(k.id)! - k.posicao : null]))
}

describe("posições ganhas/perdidas com a redação", () => {
  it("compara a classificação só pela objetiva com objetiva + redação", () => {
    // Só objetiva: a(1º) b(2º) c(3º) d(4º). Com redação: c(1º) a(2º) d(3º) b(4º).
    const cands = [c("a", 8000, 1000), c("b", 7500, 500), c("c", 7000, 2500), c("d", 6500, 2000)]
    expect(ganho(cands)).toEqual({ a: -1, b: -2, c: 2, d: 1 })
  })

  it("só compara entre os classificados (eliminados na redação não contam)", () => {
    const cands = [c("x", 9000, 0, { situacao: "eliminado" }), c("a", 8000, 1000), c("b", 7000, 3000)]
    expect(ganho(cands)).toEqual({ x: null, a: -1, b: 1 })
  })

  it("notas objetivas iguais dividem a mesma posição", () => {
    const cands = [c("a", 8000, 1000), c("b", 8000, 2000), c("c", 7000, 500)]
    const cl = calcularClassificacao(cands, regras())
    const po = calcularPosicoesSoObjetiva(cands, cl, regras())
    expect([po.get("a"), po.get("b"), po.get("c")]).toEqual([1, 1, 3])
    expect(ganho(cands)).toEqual({ b: 0, a: -1, c: 0 })
  })

  it("não calcula nada antes de sair a redação ou se ela não tem peso", () => {
    expect(ganho([c("a", 8000, null), c("b", 7000, null)])).toEqual({ a: null, b: null })
    expect(ganho([c("a", 8000, 1000), c("b", 7000, 3000)], regras({ pesos: { objetiva: 1, discursiva: 0 } }))).toEqual({ a: null, b: null })
  })

  it("grava a posição só pela objetiva no snapshot da importação", () => {
    const e = (id: string, obj: number, disc: number): EstadoCandidato => ({
      id,
      inscricao: id,
      nome: id.toUpperCase(),
      modalidades: ["ampla"],
      situacao: "ativo",
      notaObjetiva: obj,
      notaDiscursiva: disc,
      classificacaoOficial: null,
      classificacaoOficialPcd: null,
      subJudice: false,
    })
    const estado = [e("a", 8000, 1000), e("b", 7000, 3000)]
    const { stmts } = montarPublicacao({
      concursoId: "co",
      cargoId: "ca",
      versaoId: "v2",
      numero: 2,
      descricao: "Resultado final da objetiva e da discursiva",
      publicadaEm: "2026-12-10T00:00:00Z",
      criadoPor: "teste",
      importacaoId: null,
      publicacao: null,
      etapa: null,
      tipoResultado: "definitivo",
      regras: regras(),
      estadoAnterior: estado,
      novoEstado: estado,
      previa: null,
      posicoesAnteriores: new Map(),
      posicoesReferencia: {
        etapaAnterior: new Map([
          ["a", { geral: 1, negros: null, pcd: null }],
          ["b", { geral: 2, negros: null, pcd: null }],
        ]),
        primeiraEtapa: new Map([["a", { geral: 3, negros: null, pcd: null }]]),
      },
      versaoDadosNova: 2,
    })
    const snap = stmts.find((s) => s.sql.includes("INSERT INTO snapshots_classificacao"))!
    expect(snap.sql).toContain("posicao_objetiva")
    const linhas = JSON.parse(snap.params[1] as string) as { c: string; p: number; pobj: number; pea: number | null; ppe: number | null }[]
    expect(linhas.map((l) => [l.c, l.p, l.pobj, l.pea, l.ppe])).toEqual([
      ["a", 2, 1, 1, 3],
      ["b", 1, 2, 2, null],
    ])
  })
  it("grava posição e variações dentro de cada cota", () => {
    const e = (id: string, obj: number, disc: number, modalidades: EstadoCandidato["modalidades"]): EstadoCandidato => ({
      id,
      inscricao: id,
      nome: id.toUpperCase(),
      modalidades,
      situacao: "ativo",
      notaObjetiva: obj,
      notaDiscursiva: disc,
      classificacaoOficial: null,
      classificacaoOficialPcd: null,
      subJudice: false,
    })
    // Geral (objetiva + redação): a 1º (9000), n1 2º (8800), n2 3º (8500), p1 4º (8000).
    // Só objetiva entre os PPP: n1 (7800) 2º e n2 (8000) 1º → n1 ganhou 1 posição com a redação.
    const estado = [
      e("a", 8500, 500, ["ampla"]),
      e("n1", 7800, 1000, ["ampla", "negros"]),
      e("n2", 8000, 500, ["ampla", "negros"]),
      e("p1", 7000, 1000, ["ampla", "pcd"]),
    ]
    const ref = (geral: number, negros: number | null, pcd: number | null) => ({ geral, negros, pcd })
    const { stmts } = montarPublicacao({
      concursoId: "co",
      cargoId: "ca",
      versaoId: "v3",
      numero: 3,
      descricao: "Resultado da discursiva",
      publicadaEm: "2026-12-10T00:00:00Z",
      criadoPor: "teste",
      importacaoId: null,
      publicacao: null,
      etapa: null,
      tipoResultado: "definitivo",
      regras: regras(),
      estadoAnterior: estado,
      novoEstado: estado,
      previa: null,
      posicoesAnteriores: new Map([["n1", ref(3, 2, null)], ["n2", ref(2, 1, null)], ["p1", ref(4, null, 1)], ["a", ref(1, 1, 1)]]),
      posicoesReferencia: { etapaAnterior: new Map([["n1", ref(5, 3, null)]]), primeiraEtapa: new Map([["p1", ref(9, null, 2)]]) },
      versaoDadosNova: 3,
    })
    type L = Record<string, number | null> & { c: string }
    const linhas = stmts
      .filter((s) => s.sql.includes("INSERT INTO snapshots_classificacao"))
      .flatMap((s) => JSON.parse(s.params[1] as string) as L[])
    const por = Object.fromEntries(linhas.map((l) => [l.c, l]))
    // Posição na cota e variações na cota.
    expect([por.n1!.pn, por.n1!.pan, por.n1!.pobjn, por.n1!.pean]).toEqual([1, 2, 2, 3])
    expect([por.n2!.pn, por.n2!.pan, por.n2!.pobjn]).toEqual([2, 1, 1])
    expect([por.p1!.pp, por.p1!.pap, por.p1!.pobjp, por.p1!.ppep]).toEqual([1, 1, 1, 2])
    // Quem não está na cota não recebe variações dela (mesmo que a referência traga valor).
    expect([por.a!.pn, por.a!.pan, por.a!.pap, por.a!.pobjn]).toEqual([null, null, null, null])
  })
})
