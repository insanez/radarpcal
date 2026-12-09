import { acessoSchema, CARGO_LABEL, mascararInscricao } from "@radar/shared"
import { Hono, type Context } from "hono"
import type { AppEnv } from "../env"
import { ApiError, naoAutorizado } from "../lib/http"
import { ipCliente, limitar } from "../middleware/rate-limit"
import { cargoPorId, cargoPorSlug, contexto } from "../services/contexto"
import { registrarVisita } from "../services/metricas"
import { criarSessao, lerSessao, revogarSessao } from "../services/sessao"
import { validarTurnstile } from "../services/turnstile"

const FALHA_ACESSO = "Não foi possível validar os dados informados. Confira o cargo e o número de inscrição."

export const publico = new Hono<AppEnv>()

publico.get("/config", async (c) => {
  const ctx = await contexto(c.env)
  const ultima = ctx.cargos.map((x) => x.versaoAtiva?.publicadaEm).filter(Boolean).sort().at(-1) ?? null
  return c.json({
    ambiente: ctx.concurso.ambiente,
    concurso: ctx.concurso.nome,
    turnstileSiteKey: c.env.TURNSTILE_SECRET_KEY ? (c.env.TURNSTILE_SITE_KEY ?? null) : null,
    ultimaAtualizacao: ultima,
    inscricoesDemo:
      ctx.concurso.ambiente === "demonstracao"
        ? JSON.parse(
            (await c.env.DB.prepare("SELECT valor FROM configuracoes WHERE chave = 'inscricoes_demo'").first<{ valor: string }>())?.valor ?? "[]",
          )
        : [],
  })
})

async function dadosSessao(c: Context<AppEnv>, s: { candidatoId: string; cargoId: string; expiraEm: string }) {
  const ctx = await contexto(c.env)
  const cargo = cargoPorId(ctx, s.cargoId)
  const cand = await c.env.DB.prepare("SELECT nome, inscricao, anonimizado FROM candidatos WHERE id = ?")
    .bind(s.candidatoId)
    .first<{ nome: string; inscricao: string; anonimizado: number }>()
  if (!cand) throw naoAutorizado()
  return {
    cargo: cargo.slug,
    cargoNome: CARGO_LABEL[cargo.slug],
    candidato: {
      nome: cand.anonimizado ? `Candidato ${mascararInscricao(cand.inscricao)}` : cand.nome,
      inscricaoMascarada: mascararInscricao(cand.inscricao),
    },
    concurso: { nome: ctx.concurso.nome, ambiente: ctx.concurso.ambiente },
    expiraEm: s.expiraEm,
  }
}

publico.get("/sessao", async (c) => {
  // Sem sessão responde 200 com null: visitar a página inicial não é um erro.
  const s = await lerSessao(c)
  return c.json(s ? await dadosSessao(c, s) : null)
})

publico.post(
  "/sessao",
  limitar("RL_ACESSO", (c) => ipCliente(c)),
  async (c) => {
    const inicio = Date.now()
    const body = acessoSchema.safeParse(await c.req.json().catch(() => null))
    if (!body.success) throw new ApiError(400, body.error.issues[0]?.message ?? FALHA_ACESSO, "validacao")
    const { cargo: cargoSlug, inscricao, turnstileToken } = body.data

    if (c.env.TURNSTILE_SECRET_KEY) {
      const ok = await validarTurnstile(c.env.TURNSTILE_SECRET_KEY, turnstileToken, ipCliente(c))
      if (!ok) throw new ApiError(400, "Não foi possível confirmar a verificação de segurança. Tente novamente.", "turnstile")
    }

    const ctx = await contexto(c.env)
    const cargo = cargoPorSlug(ctx, cargoSlug)
    const cand = await c.env.DB.prepare("SELECT id FROM candidatos WHERE concurso_id = ? AND cargo_id = ? AND inscricao = ?")
      .bind(ctx.concurso.id, cargo.id, inscricao)
      .first<{ id: string }>()

    if (!cand) {
      // Tempo mínimo constante reduz a diferença entre acertos e erros (anti-enumeração).
      await new Promise((r) => setTimeout(r, Math.max(0, 350 - (Date.now() - inicio))))
      throw new ApiError(401, FALHA_ACESSO, "acesso_negado")
    }
    const s = await criarSessao(c, cand.id, cargo.id)
    c.executionCtx.waitUntil(registrarVisita(c.env, s.id, cargo.id, "acesso").catch(() => {}))
    return c.json(await dadosSessao(c, s), 201)
  },
)

publico.delete("/sessao", async (c) => {
  await revogarSessao(c)
  return c.body(null, 204)
})
