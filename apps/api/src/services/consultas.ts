/**
 * Consultas de leitura da área do candidato.
 * Todas leem dados PRÉ-PROCESSADOS (snapshots), nunca recalculam o ranking por requisição.
 */
import { CARGO_LABEL, mascararInscricao, normalizarNome, type CargoSlug, type Situacao } from "@radar/shared"
import type { Env } from "../env"
import { naoEncontrado } from "../lib/http"
import type { DadosEstatisticos } from "./publicar"
import { cargoPorId, cargoPorSlug, contexto, type CargoCtx, type Contexto } from "./contexto"

export interface FiltrosRanking {
  cargo: CargoSlug
  pagina: number
  porPagina: number
  busca?: string
  situacao?: Situacao[]
  notaMin?: number
  notaMax?: number
  posMin?: number
  posMax?: number
  ordem: "posicao" | "nota" | "evolucao" | "objetiva" | "discursiva" | "redacao" | "etapa" | "inicio"
  direcao: "asc" | "desc"
  /** Só os candidatos da cota, com posição e variações dentro dela. */
  cota?: CotaRanking
}

/** Lista exibida: geral ou só os candidatos de uma cota, com as posições dentro dela. */
export type CotaRanking = "negros" | "pcd"

/** Colunas do snapshot usadas para posição e variações, na lista geral ou dentro da cota. */
function colunas(cota: CotaRanking | undefined) {
  const sufixo = cota ? `_${cota}` : ""
  return {
    posicao: cota ? `s.posicao_${cota}` : "s.posicao",
    anterior: `s.posicao_anterior${sufixo}`,
    objetiva: `s.posicao_objetiva${sufixo}`,
    etapa: `s.posicao_etapa_anterior${sufixo}`,
    inicio: `s.posicao_primeira_etapa${sufixo}`,
  }
}

function ordenacao(f: FiltrosRanking): string {
  const k = colunas(f.cota)
  const p = k.posicao
  const ganho = (ref: string) => ({
    desc: `(${ref} - ${p}) IS NULL, (${ref} - ${p}) DESC, ${p}`,
    asc: `(${ref} - ${p}) IS NULL, (${ref} - ${p}) ASC, ${p}`,
  })
  const ordens: Record<FiltrosRanking["ordem"], { asc: string; desc: string }> = {
    posicao: { asc: `${p} IS NULL, ${p} ASC, s.nota_total DESC`, desc: `${p} IS NULL, ${p} DESC` },
    nota: { desc: `s.nota_total IS NULL, s.nota_total DESC, ${p}`, asc: `s.nota_total IS NULL, s.nota_total ASC, ${p} DESC` },
    evolucao: ganho(k.anterior),
    objetiva: { desc: `s.nota_objetiva IS NULL, s.nota_objetiva DESC, ${p}`, asc: `s.nota_objetiva IS NULL, s.nota_objetiva ASC, ${p}` },
    discursiva: { desc: `s.nota_discursiva IS NULL, s.nota_discursiva DESC, ${p}`, asc: `s.nota_discursiva IS NULL, s.nota_discursiva ASC, ${p}` },
    etapa: ganho(k.etapa),
    inicio: ganho(k.inicio),
    redacao: ganho(k.objetiva),
  }
  // Desempate final estável (mesma ordem em todas as páginas).
  return `${ordens[f.ordem][f.direcao]}, s.candidato_id`
}

function where(versaoId: string, f: FiltrosRanking) {
  const conds = ["s.versao_id = ?"]
  const params: unknown[] = [versaoId]
  const pos = colunas(f.cota).posicao
  if (f.cota) {
    // Quem concorre na cota tem posição nela; quem está fora da concorrência (eliminado, ausente…)
    // aparece pela marcação de modalidade do cadastro, sem posição.
    conds.push(`(${pos} IS NOT NULL OR (s.posicao IS NULL AND (';' || c.modalidades || ';') LIKE ?))`)
    params.push(`%;${f.cota};%`)
  }
  if (f.busca) {
    const termo = normalizarNome(f.busca).replace(/[\\%_]/g, (m) => `\\${m}`)
    if (termo) {
      conds.push("c.nome_normalizado LIKE ? ESCAPE '\\'")
      params.push(`%${termo}%`)
    }
  }
  if (f.situacao?.length) {
    conds.push(`s.situacao IN (${f.situacao.map(() => "?").join(",")})`)
    params.push(...f.situacao)
  }
  if (f.notaMin !== undefined) conds.push("s.nota_total >= ?"), params.push(f.notaMin)
  if (f.notaMax !== undefined) conds.push("s.nota_total <= ?"), params.push(f.notaMax)
  if (f.posMin !== undefined) conds.push(`${pos} >= ?`), params.push(f.posMin)
  if (f.posMax !== undefined) conds.push(`${pos} <= ?`), params.push(f.posMax)
  return { sql: conds.join(" AND "), params }
}

