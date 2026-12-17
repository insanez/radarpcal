import type { MiddlewareHandler } from "hono"
import type { AppEnv } from "../env"
import { naoAutorizado } from "../lib/http"
import { contexto } from "../services/contexto"
import { lerSessao, revogarSessao } from "../services/sessao"

/**
 * Exige sessão de candidato válida. Nunca concede permissões administrativas.
 * Sessões de visitante só valem enquanto o concurso aceitar visitantes (acesso livre ou
 * nenhum resultado publicado); depois disso é preciso entrar com a inscrição.
 * Sessões do concurso de referência são encerradas, porque ele não aparece mais no site.
 */
export const exigirSessao: MiddlewareHandler<AppEnv> = async (c, next) => {
  const sessao = await lerSessao(c)
  if (!sessao) throw naoAutorizado()
  const ctx = await contexto(c.env, sessao.concursoId)
  // O concurso de referência (PCPE 2023) não é exibido ao público.
  if (ctx.concurso.ambiente === "referencia") {
    await revogarSessao(c)
    throw naoAutorizado()
  }
  if (sessao.candidatoId === null) {
    if (!ctx.concurso.acessoLivre && ctx.cargos.some((x) => x.versaoAtiva !== null)) {
      await revogarSessao(c)
      throw naoAutorizado()
    }
  }
  c.set("sessao", sessao)
  await next()
}
