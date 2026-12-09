/**
 * Verificação do JWT emitido pelo Cloudflare Access (cabeçalho Cf-Access-Jwt-Assertion).
 * A autenticação forte (SSO + MFA) é configurada no Cloudflare Access; aqui validamos
 * assinatura RS256, audiência, emissor e expiração antes de confiar no e-mail.
 */
interface Jwk extends JsonWebKey {
  kid: string
}

let cacheChaves: { dominio: string; chaves: Jwk[]; expira: number } | null = null

function b64urlDecode(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4))
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad)
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0))
}

async function chaves(dominio: string): Promise<Jwk[]> {
  if (cacheChaves && cacheChaves.dominio === dominio && cacheChaves.expira > Date.now()) return cacheChaves.chaves
  const res = await fetch(`https://${dominio}/cdn-cgi/access/certs`)
  if (!res.ok) throw new Error("Falha ao obter chaves do Cloudflare Access")
  const { keys } = (await res.json()) as { keys: Jwk[] }
  cacheChaves = { dominio, chaves: keys, expira: Date.now() + 60 * 60 * 1000 }
  return keys
}

export async function verificarAccessJwt(token: string, dominio: string, aud: string): Promise<{ email: string } | null> {
  const partes = token.split(".")
  if (partes.length !== 3) return null
  const [h, p, s] = partes as [string, string, string]
  let header: { alg: string; kid: string }
  let payload: { aud: string | string[]; iss: string; exp: number; nbf?: number; email?: string }
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlDecode(h)))
    payload = JSON.parse(new TextDecoder().decode(b64urlDecode(p)))
  } catch {
    return null
  }
  if (header.alg !== "RS256") return null
  const jwk = (await chaves(dominio)).find((k) => k.kid === header.kid)
  if (!jwk) return null
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"])
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlDecode(s), new TextEncoder().encode(`${h}.${p}`))
  if (!ok) return null
  const agora = Math.floor(Date.now() / 1000)
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!auds.includes(aud) || payload.iss !== `https://${dominio}` || payload.exp < agora || (payload.nbf && payload.nbf > agora + 60)) return null
  if (!payload.email) return null
  return { email: payload.email.toLowerCase() }
}