export interface LinhaRanking {
  /** Posição na lista exibida: geral ou, no ranking por cota, dentro da cota. */
  posicao: number | null
  /** Posição na classificação geral (igual a `posicao` fora do ranking por cota). */
  posicaoGeral: number | null
  posicaoAnterior: number | null
  /** Classificação publicada pela banca (na lista de PcD, a numeração própria dessa lista). */
  posicaoOficial: number | null
  evolucao: number | null
  /** Posição considerando só a prova objetiva (mesmo grupo de classificados). */
  posicaoObjetiva: number | null
  /** Posições ganhas (+) ou perdidas (−) com a discursiva: posicaoObjetiva − posicao. */
  ganhoRedacao: number | null
  /** Posições ganhas (+) ou perdidas (−) desde a última lista da etapa anterior. */
  variacaoEtapa: number | null
  /** Posições ganhas (+) ou perdidas (−) desde a última lista da primeira etapa. */
  variacaoInicio: number | null
  nome: string
  inscricao: string // sempre mascarada
  notaObjetiva: number | null
  notaDiscursiva: number | null
  notaTotal: number | null
  situacao: Situacao
  zona: "imediatas" | "reserva" | "demais" | "fora"
  zonaModalidade: string | null
  modalidades: string[]
  empatePendente: boolean
  propria: boolean
}

type LinhaComId = LinhaRanking & { _id: string }

function nomeExibido(ctx: Contexto, nome: string, inscricao: string, anonimizado: boolean) {
  if (anonimizado || !ctx.exibirNomes) return `Candidato ${mascararInscricao(inscricao)}`
  return nome
}

