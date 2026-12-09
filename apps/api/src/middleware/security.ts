import type { MiddlewareHandler } from "hono"
import type { AppEnv } from "../env"
import { ApiError } from "../lib/http"

/**
 * Cabeçalhos de segurança da API e proteção contra CSRF.
 * - Respostas da API nunca são cacheadas por intermediários (dados personalizados).
 * - Métodos que alteram estado exigem cabeçalho customizado (não enviável por formulários
 *   de outros sites sem CORS) e Origin compatível quando presente.
 */
export const seguranca: MiddlewareHandler<AppEnv> = async (c, next) => {
  const metodo = c.req.method
  if (metodo !== "GET" && metodo !== "HEAD" && metodo !== "OPTIONS") {
    if (c.req.header("X-Radar-Request") !== "1") throw new ApiError(403, "Requisição recusada.", "csrf")
    const origin = c.req.header("Origin")
    if (origin && origin !== "null" && new URL(origin).host !== new URL(c.req.url).host) throw new ApiError(403, "Origem não permitida.", "csrf")
  }
  await next()
  c.header("Cache-Control", "private, no-store")
  c.header("X-Content-Type-Options", "nosniff")
  c.header("X-Robots-Tag", "noindex, nofollow")
  c.header("Referrer-Policy", "strict-origin-when-cross-origin")
  c.header("Cross-Origin-Resource-Policy", "same-origin")
}

/** Limita o tamanho do corpo antes de lê-lo. */
export function limiteCorpo(bytes: number): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const len = Number(c.req.header("Content-Length") ?? "0")
    if (len > bytes) throw new ApiError(413, `Arquivo ou requisição maior que o limite de ${Math.round(bytes / 1024 / 1024)} MB.`, "muito_grande")
    await next()
  }
}
