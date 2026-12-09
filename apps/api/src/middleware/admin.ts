import type { MiddlewareHandler } from "hono"
import type { AdminCtx, AppEnv } from "../env"
import { ApiError, proibido } from "../lib/http"
import { verificarAccessJwt } from "../services/access-jwt"

/**
 * Autenticação administrativa, totalmente separada da sessão de candidato.
 * Produção: Cloudflare Access (SSO + MFA) + lista de administradores no banco.
 * Desenvolvimento: ADMIN_DEV_EMAIL, aceito apenas quando ENVIRONMENT=development.
 */
export const exigirAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  let email: string | null = null
  const { ACCESS_TEAM_DOMAIN, ACCESS_AUD, ENVIRONMENT, ADMIN_DEV_EMAIL } = c.env
  const jwt = c.req.header("Cf-Access-Jwt-Assertion")

  if (ACCESS_TEAM_DOMAIN && ACCESS_AUD) {
    if (!jwt) throw new ApiError(401, "Autenticação administrativa necessária.", "admin_nao_autenticado")
    const r = await verificarAccessJwt(jwt, ACCESS_TEAM_DOMAIN, ACCESS_AUD)
    if (!r) throw new ApiError(401, "Credencial administrativa inválida.", "admin_nao_autenticado")
    email = r.email
  } else if (ENVIRONMENT === "development" && ADMIN_DEV_EMAIL) {
    email = ADMIN_DEV_EMAIL.toLowerCase()
  } else {
    // Sem Cloudflare Access configurado, a área administrativa fica bloqueada.
    throw new ApiError(503, "Área administrativa indisponível: configure o Cloudflare Access.", "admin_indisponivel")
  }

  let admin = await c.env.DB.prepare("SELECT id, email, nome, papel FROM administradores WHERE email = ? AND ativo = 1")
    .bind(email)
    .first<AdminCtx>()
  if (!admin && ENVIRONMENT === "development" && email === ADMIN_DEV_EMAIL?.toLowerCase()) {
    admin = { id: "adm_dev", email, nome: "Administrador (desenvolvimento)", papel: "admin" }
    await c.env.DB.prepare("INSERT OR IGNORE INTO administradores (id, email, nome, papel) VALUES (?, ?, ?, 'admin')").bind(admin.id, email, admin.nome).run()
  }
  if (!admin) throw proibido("Seu usuário não está autorizado na área administrativa.")
  c.set("admin", admin)
  c.executionCtx.waitUntil(c.env.DB.prepare("UPDATE administradores SET ultimo_acesso_em = ? WHERE id = ?").bind(new Date().toISOString(), admin.id).run())
  await next()
}

export const exigirPapelAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get("admin").papel !== "admin") throw proibido("Esta ação exige papel de administrador.")
  await next()
}