export async function ranking(env: Env, concursoId: string, f: FiltrosRanking, candidatoId: string | null) {
  const ctx = await contexto(env, concursoId)
  const cargo = cargoPorSlug(ctx, f.cargo)
  const versao = cargo.versaoAtiva
  if (!versao) return { linhas: [], total: 0, pagina: 1, porPagina: f.porPagina, versao: null, cortes: null, comparaRedacao: false, comparaEtapa: false, comparaInicio: false, cota: f.cota ?? null }

  // Cache compartilhado por versão + filtros. Só é consultado DEPOIS da validação da sessão
  // (middleware), e a marcação da linha própria é feita após a leitura do cache.
  const chave = new Request(`https://cache.radar.internal/ranking/${ctx.versaoDados}/${versao.id}?${new URLSearchParams(serializar(f))}`)
  const cache = typeof caches !== "undefined" ? caches.default : null
  let corpo: { linhas: LinhaComId[]; total: number; comparaRedacao: boolean; comparaEtapa: boolean; comparaInicio: boolean } | null = null
  const hit = await cache?.match(chave)
  if (hit) corpo = await hit.json()

  if (!corpo) {
    const w = where(versao.id, f)
    const k = colunas(f.cota)
    const oficial = f.cota === "pcd" ? "s.posicao_oficial_pcd" : f.cota ? "NULL" : "s.posicao_oficial"
    const offset = (f.pagina - 1) * f.porPagina
    // Colunas fixas (sem entrada do usuário): `colunas` só monta nomes a partir do enum validado.
    const existe = (coluna: string) => `EXISTS (SELECT 1 FROM snapshots_classificacao s WHERE s.versao_id = ?1 AND ${coluna} IS NOT NULL)`
    const [total, redacao, linhas] = await env.DB.batch([
      env.DB.prepare(`SELECT count(*) AS n FROM snapshots_classificacao s JOIN candidatos c ON c.id = s.candidato_id WHERE ${w.sql}`).bind(...w.params),
      env.DB.prepare(`SELECT ${existe(k.objetiva)} AS r, ${existe(k.etapa)} AS e, ${existe(k.inicio)} AS i`).bind(versao.id),
      env.DB.prepare(
        `SELECT s.candidato_id, ${k.posicao} AS posicao, s.posicao AS posicao_geral, ${k.anterior} AS posicao_anterior, ${k.objetiva} AS posicao_objetiva,
                ${k.etapa} AS posicao_etapa_anterior, ${k.inicio} AS posicao_primeira_etapa, ${oficial} AS posicao_oficial,
                s.nota_objetiva, s.nota_discursiva, s.nota_total, s.situacao, s.zona,
                s.zona_modalidade, s.empate_pendente, c.nome, c.inscricao, c.modalidades, c.anonimizado
           FROM snapshots_classificacao s JOIN candidatos c ON c.id = s.candidato_id
          WHERE ${w.sql} ORDER BY ${ordenacao(f)} LIMIT ? OFFSET ?`,
      ).bind(...w.params, f.porPagina, offset),
    ])
    corpo = {
      total: (total!.results[0] as { n: number }).n,
      comparaRedacao: (redacao!.results[0] as { r: number }).r === 1,
      comparaEtapa: (redacao!.results[0] as { e: number }).e === 1,
      comparaInicio: (redacao!.results[0] as { i: number }).i === 1,
      linhas: (linhas!.results as Record<string, unknown>[]).map((r) => ({
        _id: r.candidato_id as string,
        posicao: r.posicao as number | null,
        posicaoGeral: r.posicao_geral as number | null,
        posicaoAnterior: r.posicao_anterior as number | null,
        posicaoOficial: r.posicao_oficial as number | null,
        evolucao: r.posicao !== null && r.posicao_anterior !== null ? (r.posicao_anterior as number) - (r.posicao as number) : null,
        posicaoObjetiva: r.posicao_objetiva as number | null,
        ganhoRedacao: r.posicao !== null && r.posicao_objetiva !== null ? (r.posicao_objetiva as number) - (r.posicao as number) : null,
        variacaoEtapa: r.posicao !== null && r.posicao_etapa_anterior !== null ? (r.posicao_etapa_anterior as number) - (r.posicao as number) : null,
        variacaoInicio: r.posicao !== null && r.posicao_primeira_etapa !== null ? (r.posicao_primeira_etapa as number) - (r.posicao as number) : null,
        nome: nomeExibido(ctx, r.nome as string, r.inscricao as string, r.anonimizado === 1),
        inscricao: mascararInscricao(r.inscricao as string),
        notaObjetiva: r.nota_objetiva as number | null,
        notaDiscursiva: r.nota_discursiva as number | null,
        notaTotal: r.nota_total as number | null,
        situacao: r.situacao as Situacao,
        zona: r.zona as LinhaRanking["zona"],
        zonaModalidade: r.zona_modalidade as string | null,
        modalidades: String(r.modalidades).split(";"),
        empatePendente: r.empate_pendente === 1,
        propria: false,
      })),
    }
    if (cache) {
      await cache.put(chave, new Response(JSON.stringify(corpo), { headers: { "Cache-Control": "max-age=3600", "Content-Type": "application/json" } }))
    }
  }

  return {
    linhas: corpo.linhas.map(({ _id, ...l }) => ({ ...l, propria: candidatoId !== null && _id === candidatoId })),
    total: corpo.total,
    comparaRedacao: corpo.comparaRedacao ?? false,
    comparaEtapa: corpo.comparaEtapa ?? false,
    comparaInicio: corpo.comparaInicio ?? false,
    pagina: f.pagina,
    porPagina: f.porPagina,
    cota: f.cota ?? null,
    versao: { numero: versao.numero, descricao: versao.descricao, publicadaEm: versao.publicadaEm },
    regras: cargo.regras ? { vagas: cargo.regras.vagas, cadastroReserva: cargo.regras.cadastroReserva } : null,
  }
}

function serializar(f: FiltrosRanking): Record<string, string> {
  const o: Record<string, string> = {}
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== "") o[k] = Array.isArray(v) ? v.join(",") : String(v)
  return o
}

/** Página em que o candidato aparece com os filtros/ordem informados. */
export async function minhaPagina(env: Env, concursoId: string, f: FiltrosRanking, candidatoId: string): Promise<{ pagina: number; linha: number } | null> {
  const ctx = await contexto(env, concursoId)
  const cargo = cargoPorSlug(ctx, f.cargo)
  if (!cargo.versaoAtiva) return null
  const w = where(cargo.versaoAtiva.id, f)
  const r = await env.DB.prepare(
    `SELECT rn FROM (SELECT s.candidato_id, ROW_NUMBER() OVER (ORDER BY ${ordenacao(f)}) AS rn
                       FROM snapshots_classificacao s JOIN candidatos c ON c.id = s.candidato_id WHERE ${w.sql})
      WHERE candidato_id = ?`,
  )
    .bind(...w.params, candidatoId)
    .first<{ rn: number }>()
  if (!r) return null
  return { pagina: Math.ceil(r.rn / f.porPagina), linha: r.rn }
}

