import type { MiddlewareHandler } from "hono"
import type { AppEnv } from "../env"
import { naoAutorizado } from "../lib/http"
import { lerSessao } from "../services/sessao"

/** Exige sessão de candidato válida. Nunca concede permissões administrativas. */
export const exigirSessao: MiddlewareHandler<AppEnv> = async (c, next) => {
  const sessao = await lerSessao(c)
  if (!sessao) throw naoAutorizado()
  c.set("sessao", sessao)
  await next()
}
