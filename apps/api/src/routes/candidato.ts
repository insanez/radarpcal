import { Hono } from "hono"
import type { AppEnv } from "../env"
import { limitar } from "../middleware/rate-limit"
import { ApiError } from "../lib/http"
import { exigirSessao } from "../middleware/sessao"
import {
  compararVersoes,
  cronograma,
  estatisticas,
  evolucao,
  listaVersoes,
  minhaPagina,
  painel,
  publicacoes,
  ranking,
  visaoGeral,
} from "../services/consultas"
import { cargoPorId, contexto } from "../services/contexto"
import { PAGINAS, registrarVisita } from "../services/metricas"
import { cargoQuery, compararQuery, publicacoesQuery, rankingQuery } from "../validators/candidato"
import { z } from "zod"

/** Todas as rotas exigem sessão válida e passam por rate limiting por sessão. */
export const candidato = new Hono<AppEnv>()
candidato.use("*", exigirSessao, limitar("RL_API", (c) => c.get("sessao").id))

async function cargoDaSessao(c: { env: AppEnv["Bindings"]; get: (k: "sessao") => AppEnv["Variables"]["sessao"] }) {
  const s = c.get("sessao")
  return cargoPorId(await contexto(c.env, s.concursoId), s.cargoId).slug
}

/** Telas pessoais (painel, evolução) exigem ter entrado com a inscrição. */
function candidatoDaSessao(c: { get: (k: "sessao") => AppEnv["Variables"]["sessao"] }): string {
  const id = c.get("sessao").candidatoId
  if (!id) throw new ApiError(403, "Entre com o seu número de inscrição para ver os dados pessoais.", "visitante")
  return id
}

function filtros(q: ReturnType<typeof rankingQuery.parse>) {
  const direcaoPadrao = q.ordem === "posicao" ? "asc" : "desc"
  return { ...q, direcao: q.direcao ?? direcaoPadrao } as const
}

const conc = (c: { get: (k: "sessao") => AppEnv["Variables"]["sessao"] }) => c.get("sessao").concursoId

candidato.get("/concurso", async (c) => c.json(await visaoGeral(c.env, conc(c))))

candidato.get("/painel", async (c) => c.json(await painel(c.env, conc(c), candidatoDaSessao(c))))

candidato.get("/ranking", async (c) => {
  const q = rankingQuery.parse(c.req.query())
  return c.json(await ranking(c.env, conc(c), filtros(q), c.get("sessao").candidatoId))
})

candidato.get("/ranking/minha-posicao", async (c) => {
  const q = rankingQuery.parse({ ...c.req.query(), cargo: await cargoDaSessao(c) })
  const candidatoId = c.get("sessao").candidatoId
  return c.json(candidatoId ? await minhaPagina(c.env, conc(c), filtros(q), candidatoId) : null)
})

candidato.get("/estatisticas", async (c) => {
  const { cargo } = cargoQuery.parse(c.req.query())
  return c.json(await estatisticas(c.env, conc(c), cargo ?? (await cargoDaSessao(c))))
})

candidato.get("/estatisticas/comparativo", async (c) => {
  const [agente, escrivao] = await Promise.all([estatisticas(c.env, conc(c), "agente"), estatisticas(c.env, conc(c), "escrivao")])
  return c.json({ agente, escrivao })
})

candidato.get("/evolucao", async (c) => c.json(await evolucao(c.env, conc(c), candidatoDaSessao(c))))
candidato.get("/evolucao/versoes", async (c) => c.json(await listaVersoes(c.env, conc(c), candidatoDaSessao(c))))
candidato.get("/evolucao/comparar", async (c) => {
  const { a, b } = compararQuery.parse(c.req.query())
  return c.json(await compararVersoes(c.env, conc(c), candidatoDaSessao(c), a, b))
})

candidato.get("/cronograma", async (c) => {
  const { cargo } = cargoQuery.parse(c.req.query())
  return c.json(await cronograma(c.env, conc(c), cargo ?? (await cargoDaSessao(c))))
})

candidato.get("/publicacoes", async (c) => c.json(await publicacoes(c.env, conc(c), publicacoesQuery.parse(c.req.query()))))

/**
 * Métrica anônima de navegação (página vista / presença). Não altera nenhum dado exibido no site.
 * `pulso` = true apenas mantém a presença ("online agora") sem contar nova visualização.
 */
const visitaBody = z.object({ pagina: z.enum(PAGINAS), pulso: z.boolean().optional() })
candidato.post("/visita", async (c) => {
  const { pagina, pulso } = visitaBody.parse(await c.req.json().catch(() => ({})))
  const s = c.get("sessao")
  c.executionCtx.waitUntil(registrarVisita(c.env, s.id, s.cargoId, pagina, !pulso).catch(() => {}))
  return c.body(null, 204)
})