async function estatisticasVersao(env: Env, versaoId: string): Promise<DadosEstatisticos | null> {
  const r = await env.DB.prepare("SELECT dados FROM snapshots_estatisticas WHERE versao_id = ?").bind(versaoId).first<{ dados: string }>()
  return r ? (JSON.parse(r.dados) as DadosEstatisticos) : null
}

async function historicoEstatisticas(env: Env, cargoId: string) {
  const r = await env.DB.prepare(
    `SELECT v.id, v.numero, v.descricao, v.publicada_em, v.tipo_resultado, v.ativa, e.dados
       FROM versoes_ranking v JOIN snapshots_estatisticas e ON e.versao_id = v.id
      WHERE v.cargo_id = ? ORDER BY v.numero`,
  )
    .bind(cargoId)
    .all<{ id: string; numero: number; descricao: string; publicada_em: string; tipo_resultado: string | null; ativa: number; dados: string }>()
  return r.results.map((x) => ({ ...x, dados: JSON.parse(x.dados) as DadosEstatisticos }))
}

/** Versões de um cargo até a ativa (inclusive). Versões posteriores a uma restauração não contam. */
function ateAtiva<T extends { ativa: number; numero: number }>(lista: T[], ativaNumero: number | undefined): T[] {
  return ativaNumero === undefined ? lista : lista.filter((v) => v.numero <= ativaNumero)
}

async function etapasDoCargo(env: Env, ctx: Contexto, cargo: CargoCtx) {
  const r = await env.DB.prepare(
    `SELECT e.id, e.tipo, e.nome, e.descricao, e.ordem, e.cargos, e.data_inicio, e.data_fim, e.data_resultado_prevista, e.status,
            p.id AS pub_id, p.titulo AS pub_titulo, p.url AS pub_url, p.data AS pub_data
       FROM etapas e LEFT JOIN publicacoes p ON p.id = e.publicacao_id
      WHERE e.concurso_id = ? ORDER BY e.ordem`,
  )
    .bind(ctx.concurso.id)
    .all<Record<string, string | number | null>>()
  return r.results
    .filter((e) => String(e.cargos).split(";").includes(cargo.slug))
    .map((e) => ({
      id: e.id as string,
      tipo: e.tipo as string,
      nome: e.nome as string,
      descricao: (e.descricao as string | null) ?? "",
      ordem: e.ordem as number,
      dataInicio: e.data_inicio as string | null,
      dataFim: e.data_fim as string | null,
      dataResultadoPrevista: e.data_resultado_prevista as string | null,
      status: e.status as string,
      publicacao: e.pub_id ? { id: e.pub_id as string, titulo: e.pub_titulo as string, url: e.pub_url as string | null, data: e.pub_data as string } : null,
    }))
}

export type EtapaDTO = Awaited<ReturnType<typeof etapasDoCargo>>[number]

/** Etapa atual = primeira em andamento; senão, a primeira aguardando/reagendada/suspensa. */
export function etapaAtualEProxima(etapas: EtapaDTO[]) {
  const atual = etapas.find((e) => e.status === "em_andamento") ?? etapas.find((e) => e.status !== "concluida") ?? null
  const idx = atual ? etapas.indexOf(atual) : -1
  const proxima = atual && atual.status !== "em_andamento" ? atual : (etapas.slice(idx + 1).find((e) => e.status !== "concluida") ?? null)
  return { atual, proxima }
}

export async function cronograma(env: Env, concursoId: string, cargoSlug: CargoSlug) {
  const ctx = await contexto(env, concursoId)
  const cargo = cargoPorSlug(ctx, cargoSlug)
  const etapas = await etapasDoCargo(env, ctx, cargo)
  const { atual, proxima } = etapaAtualEProxima(etapas)
  return { etapas, atualId: atual?.id ?? null, proximaId: proxima?.id ?? null }
}

