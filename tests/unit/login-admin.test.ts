import { describe, expect, it } from "vitest"
import { conferirSenha, gerarHashSenha, problemaSenha } from "../../apps/api/src/lib/senha"
import { base32, codigoTotp, deBase32, novoSegredoTotp, passoAtual, urlOtpauth, verificarTotp } from "../../apps/api/src/lib/totp"

// RFC 6238, apêndice B (SHA-1): segredo ASCII "12345678901234567890".
const SEGREDO_RFC = base32(new TextEncoder().encode("12345678901234567890"))

describe("TOTP", () => {
  it("codifica e decodifica base32", () => {
    expect(SEGREDO_RFC).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")
    expect(new TextDecoder().decode(deBase32(SEGREDO_RFC))).toBe("12345678901234567890")
  })

  it("gera os códigos dos vetores de teste da RFC 6238 (6 dígitos)", async () => {
    expect(await codigoTotp(SEGREDO_RFC, passoAtual(59_000))).toBe("287082")
    expect(await codigoTotp(SEGREDO_RFC, passoAtual(1_111_111_109_000))).toBe("081804")
    expect(await codigoTotp(SEGREDO_RFC, passoAtual(1_234_567_890_000))).toBe("005924")
    expect(await codigoTotp(SEGREDO_RFC, passoAtual(2_000_000_000_000))).toBe("279037")
  })

  it("aceita um passo de tolerância e recusa reuso e códigos antigos", async () => {
    const agora = 1_234_567_890_000
    const passo = passoAtual(agora)
    const atual = await codigoTotp(SEGREDO_RFC, passo)
    const anterior = await codigoTotp(SEGREDO_RFC, passo - 1)
    const velho = await codigoTotp(SEGREDO_RFC, passo - 3)
    expect(await verificarTotp(SEGREDO_RFC, atual, null, agora)).toBe(passo)
    expect(await verificarTotp(SEGREDO_RFC, anterior, null, agora)).toBe(passo - 1)
    expect(await verificarTotp(SEGREDO_RFC, velho, null, agora)).toBeNull()
    expect(await verificarTotp(SEGREDO_RFC, atual, passo, agora)).toBeNull()
    expect(await verificarTotp(SEGREDO_RFC, "12a456", null, agora)).toBeNull()
  })

  it("gera segredos de 160 bits e a URL otpauth", () => {
    const s = novoSegredoTotp()
    expect(s).toMatch(/^[A-Z2-7]{32}$/)
    expect(urlOtpauth(s, "pessoa@exemplo.com")).toBe(
      `otpauth://totp/Radar%20Policial%3Apessoa%40exemplo.com?secret=${s}&issuer=Radar%20Policial&algorithm=SHA1&digits=6&period=30`,
    )
  })
})

describe("senha", () => {
  it("confere a senha certa e recusa a errada", async () => {
    const h = await gerarHashSenha("Uma senha bem Longa 123", 1000)
    expect(h).toMatch(/^pbkdf2-sha256\$1000\$/)
    expect(await conferirSenha("Uma senha bem Longa 123", h)).toBe(true)
    expect(await conferirSenha("Uma senha bem Longa 124", h)).toBe(false)
    expect(await conferirSenha("x", "formato-invalido")).toBe(false)
  })

  it("usa sal diferente a cada hash", async () => {
    expect(await gerarHashSenha("mesma senha Forte 1", 1000)).not.toBe(await gerarHashSenha("mesma senha Forte 1", 1000))
  })

  it("exige comprimento e variedade, e não aceita o e-mail na senha", () => {
    expect(problemaSenha("Curta1!", "a@b.com")).toMatch(/12 caracteres/)
    expect(problemaSenha("somenteminusculas", "a@b.com")).toMatch(/três/)
    expect(problemaSenha("Pedroh.h2009 senha 1", "pedroh.h2009@gmail.com")).toMatch(/e-mail/)
    expect(problemaSenha("Correto Cavalo Bateria 9", "a@b.com")).toBeNull()
  })
})
