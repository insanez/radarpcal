import { Hono } from "hono"
import type { AppEnv, Env } from "./env"
import { ApiError, onError } from "./lib/http"
import { seguranca } from "./middleware/security"
import { admin } from "./routes/admin"
import { adminAuth } from "./routes/admin-auth"
import { candidato } from "./routes/candidato"
import { publico } from "./routes/publico"
import { limparMetricas } from "./services/metricas"

const app = new Hono<AppEnv>().basePath("/api")
app.use("*", seguranca)
app.route("/", publico)
// Login administrativo (público) antes das rotas que exigem administrador.
app.route("/admin/auth", adminAuth)
app.route("/admin", admin)
app.route("/", candidato)
app.notFound(() => {
  throw new ApiError(404, "Rota não encontrada.", "nao_encontrado")
})
app.onError(onError)

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    return app.fetch(request, env, ctx)
  },
  // Limpeza diária de sessões expiradas/revogadas (cron configurado no wrangler.jsonc).
  async scheduled(_e: ScheduledController, env: Env) {
    const limite = new Date(Date.now() - 7 * 864e5).toISOString()
    await env.DB.prepare("DELETE FROM sessoes WHERE expira_em < ? OR (revogada_em IS NOT NULL AND revogada_em < ?)").bind(new Date().toISOString(), limite).run()
    await env.DB.prepare("DELETE FROM sessoes_admin WHERE expira_em < ? OR (revogada_em IS NOT NULL AND revogada_em < ?)").bind(new Date().toISOString(), limite).run()
    await limparMetricas(env)
  },
} satisfies ExportedHandler<Env>