export async function painel(env: Env, concursoId: string, candidatoId: string) {
  const ctx = await contexto(env, concursoId)
  const cand = await env.DB.prepare("SELECT id, cargo_id, nome, inscricao, modalidades, situacao, anonimizado FROM candidatos WHERE id = ?")
    .bind(candidatoId)
    .first<{ id: string; cargo_id: string; nome: string; inscricao: string; modalidades: string; situacao: Situacao; anonimizado: number }>()
  if (!cand) throw naoEncontrado()
  const cargo = cargoPorId(ctx, cand.cargo_id)
  const ativa = cargo.versaoAtiva

  const historico = ateAtiva(
    (
      await env.DB.prepare(
        `SELECT v.numero, v.descricao, v.publicada_em, v.tipo_resultado, v.ativa, s.posicao, s.posicao_anterior, s.posicao_oficial, s.nota_objetiva, s.nota_discursiva,
                s.nota_total, s.situacao, s.zona, s.zona_modalidade, s.empate_pendente, s.distancia_imediatas, s.distancia_reserva, s.posicao_negros, s.posicao_pcd
           FROM snapshots_classificacao s JOIN versoes_ranking v ON v.id = s.versao_id
          WHERE s.candidato_id = ? ORDER BY v.numero`,
      )
        .bind(candidatoId)
        .all<Record<string, number | string | null>>()
    ).results as (Record<string, number | string | null> & { ativa: number; numero: number })[],
    ativa?.numero,
  )
  const atual = historico.at(-1) ?? null
  const inicial = historico.find((h) => h.posicao !== null) ?? null
  const stats = ativa ? await estatisticasVersao(env, ativa.id) : null
  const classificados = stats?.notasTotal.n ?? null
  const etapas = await etapasDoCargo(env, ctx, cargo)
  const { atual: etapaAtual, proxima } = etapaAtualEProxima(etapas)

  const posAtual = (atual?.posicao as number | null) ?? null
  const posInicial = (inicial?.posicao as number | null) ?? null
  return {
    candidato: {
      nome: cand.anonimizado ? `Candidato ${mascararInscricao(cand.inscricao)}` : cand.nome,
      inscricaoMascarada: mascararInscricao(cand.inscricao),
      cargo: cargo.slug,
      cargoNome: CARGO_LABEL[cargo.slug],
      modalidades: cand.modalidades.split(";"),
      situacao: (atual?.situacao as Situacao | undefined) ?? cand.situacao,
    },
    etapaAtual: etapaAtual ? { nome: etapaAtual.nome, status: etapaAtual.status } : null,
    proximaEtapa: proxima,
    classificacao: atual
      ? {
          atual: posAtual,
          inicial: posInicial,
          oficial: atual.posicao_oficial as number | null,
          conquistadas: posAtual !== null && posInicial !== null ? posInicial - posAtual : null,
          ultimaVariacao: posAtual !== null && atual.posicao_anterior !== null ? (atual.posicao_anterior as number) - posAtual : null,
          empatePendente: atual.empate_pendente === 1,
          zona: atual.zona as string,
          zonaModalidade: atual.zona_modalidade as string | null,
          posicaoNegros: atual.posicao_negros as number | null,
          posicaoPcd: atual.posicao_pcd as number | null,
          distanciaImediatas: atual.distancia_imediatas as number | null,
          distanciaReserva: atual.distancia_reserva as number | null,
          classificados,
          superados: posAtual !== null && classificados ? { numerador: classificados - posAtual, denominador: classificados - 1 } : null,
        }
      : null,
    notas: atual
      ? { objetiva: atual.nota_objetiva as number | null, discursiva: atual.nota_discursiva as number | null, total: atual.nota_total as number | null }
      : null,
    evolucao: historico.map((h) => ({
      numero: h.numero,
      descricao: h.descricao as string,
      publicadaEm: h.publicada_em as string,
      posicao: h.posicao as number | null,
    })),
    vagas: cargo.regras ? { vagas: cargo.regras.vagas, cadastroReserva: cargo.regras.cadastroReserva } : null,
    ultimaAtualizacao: ativa?.publicadaEm ?? null,
    fonte: stats?.fonte ?? null,
  }
}

