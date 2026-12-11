import { describe, expect, it } from "vitest"
import { versoesDeReferencia } from "../../packages/shared/src/pipeline"

// Objetiva (provisório, definitivo) → Discursiva (prov., def.) → TAF (prov.)
const v = [
  { id: "v1", numero: 1, etapaId: "obj" },
  { id: "v2", numero: 2, etapaId: "obj" },
  { id: "v3", numero: 3, etapaId: "disc" },
  { id: "v4", numero: 4, etapaId: "disc" },
  { id: "v5", numero: 5, etapaId: "taf" },
]
const ate = (n: number) => v.filter((x) => x.numero < n)

describe("variação de posições por etapa", () => {
  it("na primeira etapa não há referência", () => {
    expect(versoesDeReferencia([], "obj")).toEqual({ etapaAnterior: null, primeiraEtapa: null })
    expect(versoesDeReferencia(ate(2), "obj")).toEqual({ etapaAnterior: null, primeiraEtapa: null })
  })
  it("compara com a última lista da etapa anterior e da primeira etapa", () => {
    expect(versoesDeReferencia(ate(3), "disc")).toEqual({ etapaAnterior: "v2", primeiraEtapa: "v2" })
    // Definitivo da discursiva continua comparando com a objetiva, não com o provisório.
    expect(versoesDeReferencia(ate(4), "disc")).toEqual({ etapaAnterior: "v2", primeiraEtapa: "v2" })
    expect(versoesDeReferencia(ate(5), "taf")).toEqual({ etapaAnterior: "v4", primeiraEtapa: "v2" })
    expect(versoesDeReferencia(ate(6), "taf")).toEqual({ etapaAnterior: "v4", primeiraEtapa: "v2" })
  })
  it("não depende da ordem recebida e ignora versões sem etapa", () => {
    const embaralhadas = [...ate(6), { id: "v0", numero: 0, etapaId: null }].reverse()
    expect(versoesDeReferencia(embaralhadas, "taf")).toEqual({ etapaAnterior: "v4", primeiraEtapa: "v2" })
    expect(versoesDeReferencia(ate(6), null)).toEqual({ etapaAnterior: null, primeiraEtapa: null })
  })
})

describe("variação por etapa com restaurações", () => {
  it("ignora versões desfeitas por uma restauração", () => {
    // v6 (objetiva, publicada por engano) foi desfeita por v7 (restauração de v5).
    const hist = [...v, { id: "v6", numero: 6, etapaId: "obj" }, { id: "v7", numero: 7, etapaId: "taf", restauradaDe: "v5" }]
    expect(versoesDeReferencia(hist, "taf")).toEqual({ etapaAnterior: "v4", primeiraEtapa: "v2" })
    expect(versoesDeReferencia(hist, "inv")).toEqual({ etapaAnterior: "v7", primeiraEtapa: "v2" })
  })
})
