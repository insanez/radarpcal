/**
 * TOTP (RFC 6238) para o segundo fator do login administrativo: HMAC-SHA1, 6 dígitos, passo de 30 s,
 * compatível com Google Authenticator, Microsoft Authenticator, 1Password, Authy etc.
 */
const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
export const TOTP_PASSO_S = 30

export function base32(bytes: Uint8Array): string {
  let bits = 0
  let valor = 0
  let out = ""
  for (const b of bytes) {
    valor = (valor << 8) | b
    bits += 8
    while (bits >= 5) {
      out += ALFABETO[(valor >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALFABETO[(valor << (5 - bits)) & 31]
  return out
}

export function deBase32(s: string): Uint8Array {
  const limpo = s.toUpperCase().replace(/[\s=-]/g, "")
  const out: number[] = []
  let bits = 0
  let valor = 0
  for (const ch of limpo) {
    const i = ALFABETO.indexOf(ch)
    if (i < 0) throw new Error("base32 inválido")
    valor = (valor << 5) | i
    bits += 5
    if (bits >= 8) {
      out.push((valor >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return new Uint8Array(out)
}

/** Segredo novo de 160 bits, em base32. */
export function novoSegredoTotp(): string {
  return base32(crypto.getRandomValues(new Uint8Array(20)))
}

export function passoAtual(agoraMs = Date.now()): number {
  return Math.floor(agoraMs / 1000 / TOTP_PASSO_S)
}

export async function codigoTotp(segredo: string, passo: number): Promise<string> {
  const msg = new Uint8Array(8)
  new DataView(msg.buffer).setBigUint64(0, BigInt(passo))
  const chave = await crypto.subtle.importKey("raw", deBase32(segredo), { name: "HMAC", hash: "SHA-1" }, false, ["sign"])
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", chave, msg))
  const o = h[h.length - 1]! & 0x0f
  const n = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!
  return String(n % 1_000_000).padStart(6, "0")
}

/**
 * Confere o código aceitando um passo de tolerância para cada lado (relógio do celular).
 * Retorna o passo que bateu, ou null. Códigos de passos <= `ultimoPasso` são recusados (reuso).
 */
export async function verificarTotp(segredo: string, codigo: string, ultimoPasso: number | null = null, agoraMs = Date.now()): Promise<number | null> {
  const c = codigo.replace(/\s/g, "")
  if (!/^\d{6}$/.test(c)) return null
  const atual = passoAtual(agoraMs)
  for (const passo of [atual - 1, atual, atual + 1]) {
    if (ultimoPasso !== null && passo <= ultimoPasso) continue
    if ((await codigoTotp(segredo, passo)) === c) return passo
  }
  return null
}

export function urlOtpauth(segredo: string, email: string, emissor = "Radar Policial"): string {
  const rotulo = encodeURIComponent(`${emissor}:${email}`)
  return `otpauth://totp/${rotulo}?secret=${segredo}&issuer=${encodeURIComponent(emissor)}&algorithm=SHA1&digits=6&period=${TOTP_PASSO_S}`
}