export async function evolucao(env: Env, concursoId: string, candidatoId: string) {
  const ctx = await contexto(env, concursoId)
  const cand = await env.DB.prepare("SELECT cargo_id FROM candidatos WHERE id = ?").bind(candidatoId).first<{ cargo_id: string }>()
  if (!cand) throw naoEncontrado()
  const cargo = cargoPorId(ctx, cand.cargo_id)
  const [snaps, hist] = await Promise.all([
    env.DB.prepare(
      `SELECT v.id AS versao_id, v.numero, v.descricao, v.publicada_em, v.tipo_resultado, v.ativa, p.id AS pub_id, p.titulo AS pub_titulo, p.url AS pub_url, p.data AS pub_data,
              et.nome AS etapa_nome, s.posicao, s.posicao_anterior, s.nota_total, s.nota_objetiva, s.nota_discursiva, s.situacao, s.zona, s.distancia_imediatas, s.distancia_reserva, s.empate_pendente
         FROM snapshots_classificacao s
         JOIN versoes_ranking v ON v.id = s.versao_id
         LEFT JOIN publicacoes p ON p.id = v.publicacao_id
         LEFT JOIN etapas et ON et.id = v.etapa_id
        WHERE s.candidato_id = ? ORDER BY v.numero`,
    )
      .bind(candidatoId)
      .all<Record<string, string | number | null>>(),
    historicoEstatisticas(env, cargo.id),
  ])
  const ativaNum = cargo.versaoAtiva?.numero
  const pontos = ateAtiva(snaps.results as (Record<string, string | number | null> & { ativa: number; numero: number })[], ativaNum).map((s) => {
    const st = hist.find((h) => h.id === s.versao_id)?.dados
    return {
      versaoId: s.versao_id as string,
      numero: s.numero,
      descricao: s.descricao as string,
      etapa: s.etapa_nome as string | null,
      tipoResultado: s.tipo_resultado as string | null,
      publicadaEm: s.publicada_em as string,
      publicacao: s.pub_id ? { id: s.pub_id as string, titulo: s.pub_titulo as string, url: s.pub_url as string | null, data: s.pub_data as string } : null,
      posicao: s.posicao as number | null,
      variacao: s.posicao !== null && s.posicao_anterior !== null ? (s.posicao_anterior as number) - (s.posicao as number) : null,
      notaTotal: s.nota_total as number | null,
      notaObjetiva: s.nota_objetiva as number | null,
      notaDiscursiva: s.nota_discursiva as number | null,
      situacao: s.situacao as Situacao,
      zona: s.zona as string,
      empatePendente: s.empate_pendente === 1,
      distanciaImediatas: s.distancia_imediatas as number | null,
      distanciaReserva: s.distancia_reserva as number | null,
      corteImediatas: st?.cortes.find((c) => c.modalidade === "ampla")?.imediatas ?? null,
      corteReserva: st?.cortes.find((c) => c.modalidade === "ampla")?.reserva ?? null,
      classificados: st?.notasTotal.n ?? null,
    }
  })
  const comPos = pontos.filter((p) => p.posicao !== null)
  return {
    pontos,
    resumo: {
      inicial: comPos[0]?.posicao ?? null,
      atual: pontos.at(-1)?.posicao ?? null,
      melhor: comPos.length ? Math.min(...comPos.map((p) => p.posicao!)) : null,
      conquistadas: comPos.length && pontos.at(-1)?.posicao != null ? comPos[0]!.posicao! - pontos.at(-1)!.posicao! : null,
    },
  }
}

export async function estatisticas(env: Env, concursoId: string, cargoSlug: CargoSlug) {
  const ctx = await contexto(env, concursoId)
  const cargo = cargoPorSlug(ctx, cargoSlug)
  const hist = ateAtiva(await historicoEstatisticas(env, cargo.id), cargo.versaoAtiva?.numero)
  const atual = hist.at(-1)?.dados ?? null

  // Eliminação por etapa: usa o resultado definitivo de cada etapa quando existir; senão o provisório.
  const porEtapa = new Map<string, DadosEstatisticos["etapa"] & { versao: number; publicadaEm: string; fonte: DadosEstatisticos["fonte"] }>()
  for (const h of hist) {
    const e = h.dados.etapa
    if (!e.etapaId) continue
    const anterior = porEtapa.get(e.etapaId)
    // Agregamos os eventos de todas as publicações da etapa (provisória + definitiva).
    if (!anterior) porEtapa.set(e.etapaId, { ...e, versao: h.numero, publicadaEm: h.publicada_em, fonte: h.dados.fonte })
    else
      porEtapa.set(e.etapaId, {
        ...anterior,
        tipoResultado: e.tipoResultado,
        avaliados: Math.max(anterior.avaliados, e.avaliados),
        eliminados: anterior.eliminados + e.eliminados,
        ausentes: anterior.ausentes + e.ausentes,
        desistentes: anterior.desistentes + e.desistentes,
        reintegrados: anterior.reintegrados + e.reintegrados,
        naoLocalizados: e.naoLocalizados,
        pendentes: e.pendentes,
        aprovados: 0,
        versao: h.numero,
        publicadaEm: h.publicada_em,
        fonte: h.dados.fonte,
      })
  }
  const etapas = [...porEtapa.values()].map((e) => {
    const saidasLiquidas = Math.max(0, e.eliminados + e.ausentes + e.desistentes - e.reintegrados)
    return { ...e, saidasLiquidas, aprovados: Math.max(0, e.avaliados - saidasLiquidas - e.pendentes) }
  })

  return {
    cargo: cargo.slug,
    atual,
    historico: hist.map((h) => ({
      numero: h.numero,
      descricao: h.descricao,
      publicadaEm: h.publicada_em,
      tipoResultado: h.tipo_resultado,
      concorrendo: h.dados.concorrendo,
      porSituacao: h.dados.porSituacao,
      cortes: h.dados.cortes,
      etapa: h.dados.etapa.etapaNome,
    })),
    etapas,
    regras: cargo.regras ? { vagas: cargo.regras.vagas, cadastroReserva: cargo.regras.cadastroReserva } : null,
  }
}

