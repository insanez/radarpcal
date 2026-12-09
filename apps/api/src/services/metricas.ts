import type { Env } from "../env"
import { hmac } from "../lib/crypto"

export const PAGINAS = ["acesso", "painel", "ranking", "estatisticas", "evolucao", "simulador", "cronograma", "publicacoes", "privacidade"] as const
export type Pagina = (typeof PAGINAS)[number]

/** Janela em que um visitante conta como "online agora". */
export const JANELA_ONLINE_MS = 5 * 60_000

const horaUtc = (d = new Date()) => d.toISOString().slice(0, 13)
/** Fuso do concurso (Alagoas, UTC−3 sem horário de verão): "hoje" e os dias seguem a hora local. */
const OFFSET_LOCAL_MS = -3 * 3600_000
const diaLocal = (d = new Date()) => new Date(d.getTime() + OFFSET_LOCAL_MS).toISOString().slice(0, 10)
/** Chave UTC (AAAA-MM-DDTHH) da meia-noite local do dia de `d`. */
const inicioDiaLocalUtc = (d = new Date()) => horaUtc(new Date(Date.parse(`${diaLocal(d)}T00:00:00Z`) - OFFSET_LOCAL_MS))

/**
 * Identificador anônimo do visitante: HMAC(segredo, sessão + dia). Muda todo dia e não permite
 * chegar à sessão, ao candidato ou à inscrição.
 */
async function visitante(env: Env, sessaoId: string, d = new Date()) {
  const segredo = env.SESSION_SECRET ?? "radar-dev-secret"
  return (await hmac(segredo, `${sessaoId}:${diaLocal(d)}`)).slice(0, 24)
}

/** Registra uma visualização de página (agregada por hora, cargo e página) e a presença do visitante. */
export async function registrarVisita(env: Env, sessaoId: string, cargoId: string, pagina: Pagina, contarVisualizacao = true) {
  const agora = new Date()
  const hora = horaUtc(agora)
  const v = await visitante(env, sessaoId, agora)
  const stmts = [
    env.DB.prepare("INSERT OR IGNORE INTO metricas_visitantes (hora, visitante, cargo_id) VALUES (?, ?, ?)").bind(hora, v, cargoId),
    env.DB.prepare(
      "INSERT INTO presenca (visitante, cargo_id, pagina, visto_em) VALUES (?, ?, ?, ?) ON CONFLICT(visitante) DO UPDATE SET pagina = excluded.pagina, visto_em = excluded.visto_em, cargo_id = excluded.cargo_id",
    ).bind(v, cargoId, pagina, agora.toISOString()),
  ]
  if (contarVisualizacao) {
    stmts.push(
      env.DB.prepare(
        "INSERT INTO metricas_visitas (hora, cargo_id, pagina, visualizacoes) VALUES (?, ?, ?, 1) ON CONFLICT(hora, cargo_id, pagina) DO UPDATE SET visualizacoes = visualizacoes + 1",
      ).bind(hora, cargoId, pagina),
    )
  }
  await env.DB.batch(stmts)
}

export type Periodo = "24h" | "7d" | "30d" | "90d"

