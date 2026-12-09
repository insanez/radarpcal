import type { MiddlewareHandler } from "hono"
import type { AdminCtx, AppEnv } from "../env"
import { ApiError, proibido } from "../lib/http"
import { verificarAccessJwt } from "../services/access-jwt"
import { lerSessaoAdmin, modoAuthAdmin } from "../services/sessao-admin"

/**
 * Autenticação administrativa, totalmente separada da sessão de candidato. Três modos:
 * - "access": Cloudflare Access (SSO + MFA), quando ACCESS_TEAM_DOMAIN e ACCESS_AUD estão definidos;
 * - "dev": ADMIN_DEV_EMAIL, aceito apenas com ENVIRONMENT=development;
 * - "senha": login próprio (e-mail + senha + código TOTP), com sessão em cookie separado.
 * Em todos os modos o e-mail precisa estar ativo na tabela "administradores".
 */
export const exigirAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { ACCESS_TEAM_DOMAIN, ACCESS_AUD, ADMIN_DEV_EMAIL } = c.env
  const modo = modoAuthAdmin(c.env)
  let admin: AdminCtx | null = null

  if (modo === "senha") {
    admin = await lerSessaoAdmin(c)
    if (!admin) throw new ApiError(401, "Entre com o seu e-mail, senha e código para acessar a administração.", "admin_login_necessario")
  } else {
    let email: string
    if (modo === "access") {
      const jwt = c.req.header("Cf-Access-Jwt-Assertion")
      if (!jwt) throw new ApiError(401, "Autenticação administrativa necessária.", "admin_nao_autenticado")
      const r = await verificarAccessJwt(jwt, ACCESS_TEAM_DOMAIN!, ACCESS_AUD!)
      if (!r) throw new ApiError(401, "Credencial administrativa inválida.", "admin_nao_autenticado")
      email = r.email
    } else {
      email = ADMIN_DEV_EMAIL!.toLowerCase()
    }
    admin = await c.env.DB.prepare("SELECT id, email, nome, papel FROM administradores WHERE email = ? AND ativo = 1").bind(email).first<AdminCtx>()
    if (!admin && modo === "dev") {
      admin = { id: "adm_dev", email, nome: "Administrador (desenvolvimento)", papel: "admin" }
      await c.env.DB.prepare("INSERT OR IGNORE INTO administradores (id, email, nome, papel) VALUES (?, ?, ?, 'admin')").bind(admin.id, email, admin.nome).run()
    }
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