export async function publicacoes(env: Env, concursoId: string, f: { busca?: string; categoria?: string; etapa?: string; de?: string; ate?: string; cargo?: CargoSlug }) {
  const ctx = await contexto(env, concursoId)
  const conds = ["p.concurso_id = ?"]
  const params: unknown[] = [ctx.concurso.id]
  if (f.busca) {
    conds.push("(p.titulo LIKE ? ESCAPE '\\' OR p.numero LIKE ? ESCAPE '\\' OR p.descricao LIKE ? ESCAPE '\\')")
    const t = `%${f.busca.replace(/[\\%_]/g, (m) => `\\${m}`)}%`
    params.push(t, t, t)
  }
  if (f.categoria) conds.push("p.categoria = ?"), params.push(f.categoria)
  if (f.etapa) conds.push("p.etapa_id = ?"), params.push(f.etapa)
  if (f.de) conds.push("p.data >= ?"), params.push(f.de)
  if (f.ate) conds.push("p.data <= ?"), params.push(f.ate)
  if (f.cargo) conds.push("(';' || p.cargos || ';') LIKE ?"), params.push(`%;${f.cargo};%`)
  const r = await env.DB.prepare(
    `SELECT p.id, p.titulo, p.numero, p.data, p.categoria, p.cargos, p.descricao, p.url, p.arquivo_key, e.id AS etapa_id, e.nome AS etapa_nome
       FROM publicacoes p LEFT JOIN etapas e ON e.id = p.etapa_id
      WHERE ${conds.join(" AND ")} ORDER BY p.data DESC, p.criado_em DESC LIMIT 500`,
  )
    .bind(...params)
    .all<Record<string, string | null>>()
  const etapas = await env.DB.prepare("SELECT id, nome FROM etapas WHERE concurso_id = ? ORDER BY ordem").bind(ctx.concurso.id).all<{ id: string; nome: string }>()
  return {
    publicacoes: r.results.map((p) => ({
      id: p.id!,
      titulo: p.titulo!,
      numero: p.numero,
      data: p.data!,
      categoria: p.categoria!,
      cargos: p.cargos!.split(";"),
      descricao: p.descricao,
      url: p.url,
      temArquivo: Boolean(p.arquivo_key),
      etapa: p.etapa_id ? { id: p.etapa_id, nome: p.etapa_nome! } : null,
    })),
    etapas: etapas.results,
  }
}