export async function metricasAdmin(env: Env, periodo: Periodo) {
  const agora = new Date()
  const horas = { "24h": 24, "7d": 24 * 7, "30d": 24 * 30, "90d": 24 * 90 }[periodo]
  const inicio = new Date(agora.getTime() - (horas - 1) * 3600_000)
  const porHora = periodo === "24h"
  // Por dia, a janela começa à meia-noite local do primeiro dia, para que ele não fique incompleto.
  const horaInicio = porHora ? horaUtc(inicio) : inicioDiaLocalUtc(new Date(agora.getTime() - (horas / 24 - 1) * 86400_000))
  const chave = porHora ? "hora" : "substr(datetime(hora || ':00:00', '-3 hours'), 1, 10)"
  const desde = new Date(agora.getTime() - JANELA_ONLINE_MS).toISOString()
  const horaAtual = horaUtc(agora)
  const hoje = inicioDiaLocalUtc(agora)

  const [online, onlinePorPagina, ultimaHora, hojeV, serieViews, serieVisit, paginas, cargos, cargosNomes] = await env.DB.batch([
    env.DB.prepare("SELECT cargo_id, COUNT(*) AS n FROM presenca WHERE visto_em >= ? GROUP BY cargo_id").bind(desde),
    env.DB.prepare("SELECT pagina, COUNT(*) AS n FROM presenca WHERE visto_em >= ? GROUP BY pagina ORDER BY n DESC").bind(desde),
    env.DB.prepare("SELECT COALESCE(SUM(visualizacoes), 0) AS v FROM metricas_visitas WHERE hora = ?").bind(horaAtual),
    env.DB.prepare(
      "SELECT (SELECT COALESCE(SUM(visualizacoes), 0) FROM metricas_visitas WHERE hora >= ?) AS v, (SELECT COUNT(DISTINCT visitante) FROM metricas_visitantes WHERE hora >= ?) AS u",
    ).bind(hoje, hoje),
    env.DB.prepare(`SELECT ${chave} AS k, cargo_id, SUM(visualizacoes) AS v FROM metricas_visitas WHERE hora >= ? GROUP BY k, cargo_id`).bind(horaInicio),
    env.DB.prepare(`SELECT ${chave} AS k, COUNT(DISTINCT visitante) AS u FROM metricas_visitantes WHERE hora >= ? GROUP BY k`).bind(horaInicio),
    env.DB.prepare("SELECT pagina, SUM(visualizacoes) AS v FROM metricas_visitas WHERE hora >= ? GROUP BY pagina ORDER BY v DESC").bind(horaInicio),
    env.DB.prepare("SELECT cargo_id, COUNT(DISTINCT visitante) AS u FROM metricas_visitantes WHERE hora >= ? GROUP BY cargo_id").bind(horaInicio),
    env.DB.prepare("SELECT c.id, c.slug FROM cargos c JOIN concursos k ON k.id = c.concurso_id AND k.ativo = 1"),
  ])
  type R = Record<string, unknown>
  const slug = new Map((cargosNomes!.results as R[]).map((r) => [r.id as string, r.slug as string]))
  const nomeCargo = (id: unknown) => slug.get(id as string) ?? "outro"

  // Série contínua (preenche horas/dias sem acesso com zero).
  const chaves: string[] = []
  if (porHora) for (let i = 0; i < horas; i++) chaves.push(horaUtc(new Date(inicio.getTime() + i * 3600_000)))
  else for (let i = 0; i < horas / 24; i++) chaves.push(diaLocal(new Date(agora.getTime() - (horas / 24 - 1 - i) * 86400_000)))
  const serie = new Map(chaves.map((k) => [k, { periodo: k, visualizacoes: 0, visitantes: 0, agente: 0, escrivao: 0 }]))
  for (const r of serieViews!.results as R[]) {
    const p = serie.get(r.k as string)
    if (!p) continue
    p.visualizacoes += Number(r.v)
    const c = nomeCargo(r.cargo_id)
    if (c === "agente" || c === "escrivao") p[c] += Number(r.v)
  }
  for (const r of serieVisit!.results as R[]) {
    const p = serie.get(r.k as string)
    if (p) p.visitantes = Number(r.u)
  }
  const onlineRows = online!.results as R[]
  return {
    periodo,
    geradoEm: agora.toISOString(),
    agora: {
      online: onlineRows.reduce((s, r) => s + Number(r.n), 0),
      onlinePorCargo: Object.fromEntries(onlineRows.map((r) => [nomeCargo(r.cargo_id), Number(r.n)])),
      onlinePorPagina: (onlinePorPagina!.results as R[]).map((r) => ({ pagina: r.pagina as string, n: Number(r.n) })),
      visualizacoesUltimaHora: Number((ultimaHora!.results[0] as R).v),
      visualizacoesHoje: Number((hojeV!.results[0] as R).v),
      visitantesHoje: Number((hojeV!.results[0] as R).u),
    },
    serie: [...serie.values()],
    agregacao: porHora ? "hora" : "dia",
    paginas: (paginas!.results as R[]).map((r) => ({ pagina: r.pagina as string, visualizacoes: Number(r.v) })),
    cargos: (cargos!.results as R[]).map((r) => ({ cargo: nomeCargo(r.cargo_id), visitantes: Number(r.u) })),
    totais: {
      visualizacoes: [...serie.values()].reduce((s, p) => s + p.visualizacoes, 0),
      // Visitantes do período: soma de visitantes diários (o identificador muda a cada dia).
      visitantesDiariosSomados: porHora ? null : [...serie.values()].reduce((s, p) => s + p.visitantes, 0),
    },
  }
}

/** Limpeza diária: presença antiga e métricas com mais de 400 dias. */
export async function limparMetricas(env: Env) {
  const ontem = new Date(Date.now() - 864e5).toISOString()
  const limite = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 13)
  await env.DB.batch([
    env.DB.prepare("DELETE FROM presenca WHERE visto_em < ?").bind(ontem),
    env.DB.prepare("DELETE FROM metricas_visitas WHERE hora < ?").bind(limite),
    env.DB.prepare("DELETE FROM metricas_visitantes WHERE hora < ?").bind(limite),
  ])
}
