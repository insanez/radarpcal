import type { Context } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import type { AdminCtx, AppEnv } from "../env"
import { sha256, tokenAleatorio } from "../lib/crypto"

/**
 * Sessão administrativa do login próprio (e-mail + senha + TOTP).
 * Totalmente separada da sessão de candidato: outro cookie, outra tabela.
 * No banco fica só o SHA-256 do token; o cookie é HttpOnly, Secure e SameSite=Strict.
 */
export const ADMIN_SESSAO_HORAS = 12
const MAX_AGE = ADMIN_SESSAO_HORAS * 60 * 60

const https = (c: Context<AppEnv>) => new URL(c.req.url).protocol === "https:"
export const nomeCookieAdmin = (c: Context<AppEnv>) => (https(c) ? "__Host-radar_admin" : "radar_admin")

export async function criarSessaoAdmin(c: Context<AppEnv>, adminId: string) {
  const token = tokenAleatorio(32)
  const expiraEm = new Date(Date.now() + MAX_AGE * 1000).toISOString()
  await c.env.DB.prepare("INSERT INTO sessoes_admin (id, admin_id, expira_em) VALUES (?, ?, ?)").bind(await sha256(token), adminId, expiraEm).run()
  setCookie(c, nomeCookieAdmin(c), token, { httpOnly: true, secure: https(c), sameSite: "Strict", path: "/", maxAge: MAX_AGE })
}

export async function lerSessaoAdmin(c: Context<AppEnv>): Promise<AdminCtx | null> {
  const token = getCookie(c, nomeCookieAdmin(c))
  if (!token || token.length > 128) return null
  return c.env.DB.prepare(
    `SELECT a.id, a.email, a.nome, a.papel
       FROM sessoes_admin s JOIN administradores a ON a.id = s.admin_id
      WHERE s.id = ? AND s.revogada_em IS NULL AND s.expira_em > ? AND a.ativo = 1 AND a.senha_hash IS NOT NULL`,
  )
    .bind(await sha256(token), new Date().toISOString())
    .first<AdminCtx>()
}

export async function revogarSessaoAdmin(c: Context<AppEnv>) {
  const token = getCookie(c, nomeCookieAdmin(c))
  if (token) await c.env.DB.prepare("UPDATE sessoes_admin SET revogada_em = ? WHERE id = ?").bind(new Date().toISOString(), await sha256(token)).run()
  deleteCookie(c, nomeCookieAdmin(c), { path: "/", secure: https(c) })
}

/** Encerra todas as sessões de um administrador (troca de senha, redefinição). */
export function revogarTodasSessoesAdmin(db: D1Database, adminId: string) {
  return db.prepare("UPDATE sessoes_admin SET revogada_em = ? WHERE admin_id = ? AND revogada_em IS NULL").bind(new Date().toISOString(), adminId)
}

/** Modo de autenticação administrativa em vigor, conforme a configuração do ambiente. */
export function modoAuthAdmin(env: AppEnv["Bindings"]): "access" | "dev" | "senha" {
  if (env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD) return "access"
  if (env.ENVIRONMENT === "development" && env.ADMIN_DEV_EMAIL) return "dev"
  return "senha"
}
