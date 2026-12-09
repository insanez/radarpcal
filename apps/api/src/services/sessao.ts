import { SESSION_MAX_AGE_DAYS } from "@radar/shared"
import type { Context } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import type { AppEnv, SessaoCtx } from "../env"
import { sha256, tokenAleatorio } from "../lib/crypto"

const https = (c: Context<AppEnv>) => new URL(c.req.url).protocol === "https:"

export function nomeCookie(c: Context<AppEnv>) {
  // O prefixo __Host- exige Secure, Path=/ e ausência de Domain — só em HTTPS.
  return https(c) ? "__Host-radar_sessao" : "radar_sessao"
}

const MAX_AGE = SESSION_MAX_AGE_DAYS * 24 * 60 * 60

export async function criarSessao(c: Context<AppEnv>, candidatoId: string, cargoId: string): Promise<SessaoCtx> {
  const token = tokenAleatorio(32)
  const id = await sha256(token)
  const expiraEm = new Date(Date.now() + MAX_AGE * 1000).toISOString()
  await c.env.DB.prepare("INSERT INTO sessoes (id, candidato_id, cargo_id, expira_em) VALUES (?, ?, ?, ?)").bind(id, candidatoId, cargoId, expiraEm).run()
  setCookie(c, nomeCookie(c), token, { httpOnly: true, secure: https(c), sameSite: "Lax", path: "/", maxAge: MAX_AGE })
  return { id, candidatoId, cargoId, expiraEm }
}

/** Valida a sessão no servidor: existência, expiração e revogação. */
export async function lerSessao(c: Context<AppEnv>): Promise<SessaoCtx | null> {
  const token = getCookie(c, nomeCookie(c))
  if (!token || token.length > 128) return null
  const id = await sha256(token)
  const row = await c.env.DB.prepare("SELECT id, candidato_id, cargo_id, expira_em FROM sessoes WHERE id = ? AND revogada_em IS NULL AND expira_em > ?")
    .bind(id, new Date().toISOString())
    .first<{ id: string; candidato_id: string; cargo_id: string; expira_em: string }>()
  if (!row) return null
  return { id: row.id, candidatoId: row.candidato_id, cargoId: row.cargo_id, expiraEm: row.expira_em }
}

export async function revogarSessao(c: Context<AppEnv>) {
  const token = getCookie(c, nomeCookie(c))
  if (token) await c.env.DB.prepare("UPDATE sessoes SET revogada_em = ? WHERE id = ?").bind(new Date().toISOString(), await sha256(token)).run()
  deleteCookie(c, nomeCookie(c), { path: "/", secure: https(c) })
}

/** Registra acessos agregados por candidato e dia (sem IP, sem dados pessoais adicionais). */
export async function registrarAcesso(db: D1Database, candidatoId: string, cargoId: string) {
  const dia = new Date().toISOString().slice(0, 10)
  await db
    .prepare("INSERT INTO metricas_acesso (dia, candidato_id, cargo_id, acessos) VALUES (?, ?, ?, 1) ON CONFLICT(dia, candidato_id) DO UPDATE SET acessos = acessos + 1")
    .bind(dia, candidatoId, cargoId)
    .run()
}
