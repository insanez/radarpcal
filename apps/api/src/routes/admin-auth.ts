import { Hono } from "hono"
import { z } from "zod"
import type { AdminCtx, AppEnv, Env } from "../env"
import { sha256, tokenAleatorio } from "../lib/crypto"
import { ApiError } from "../lib/http"
import { conferirSenha, gerarHashSenha, problemaSenha } from "../lib/senha"
import { novoSegredoTotp, urlOtpauth, verificarTotp } from "../lib/totp"
import { limitar, ipCliente } from "../middleware/rate-limit"
import { limiteCorpo } from "../middleware/security"
import { auditoria } from "../services/admin"
import { criarSessaoAdmin, modoAuthAdmin, revogarSessaoAdmin, revogarTodasSessoesAdmin } from "../services/sessao-admin"

/**
 * Login administrativo próprio: e-mail + senha + código do aplicativo autenticador (TOTP).
 * Só vale quando o Cloudflare Access não está configurado (ACCESS_TEAM_DOMAIN/ACCESS_AUD).
 * - Rate limiting por IP (RL_ACESSO) e bloqueio da conta por 15 min após 5 falhas seguidas.
 * - Mensagem de erro única para e-mail, senha ou código errados (não revela qual falhou).
 * - Primeiro acesso e redefinição por convite de uso único, válido por 48 h.
 */
export const adminAuth = new Hono<AppEnv>()

const MAX_FALHAS = 5
const BLOQUEIO_MIN = 15
export const CONVITE_HORAS = 48

const credenciaisInvalidas = () => new ApiError(401, "E-mail, senha ou código incorretos.", "credenciais_invalidas")
const loginIndisponivel = () => new ApiError(404, "O login por senha não está ativo neste ambiente.", "login_indisponivel")

adminAuth.use("*", limiteCorpo(16 * 1024))

adminAuth.get("/modo", (c) => c.json({ modo: modoAuthAdmin(c.env) }))

type LinhaLogin = AdminCtx & { senha_hash: string | null; totp_segredo: string | null; totp_ultimo_passo: number | null; falhas_login: number; bloqueado_ate: string | null }

const entrarBody = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  senha: z.string().min(1).max(200),
  codigo: z.string().trim().max(10),
})

// Hash fixo para gastar o mesmo tempo quando o e-mail não existe.
let hashFicticio: Promise<string> | null = null

adminAuth.post(
  "/entrar",
  limitar("RL_ACESSO", (c) => `admin:${ipCliente(c)}`),
  async (c) => {
    if (modoAuthAdmin(c.env) !== "senha") throw loginIndisponivel()
    const b = entrarBody.parse(await c.req.json().catch(() => ({})))
    const db = c.env.DB
    const a = await db
      .prepare("SELECT id, email, nome, papel, senha_hash, totp_segredo, totp_ultimo_passo, falhas_login, bloqueado_ate FROM administradores WHERE email = ? AND ativo = 1")
      .bind(b.email)
      .first<LinhaLogin>()

    if (!a || !a.senha_hash || !a.totp_segredo) {
      hashFicticio ??= gerarHashSenha("senha-ficticia-para-tempo-constante")
      await conferirSenha(b.senha, await hashFicticio)
      throw credenciaisInvalidas()
    }
    const agora = new Date()
    if (a.bloqueado_ate && a.bloqueado_ate > agora.toISOString()) {
      throw new ApiError(429, `Muitas tentativas erradas. A conta fica bloqueada por ${BLOQUEIO_MIN} minutos.`, "conta_bloqueada")
    }

    const senhaOk = await conferirSenha(b.senha, a.senha_hash)
    const passo = senhaOk ? await verificarTotp(a.totp_segredo, b.codigo, a.totp_ultimo_passo) : null
    const admin: AdminCtx = { id: a.id, email: a.email, nome: a.nome, papel: a.papel }

    if (!senhaOk || passo === null) {
      const falhas = a.falhas_login + 1
      const bloqueio = falhas >= MAX_FALHAS ? new Date(agora.getTime() + BLOQUEIO_MIN * 60_000).toISOString() : null
      await db.batch([
        db.prepare("UPDATE administradores SET falhas_login = ?, bloqueado_ate = ? WHERE id = ?").bind(bloqueio ? 0 : falhas, bloqueio, a.id),
        auditoria(c.env, admin, bloqueio ? "login_bloqueado" : "login_falhou", "administradores", a.id, null, { motivo: senhaOk ? "codigo" : "senha" }, null),
      ])
      throw credenciaisInvalidas()
    }

    await db.batch([
      db.prepare("UPDATE administradores SET falhas_login = 0, bloqueado_ate = NULL, totp_ultimo_passo = ?, ultimo_acesso_em = ? WHERE id = ?").bind(passo, agora.toISOString(), a.id),
      auditoria(c.env, admin, "login", "administradores", a.id, null, null, null),
    ])
    await criarSessaoAdmin(c, a.id)
    return c.json(admin)
  },
)

