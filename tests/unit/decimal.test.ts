import { describe, expect, it } from "vitest"
import { formatScore, parseScore } from "../../packages/shared/src/decimal"

describe("notas em representação decimal exata", () => {
  it("converte formatos brasileiros e internacionais", () => {
    expect(parseScore("78,45")).toBe(7845)
    expect(parseScore("78.45")).toBe(7845)
    expect(parseScore("78")).toBe(7800)
    expect(parseScore("78,5")).toBe(7850)
    expect(parseScore(0.1 + 0.2)).toBeNull() // 0.30000000000000004 tem casas demais
    expect(parseScore("1.078,25")).toBe(107825)
  })
  it("rejeita valores inválidos", () => {
    expect(parseScore("abc")).toBeNull()
    expect(parseScore("")).toBeNull()
    expect(parseScore("12,345")).toBeNull()
    expect(parseScore("12,340")).toBe(1234)
  })
  it("soma sem erro de ponto flutuante", () => {
    expect(parseScore("0,1")! + parseScore("0,2")!).toBe(parseScore("0,3"))
  })
  it("formata no padrão brasileiro", () => {
    expect(formatScore(7845)).toBe("78,45")
    expect(formatScore(5)).toBe("0,05")
    expect(formatScore(null)).toBe("—")
  })
})
