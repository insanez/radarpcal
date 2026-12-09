import { describe, expect, it } from "vitest"
import { aplicarImportacao, validarRegistros, type EstadoCandidato } from "../../packages/shared/src/pipeline"

const limites = { objetivaMax: 12000, discursivaMax: 3000 }
const opcoes = { exigirNomeParaNovos: true, gerarId: (i: string) => `id-${i}` }
const base = (): EstadoCandidato[] => [
  { id: "1", inscricao: "10000001", nome: "A", modalidades: ["ampla"], situacao: "ativo", notaObjetiva: 8000, notaDiscursiva: 2000, classificacaoOficial: null, classificacaoOficialPcd: null, subJudice: false },
  { id: "2", inscricao: "10000002", nome: "B", modalidades: ["ampla"], situacao: "eliminado", notaObjetiva: 7000, notaDiscursiva: 500, classificacaoOficial: null, classificacaoOficialPcd: null, subJudice: false },
  { id: "3", inscricao: "10000003", nome: "C", modalidades: ["ampla"], situacao: "ativo", notaObjetiva: 6000, notaDiscursiva: 1500, classificacaoOficial: null, classificacaoOficialPcd: null, subJudice: false },
]

describe("validação de importação", () => {
  it("identifica registros inválidos", () => {
    const v = validarRegistros(
      [
        { inscricao: "12" },
        { inscricao: "10000001", notaObjetiva: "abc" },
        { inscricao: "10000002", notaObjetiva: "130,00" },
        { inscricao: "10000003", situacao: "voando" },
        { inscricao: "10000004", notaObjetiva: "80,00" },
      ],
      limites,
    )
    expect(v.inconsistentes).toHaveLength(4)
    expect(v.validos).toHaveLength(1)
  })
  it("detecta duplicados e divergências", () => {
    const v = validarRegistros(
      [
        { inscricao: "10000001", notaObjetiva: "80,00" },
        { inscricao: "10000001", notaObjetiva: "80,00" },
        { inscricao: "10000002", notaObjetiva: "70,00" },
        { inscricao: "10000002", notaObjetiva: "71,00" },
      ],
      limites,
    )
    expect(v.duplicados).toHaveLength(2)
    expect(v.validos.map((x) => x.inscricao)).toEqual(["10000001"])
    expect(v.inconsistentes).toHaveLength(1)
  })
})

describe("aplicação de importação", () => {
  it("é idempotente: reimportar o mesmo documento não gera alterações", () => {
    const regs = [{ inscricao: "10000001", notaObjetiva: "85,00" }]
    const primeira = aplicarImportacao(base(), validarRegistros(regs, limites), opcoes)
    const segunda = aplicarImportacao(primeira.novoEstado, validarRegistros(regs, limites), opcoes)
    expect(primeira.previa.notasAlteradas).toHaveLength(1)
    expect(segunda.previa.notasAlteradas).toHaveLength(0)
    expect(segunda.novoEstado).toEqual(primeira.novoEstado)
  })
  it("não elimina candidatos ausentes de uma publicação", () => {
    const r = aplicarImportacao(base(), validarRegistros([{ inscricao: "10000001", situacao: "ativo" }], limites), opcoes)
    expect(r.previa.naoLocalizados.map((x) => x.inscricao)).toEqual(["10000003"])
    expect(r.novoEstado.find((c) => c.id === "3")!.situacao).toBe("ativo")
  })
  it("registra reintegrações e eliminações expressas", () => {
    const r = aplicarImportacao(
      base(),
      validarRegistros([{ inscricao: "10000002", situacao: "ativo" }, { inscricao: "10000003", situacao: "eliminado" }], limites),
      opcoes,
    )
    expect(r.previa.reintegracoes.map((x) => x.inscricao)).toEqual(["10000002"])
    expect(r.previa.eliminacoes.map((x) => x.inscricao)).toEqual(["10000003"])
    expect(r.novoEstado.find((c) => c.id === "2")!.situacao).toBe("reintegrado")
  })
  it("não altera o estado original antes da confirmação", () => {
    const estado = base()
    const copia = structuredClone(estado)
    aplicarImportacao(estado, validarRegistros([{ inscricao: "10000001", notaObjetiva: "10,00", situacao: "eliminado" }], limites), opcoes)
    expect(estado).toEqual(copia)
  })
  it("novos candidatos sem nome ficam pendentes de revisão", () => {
    const r = aplicarImportacao(base(), validarRegistros([{ inscricao: "10000009", notaObjetiva: "50,00" }], limites), opcoes)
    expect(r.previa.pendentesRevisao).toHaveLength(1)
    expect(r.novoEstado).toHaveLength(3)
  })
})

describe("modo real do Cebraspe", () => {
  it("relação final de aptos: elimina não listados só quando o administrador escolhe", () => {
    const regs = [{ inscricao: "10000001", situacao: "ativo" }]
    const manter = aplicarImportacao(base(), validarRegistros(regs, limites), opcoes)
    expect(manter.novoEstado.find((c) => c.id === "3")!.situacao).toBe("ativo")
    const elim = aplicarImportacao(base(), validarRegistros(regs, limites), { ...opcoes, acaoNaoLocalizados: "eliminado" })
    expect(elim.novoEstado.find((c) => c.id === "3")!.situacao).toBe("eliminado")
    expect(elim.previa.eliminacoes.map((x) => x.inscricao)).toEqual(["10000003"])
    // Candidato já eliminado antes não é contado de novo.
    expect(elim.previa.naoLocalizados.map((x) => x.inscricao)).toEqual(["10000003"])
  })
  it("resultado provisório: não listados podem ficar pendentes, e voltam a ativo se listados no final", () => {
    const prov = aplicarImportacao(base(), validarRegistros([{ inscricao: "10000001", situacao: "ativo" }], limites), { ...opcoes, acaoNaoLocalizados: "pendente" })
    expect(prov.novoEstado.find((c) => c.id === "3")!.situacao).toBe("pendente")
    const fin = aplicarImportacao(prov.novoEstado, validarRegistros([{ inscricao: "10000003", situacao: "ativo" }], limites), opcoes)
    expect(fin.novoEstado.find((c) => c.id === "3")!.situacao).toBe("ativo")
  })
  it("aplica nota mínima do edital na discursiva", () => {
    const r = aplicarImportacao(base(), validarRegistros([{ inscricao: "10000001", notaDiscursiva: "11,99" }, { inscricao: "10000003", notaDiscursiva: "12,00" }], limites), {
      ...opcoes,
      notasMinimas: { discursiva: 1200 },
    })
    expect(r.novoEstado.find((c) => c.id === "1")!.situacao).toBe("eliminado")
    expect(r.novoEstado.find((c) => c.id === "3")!.situacao).toBe("ativo")
    expect(r.previa.eliminacoesPorNotaMinima).toBe(1)
  })
  it("acumula modalidades e marca sub judice", () => {
    const r = aplicarImportacao(base(), validarRegistros([{ inscricao: "10000001", modalidades: "pcd", subJudice: true }], limites), opcoes)
    const c = r.novoEstado.find((x) => x.id === "1")!
    expect(c.modalidades).toEqual(["ampla", "pcd"])
    expect(c.subJudice).toBe(true)
  })
})