/** Compara dois snapshots históricos do ranking (para o candidato e no agregado). */
export async function compararVersoes(env: Env, concursoId: string, candidatoId: string, a: number, b: number) {
  const ctx = await contexto(env, concursoId)
  const cand = await env.DB.prepare("SELECT cargo_id FROM candidatos WHERE id = ?").bind(candidatoId).first<{ cargo_id: string }>()
  if (!cand) throw naoEncontrado()
  const cargo = cargoPorId(ctx, cand.cargo_id)
  const hist = await historicoEstatisticas(env, cargo.id)
  const va = hist.find((h) => h.numero === a)
  const vb = hist.find((h) => h.numero === b)
  if (!va || !vb) throw naoEncontrado("Versão do ranking não encontrada.")
  const snaps = await env.DB.prepare(
    "SELECT versao_id, posicao, nota_total, situacao, zona, distancia_imediatas, distancia_reserva FROM snapshots_classificacao WHERE candidato_id = ? AND versao_id IN (?, ?)",
  )
    .bind(candidatoId, va.id, vb.id)
    .all<Record<string, string | number | null>>()
  // Movimentação agregada: quantos candidatos subiram, desceram ou saíram entre as versões.
  const mov = await env.DB.prepare(
    `SELECT sum(CASE WHEN x.posicao < y.posicao THEN 1 ELSE 0 END) AS subiram,
            sum(CASE WHEN x.posicao > y.posicao THEN 1 ELSE 0 END) AS desceram,
            sum(CASE WHEN x.posicao = y.posicao THEN 1 ELSE 0 END) AS mantiveram,
            sum(CASE WHEN x.posicao IS NULL AND y.posicao IS NOT NULL THEN 1 ELSE 0 END) AS sairam,
            sum(CASE WHEN x.posicao IS NOT NULL AND y.posicao IS NULL THEN 1 ELSE 0 END) AS entraram
       FROM snapshots_classificacao x JOIN snapshots_classificacao y ON y.candidato_id = x.candidato_id AND y.versao_id = ?
      WHERE x.versao_id = ?`,
  )
    .bind(va.id, vb.id)
    .first<Record<string, number | null>>()
  const pick = (id: string) => snaps.results.find((s) => s.versao_id === id) ?? null
  const resumo = (h: (typeof hist)[number]) => ({
    numero: h.numero,
    descricao: h.descricao,
    publicadaEm: h.publicada_em,
    concorrendo: h.dados.concorrendo,
    corteImediatas: h.dados.cortes.find((c) => c.modalidade === "ampla")?.imediatas ?? null,
    corteReserva: h.dados.cortes.find((c) => c.modalidade === "ampla")?.reserva ?? null,
    media: h.dados.notasTotal.media,
    candidato: pick(h.id),
  })
  return { a: resumo(va), b: resumo(vb), movimentacao: mov }
}

export async function listaVersoes(env: Env, concursoId: string, candidatoId: string) {
  const ctx = await contexto(env, concursoId)
  const cand = await env.DB.prepare("SELECT cargo_id FROM candidatos WHERE id = ?").bind(candidatoId).first<{ cargo_id: string }>()
  if (!cand) throw naoEncontrado()
  const cargo = cargoPorId(ctx, cand.cargo_id)
  const r = await env.DB.prepare("SELECT numero, descricao, publicada_em FROM versoes_ranking WHERE cargo_id = ? AND numero <= ? ORDER BY numero")
    .bind(cargo.id, cargo.versaoAtiva?.numero ?? 0)
    .all<{ numero: number; descricao: string; publicada_em: string }>()
  return r.results
}

/**
 * Visão geral do concurso da sessão: dados do edital (vagas, inscritos, provas, regras e
 * cronograma previsto) e situação dos resultados por cargo. Disponível também para visitantes
 * e antes de qualquer resultado importado: o que não foi publicado vem como null.
 */
export async function visaoGeral(env: Env, concursoId: string) {
  const ctx = await contexto(env, concursoId)
  const pubs = await env.DB.prepare("SELECT id, titulo, url, data FROM publicacoes WHERE concurso_id = ?")
    .bind(ctx.concurso.id)
    .all<{ id: string; titulo: string; url: string | null; data: string }>()
  const cargos = await Promise.all(
    ctx.cargos.map(async (cargo) => {
      const etapas = await etapasDoCargo(env, ctx, cargo)
      const { atual, proxima } = etapaAtualEProxima(etapas)
      const stats = cargo.versaoAtiva ? await estatisticasVersao(env, cargo.versaoAtiva.id) : null
      return {
        slug: cargo.slug,
        nome: cargo.nome,
        vagas: cargo.regras ? { vagas: cargo.regras.vagas, cadastroReserva: cargo.regras.cadastroReserva } : null,
        versaoAtiva: cargo.versaoAtiva ? { numero: cargo.versaoAtiva.numero, descricao: cargo.versaoAtiva.descricao, publicadaEm: cargo.versaoAtiva.publicadaEm } : null,
        concorrendo: stats?.concorrendo ?? null,
        etapaAtual: atual ? { nome: atual.nome, status: atual.status, dataResultadoPrevista: atual.dataResultadoPrevista } : null,
        proximaEtapa: proxima ? { nome: proxima.nome, dataInicio: proxima.dataInicio } : null,
      }
    }),
  )
  return {
    concurso: {
      slug: ctx.concurso.slug,
      nome: ctx.concurso.nome,
      orgao: ctx.concurso.orgao,
      banca: ctx.concurso.banca,
      ambiente: ctx.concurso.ambiente,
    },
    info: ctx.concurso.info,
    temResultados: ctx.cargos.some((c) => c.versaoAtiva !== null),
    cargos,
    publicacoes: Object.fromEntries(pubs.results.map((p) => [p.id, p])),
  }
}
