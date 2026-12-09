import type { Context, MiddlewareHandler } from "hono"
import type { AppEnv } from "../env"
import { ApiError } from "../lib/http"

export function ipCliente(c: Context<AppEnv>): string {
  return c.req.header("CF-Connecting-IP") ?? c.req.header("X-Forwarded-For")?.split(",")[0]?.trim() ?? "local"
}

/**
 * Rate limiting com o binding nativo do Cloudflare Workers.
 * Reduz abusos e scraping massivo; não promete impedir toda extração de dados acessíveis.
 */
export function limitar(binding: "RL_ACESSO" | "RL_API", chave: (c: Context<AppEnv>) => string): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const rl = c.env[binding]
    if (rl) {
      const { success } = await rl.limit({ key: `${binding}:${chave(c)}` })
      if (!success) {
        c.header("Retry-After", "60")
        throw new ApiError(429, "Muitas requisições em pouco tempo. Aguarde um minuto e tente novamente.", "rate_limit")
      }
    }
    await next()
  }
}
