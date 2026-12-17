import { acessoSchema, CARGO_LABEL, mascararInscricao } from "@radar/shared"
import { Hono, type Context } from "hono"
import type { AppEnv } from "../env"
import { ApiError, naoAutorizado } from "../lib/http"
import { ipCliente, limitar } from "../middleware/rate-limit"
import { cargoPorId, cargoPorSlug, contexto, lerConcurso } from "../services/contexto"
import { registrarVisita } from "../services/metricas"
import { criarSessao, lerSessao, revogarSessao } from "../services/sessao"
import { validarTurnstile } from "../services/turnstile"

const FALHA_ACESSO = "Não foi possível validar os dados informados. Confira o concurso, o cargo e o número de inscrição."

/**
 * Concursos que aparecem na tela de acesso. A demonstração (dados fictícios) só aparece
 * quando é o concurso ativo, para os testes E2E e ambientes sem dados reais. O concurso de
 * referência (PCPE 2023) não aparece para o público: serve só à administração.
 */
async function concursosDisponiveis(db: D1Database) {
  const r = await db
    .prepare(
      `SELECT co.id, co.slug, co.nome, co.orgao, co.banca, co.ambiente, co.acesso_livre, NULL AS info, co.ativo,
              EXISTS (SELECT 1 FROM versoes_ranking v JOIN cargos cg ON cg.id = v.cargo_id WHERE cg.concurso_id = co.id AND v.ativa = 1) AS tem_resultados
         FROM concursos co
        WHERE co.ambiente = 'oficial' OR (co.ambiente = 'demonstracao' AND co.ativo = 1)
        ORDER BY CASE co.ambiente WHEN 'oficial' THEN 0 WHEN 'demonstracao' THEN 1 ELSE 2 END, co.criado_em DESC`,
    )
    .all<Record<string, unknown>>()
  return r.results.map((row) => {
    const c = lerConcurso(row)
    const temResultados = row.tem_resultados === 1
    // Sem nenhum resultado importado, não há inscrição a validar: o acesso é de visitante.
    const acesso: "livre" | "inscricao" | "aguardando_resultados" = c.acessoLivre ? "livre" : temResultados ? "inscricao" : "aguardando_resultados"
    return { id: c.id, slug: c.slug, nome: c.nome, orgao: c.orgao, banca: c.banca, ambiente: c.ambiente, ativo: row.ativo === 1, temResultados, acesso }
  })
}



export const publico = new Hono<AppEnv>()

publico.get("/concursos", async (c) => {
  const lista = await concursosDisponiveis(c.env.DB)
  return c.json(lista.map(({ id: _id, ...x }) => x))
})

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

async function dadosSessao(c: Context<AppEnv>, s: { candidatoId: string | null; cargoId: string; concursoId: string; expiraEm: string }) {
  const ctx = await contexto(c.env, s.concursoId)
  const cargo = cargoPorId(ctx, s.cargoId)
  let candidato: { nome: string; inscricaoMascarada: string } | null = null
  if (s.candidatoId) {
    const cand = await c.env.DB.prepare("SELECT nome, inscricao, anonimizado FROM candidatos WHERE id = ? AND concurso_id = ?")
      .bind(s.candidatoId, ctx.concurso.id)
      .first<{ nome: string; inscricao: string; anonimizado: number }>()
    if (!cand) throw naoAutorizado()
    candidato = {
      nome: cand.anonimizado ? `Candidato ${mascararInscricao(cand.inscricao)}` : cand.nome,
      inscricaoMascarada: mascararInscricao(cand.inscricao),
    }
  }
  return {
    cargo: cargo.slug,
    cargoNome: CARGO_LABEL[cargo.slug],
    candidato,
    visitante: candidato === null,
    concurso: { slug: ctx.concurso.slug, nome: ctx.concurso.nome, orgao: ctx.concurso.orgao, ambiente: ctx.concurso.ambiente },
    temResultados: ctx.cargos.some((x) => x.versaoAtiva !== null),
    expiraEm: s.expiraEm,
  }
}

publico.get("/sessao", async (c) => {
  // Sem sessão responde 200 com null: visitar a página inicial não é um erro.
  const s = await lerSessao(c)
  if (s && (await contexto(c.env, s.concursoId)).concurso.ambiente === "referencia") {
    // Concurso de referência saiu do site: sessões antigas dele deixam de valer.
    await revogarSessao(c)
    return c.json(null)
  }
  return c.json(s ? await dadosSessao(c, s) : null)
})

publico.post(
  "/sessao",
  limitar("RL_ACESSO", (c) => ipCliente(c)),
  async (c) => {
    const inicio = Date.now()
    const body = acessoSchema.safeParse(await c.req.json().catch(() => null))
    if (!body.success) throw new ApiError(400, body.error.issues[0]?.message ?? FALHA_ACESSO, "validacao")
    const { concurso: concursoSlug, cargo: cargoSlug, inscricao, turnstileToken } = body.data

    if (c.env.TURNSTILE_SECRET_KEY) {
      const ok = await validarTurnstile(c.env.TURNSTILE_SECRET_KEY, turnstileToken, ipCliente(c))
      if (!ok) throw new ApiError(400, "Não foi possível confirmar a verificação de segurança. Tente novamente.", "turnstile")
    }

    const escolhido = (await concursosDisponiveis(c.env.DB)).find((x) => x.slug === concursoSlug)
    if (!escolhido) throw new ApiError(400, "Selecione um concurso disponível.", "concurso")
    const ctx = await contexto(c.env, escolhido.id)
    const cargo = cargoPorSlug(ctx, cargoSlug)

    let candidatoId: string | null = null
    if (inscricao) {
      const cand = await c.env.DB.prepare("SELECT id FROM candidatos WHERE concurso_id = ? AND cargo_id = ? AND inscricao = ?")
        .bind(ctx.concurso.id, cargo.id, inscricao)
        .first<{ id: string }>()
      if (!cand) {
        // Tempo mínimo constante reduz a diferença entre acertos e erros (anti-enumeração).
        await new Promise((r) => setTimeout(r, Math.max(0, 350 - (Date.now() - inicio))))
        throw new ApiError(401, FALHA_ACESSO, "acesso_negado")
      }
      candidatoId = cand.id
    } else if (escolhido.acesso === "inscricao") {
      throw new ApiError(400, "Informe o número de inscrição para acessar este concurso.", "inscricao_obrigatoria")
    }

    const s = await criarSessao(c, ctx.concurso.id, candidatoId, cargo.id)
    c.executionCtx.waitUntil(registrarVisita(c.env, s.id, cargo.id, "acesso").catch(() => {}))
    return c.json(await dadosSessao(c, s), 201)
  },
)

publico.delete("/sessao", async (c) => {
  await revogarSessao(c)
  return c.body(null, 204)
})