adminAuth.post("/sair", async (c) => {
  await revogarSessaoAdmin(c)
  return c.body(null, 204)
})

// ---------------------------------------------------------------------------
// Convites (primeiro acesso e redefinição de senha/2FA)

/** Gera um convite de uso único e devolve o token em claro (só existe neste momento). */
export async function gerarConvite(env: Env, adminId: string): Promise<string> {
  const token = tokenAleatorio(32)
  const expira = new Date(Date.now() + CONVITE_HORAS * 3600_000).toISOString()
  await env.DB.prepare("UPDATE administradores SET convite_hash = ?, convite_expira_em = ?, convite_totp = NULL WHERE id = ?").bind(await sha256(token), expira, adminId).run()
  return token
}

type LinhaConvite = AdminCtx & { convite_totp: string | null }

async function lerConvite(env: Env, token: string): Promise<LinhaConvite> {
  if (!token || token.length > 128) throw conviteInvalido()
  const a = await env.DB.prepare(
    "SELECT id, email, nome, papel, convite_totp FROM administradores WHERE convite_hash = ? AND convite_expira_em > ? AND ativo = 1",
  )
    .bind(await sha256(token), new Date().toISOString())
    .first<LinhaConvite>()
  if (!a) throw conviteInvalido()
  return a
}
const conviteInvalido = () => new ApiError(404, "Este link de acesso é inválido ou expirou. Peça um novo link.", "convite_invalido")

adminAuth.get(
  "/convite",
  limitar("RL_ACESSO", (c) => `admin:${ipCliente(c)}`),
  async (c) => {
    if (modoAuthAdmin(c.env) !== "senha") throw loginIndisponivel()
    const token = c.req.query("token") ?? ""
    const a = await lerConvite(c.env, token)
    // O segredo TOTP é gerado uma vez por convite e só vira definitivo quando o código é confirmado.
    let segredo = a.convite_totp
    if (!segredo) {
      segredo = novoSegredoTotp()
      await c.env.DB.prepare("UPDATE administradores SET convite_totp = ? WHERE id = ?").bind(segredo, a.id).run()
    }
    return c.json({ email: a.email, nome: a.nome, segredo, otpauth: urlOtpauth(segredo, a.email) })
  },
)

const conviteBody = z.object({
  token: z.string().min(1).max(128),
  senha: z.string().min(1).max(200),
  codigo: z.string().trim().max(10),
})

adminAuth.post(
  "/convite",
  limitar("RL_ACESSO", (c) => `admin:${ipCliente(c)}`),
  async (c) => {
    if (modoAuthAdmin(c.env) !== "senha") throw loginIndisponivel()
    const b = conviteBody.parse(await c.req.json().catch(() => ({})))
    const a = await lerConvite(c.env, b.token)
    const problema = problemaSenha(b.senha, a.email)
    if (problema) throw new ApiError(400, problema, "senha_fraca")
    if (!a.convite_totp) throw new ApiError(400, "Abra o link novamente para gerar o QR code.", "convite_sem_totp")
    const passo = await verificarTotp(a.convite_totp, b.codigo)
    if (passo === null) throw new ApiError(400, "Código do aplicativo incorreto. Confira o horário do celular e tente de novo.", "codigo_invalido")

    const db = c.env.DB
    const admin: AdminCtx = { id: a.id, email: a.email, nome: a.nome, papel: a.papel }
    await db.batch([
      db
        .prepare(
          `UPDATE administradores SET senha_hash = ?, totp_segredo = convite_totp, totp_ultimo_passo = ?, convite_hash = NULL, convite_expira_em = NULL,
                  convite_totp = NULL, falhas_login = 0, bloqueado_ate = NULL, ultimo_acesso_em = ? WHERE id = ?`,
        )
        .bind(await gerarHashSenha(b.senha), passo, new Date().toISOString(), a.id),
      revogarTodasSessoesAdmin(db, a.id),
      auditoria(c.env, admin, "senha_definida", "administradores", a.id, null, null, null),
    ])
    await criarSessaoAdmin(c, a.id)
    return c.json(admin)
  },
)
