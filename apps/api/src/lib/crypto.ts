const enc = new TextEncoder()

export function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

export async function sha256(data: string | ArrayBuffer): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data))
}

export function tokenAleatorio(bytes = 32): string {
  const b = new Uint8Array(bytes)
  crypto.getRandomValues(b)
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

export function novoId(prefixo: string): string {
  return `${prefixo}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`
}

/** HMAC usado para pseudonimizar IPs em contadores (nunca armazenamos IP em claro). */
export async function hmac(segredo: string, valor: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(valor)))
}
