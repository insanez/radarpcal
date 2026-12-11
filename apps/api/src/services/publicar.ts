/**
 * Monta as instruções SQL de uma publicação de versão do ranking.
 *
 * Função pura (sem dependências do Worker): usada pela API — que executa tudo em um único
 * `D1.batch` (transação atômica) — e pelo script de seed, que serializa em um arquivo .sql.
 *
 * Passos: validar → nova versão → classificar → estatísticas → notas de corte → snapshots
 *         → atualizar estado atual → ativar a nova versão → invalidar caches (versao_dados).
 */
import {
  calcularPosicoesSoObjetiva,
  estaConcorrendo,
  normalizarNome,
  processarVersao,
  type EstadoCandidato,
  type EstatisticasVersao,
  type PreviaImportacao,
  type RegrasClassificacao,
} from "@radar/shared"

export interface Stmt {
  sql: string
  params: unknown[]
}

export interface ResumoEtapa {
  etapaId: string | null
  etapaNome: string | null
  etapaTipo: string | null
  tipoResultado: string | null
  convocados: number
  avaliados: number
  aprovados: number
  eliminados: number
  ausentes: number
  desistentes: number
  reintegrados: number
  naoLocalizados: number
  pendentes: number
}

export interface DadosEstatisticos extends EstatisticasVersao {
  versao: { id: string; numero: number; descricao: string; publicadaEm: string }
  fonte: { titulo: string; url: string | null; data: string | null } | null
  etapa: ResumoEtapa
}

/** Posições de um candidato em uma versão: geral e dentro de cada lista reservada (cota). */
export interface PosicoesCandidato {
  geral: number | null
  negros: number | null
  pcd: number | null
}
export type PosicoesVersao = Map<string, PosicoesCandidato>

export interface EntradaPublicacao {
  concursoId: string
  cargoId: string
  versaoId: string
  numero: number
  descricao: string
  publicadaEm: string
  criadoPor: string
  importacaoId: string | null
  publicacao: { id: string; titulo: string; url: string | null; data: string } | null
  etapa: { id: string; nome: string; tipo: string } | null
  tipoResultado: "provisorio" | "definitivo" | null
  regras: RegrasClassificacao
  estadoAnterior: EstadoCandidato[]
  novoEstado: EstadoCandidato[]
  previa: PreviaImportacao | null
  /** Posições da versão ativa anterior, para calcular a evolução. */
  posicoesAnteriores: PosicoesVersao
  /**
   * Posições nas listas de referência por etapa (ver `versoesDeReferencia`): última lista da
   * etapa anterior e da primeira etapa. null/ausente = sem referência (variação não exibida).
   */
  posicoesReferencia?: { etapaAnterior: PosicoesVersao | null; primeiraEtapa: PosicoesVersao | null }
  versaoDadosNova: number
}

const CHUNK = 200

function chunks<T>(arr: T[], n = CHUNK): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

export function resumoEtapa(e: EntradaPublicacao): ResumoEtapa {
  const p = e.previa
  const convocados = e.estadoAnterior.length === 0 ? e.novoEstado.length : e.estadoAnterior.filter((c) => estaConcorrendo(c.situacao)).length
  const sit = (s: string) => (p ? p.outrasSituacoes.filter((x) => x.depois.situacao === s).length : 0)
  const avaliados = p ? p.novos.length + p.existentes : 0
  const eliminados = p?.eliminacoes.length ?? 0
  const ausentes = sit("ausente")
  const desistentes = sit("desistente")
  return {
    etapaId: e.etapa?.id ?? null,
    etapaNome: e.etapa?.nome ?? null,
    etapaTipo: e.etapa?.tipo ?? null,
    tipoResultado: e.tipoResultado,
    convocados,
    avaliados,
    aprovados: Math.max(0, avaliados - eliminados - ausentes - desistentes - sit("pendente")),
    eliminados,
    ausentes,
    desistentes,
    reintegrados: p?.reintegracoes.length ?? 0,
    naoLocalizados: p?.naoLocalizados.length ?? 0,
    pendentes: p ? p.pendentesRevisao.length : 0,
  }
}

export function montarPublicacao(e: EntradaPublicacao): { stmts: Stmt[]; estatisticas: DadosEstatisticos; classificacoesAlteradas: number } {
  const { classificacao, estatisticas } = processarVersao(e.novoEstado, e.regras)
  const stmts: Stmt[] = []
  const anteriorPorId = new Map(e.estadoAnterior.map((c) => [c.id, c]))

  // 1. Candidatos novos e alterados (estado atual = versão ativa).
  const novos = e.novoEstado.filter((c) => !anteriorPorId.has(c.id))
  for (const lote of chunks(novos)) {
    stmts.push({
      sql: `INSERT INTO candidatos (id, concurso_id, cargo_id, inscricao, nome, nome_normalizado, modalidades, situacao, nota_objetiva, nota_discursiva, classificacao_oficial, classificacao_oficial_pcd, sub_judice)
            SELECT j.value->>'id', ?, ?, j.value->>'inscricao', j.value->>'nome', j.value->>'nn', j.value->>'mod', j.value->>'sit', j.value->>'obj', j.value->>'disc', j.value->>'of', j.value->>'ofp', j.value->>'sj'
              FROM json_each(?) j`,
      params: [
        e.concursoId,
        e.cargoId,
        JSON.stringify(
          lote.map((c) => ({
            id: c.id,
            inscricao: c.inscricao,
            nome: c.nome,
            nn: normalizarNome(c.nome),
            mod: c.modalidades.join(";"),
            sit: c.situacao,
            obj: c.notaObjetiva,
            disc: c.notaDiscursiva,
            of: c.classificacaoOficial,
            ofp: c.classificacaoOficialPcd,
            sj: c.subJudice ? 1 : 0,
          })),
        ),
      ],
    })
  }
  const alterados = e.novoEstado.filter((c) => {
    const a = anteriorPorId.get(c.id)
    return (
      a &&
      (a.situacao !== c.situacao ||
        a.notaObjetiva !== c.notaObjetiva ||
        a.notaDiscursiva !== c.notaDiscursiva ||
        a.classificacaoOficial !== c.classificacaoOficial ||
        a.classificacaoOficialPcd !== c.classificacaoOficialPcd ||
        a.subJudice !== c.subJudice ||
        a.modalidades.join(";") !== c.modalidades.join(";"))
    )
  })
  for (const lote of chunks(alterados)) {
    stmts.push({
      sql: `UPDATE candidatos SET situacao = j.sit, nota_objetiva = j.obj, nota_discursiva = j.disc, classificacao_oficial = j.oficial, modalidades = j.mods,
                    classificacao_oficial_pcd = j.oficial_pcd, sub_judice = j.sj,
                    atualizado_em = ?
              FROM (SELECT value->>'id' AS id, value->>'sit' AS sit, value->>'obj' AS obj, value->>'disc' AS disc, value->>'of' AS oficial, value->>'ofp' AS oficial_pcd, value->>'sj' AS sj, value->>'mod' AS mods FROM json_each(?)) AS j
             WHERE candidatos.id = j.id`,
      params: [
        e.publicadaEm,
        JSON.stringify(
          lote.map((c) => ({
            id: c.id,
            sit: c.situacao,
            obj: c.notaObjetiva,
            disc: c.notaDiscursiva,
            of: c.classificacaoOficial,
            ofp: c.classificacaoOficialPcd,
            sj: c.subJudice ? 1 : 0,
            mod: c.modalidades.join(";"),
          })),
        ),
      ],
    })
  }

  // 2. Nova versão (ativação atômica: desativa a anterior no mesmo batch).
  stmts.push({ sql: "UPDATE versoes_ranking SET ativa = 0 WHERE cargo_id = ? AND ativa = 1", params: [e.cargoId] })
  stmts.push({
    sql: `INSERT INTO versoes_ranking (id, cargo_id, numero, importacao_id, publicacao_id, etapa_id, tipo_resultado, descricao, publicada_em, ativa, criado_por)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    params: [e.versaoId, e.cargoId, e.numero, e.importacaoId, e.publicacao?.id ?? null, e.etapa?.id ?? null, e.tipoResultado, e.descricao, e.publicadaEm, e.criadoPor],
  })

  // 3. Snapshots de classificação.
  const estadoPorId = new Map(e.novoEstado.map((c) => [c.id, c]))
  // Posição só pela objetiva: permite mostrar quantas posições a redação fez ganhar/perder.
  const posicoesObjetiva = calcularPosicoesSoObjetiva(e.novoEstado, classificacao, e.regras)
  // O mesmo dentro de cada cota: classificação só pela objetiva entre os classificados da lista reservada.
  const naCota = (m: "negros" | "pcd") => classificacao.filter((k) => k.posicaoModalidade[m] !== undefined)
  const objetivaNegros = calcularPosicoesSoObjetiva(e.novoEstado, naCota("negros"), e.regras)
  const objetivaPcd = calcularPosicoesSoObjetiva(e.novoEstado, naCota("pcd"), e.regras)
  const etapaAnt = e.posicoesReferencia?.etapaAnterior ?? null
  const primeira = e.posicoesReferencia?.primeiraEtapa ?? null
  let classificacoesAlteradas = 0
  const linhas = classificacao.map((k) => {
    const c = estadoPorId.get(k.id)!
    const anterior = e.posicoesAnteriores.get(k.id) ?? null
    if ((anterior?.geral ?? null) !== k.posicao) classificacoesAlteradas++
    const pn = k.posicaoModalidade.negros ?? null
    const pp = k.posicaoModalidade.pcd ?? null
    // Variações dentro da cota só fazem sentido para quem está na cota nesta versão.
    const naNegros = (v: number | null | undefined) => (pn === null ? null : (v ?? null))
    const naPcd = (v: number | null | undefined) => (pp === null ? null : (v ?? null))
    return {
      c: k.id,
      p: k.posicao,
      pa: anterior?.geral ?? null,
      pobj: posicoesObjetiva.get(k.id) ?? null,
      pea: etapaAnt?.get(k.id)?.geral ?? null,
      ppe: primeira?.get(k.id)?.geral ?? null,
      pan: naNegros(anterior?.negros),
      pobjn: naNegros(objetivaNegros.get(k.id)),
      pean: naNegros(etapaAnt?.get(k.id)?.negros),
      ppen: naNegros(primeira?.get(k.id)?.negros),
      pap: naPcd(anterior?.pcd),
      pobjp: naPcd(objetivaPcd.get(k.id)),
      peap: naPcd(etapaAnt?.get(k.id)?.pcd),
      ppep: naPcd(primeira?.get(k.id)?.pcd),
      po: c.classificacaoOficial,
      pop: c.classificacaoOficialPcd,
      pn,
      pp,
      o: c.notaObjetiva,
      d: c.notaDiscursiva,
      t: k.notaTotal,
      s: c.situacao,
      z: k.zona,
      zm: k.zonaModalidade,
      e: k.empatePendente ? 1 : 0,
      di: k.distanciaImediatas,
      dr: k.distanciaReserva,
    }
  })
  for (const lote of chunks(linhas)) {
    stmts.push({
      sql: `INSERT INTO snapshots_classificacao (versao_id, candidato_id, posicao, posicao_anterior, posicao_objetiva, posicao_etapa_anterior, posicao_primeira_etapa,
                                                 posicao_anterior_negros, posicao_objetiva_negros, posicao_etapa_anterior_negros, posicao_primeira_etapa_negros,
                                                 posicao_anterior_pcd, posicao_objetiva_pcd, posicao_etapa_anterior_pcd, posicao_primeira_etapa_pcd,
                                                 posicao_oficial, posicao_oficial_pcd, posicao_negros, posicao_pcd, nota_objetiva, nota_discursiva, nota_total, situacao, zona, zona_modalidade, empate_pendente, distancia_imediatas, distancia_reserva)
            SELECT ?, value->>'c', value->>'p', value->>'pa', value->>'pobj', value->>'pea', value->>'ppe',
                   value->>'pan', value->>'pobjn', value->>'pean', value->>'ppen', value->>'pap', value->>'pobjp', value->>'peap', value->>'ppep', value->>'po', value->>'pop', value->>'pn', value->>'pp', value->>'o', value->>'d', value->>'t', value->>'s', value->>'z', value->>'zm', value->>'e', value->>'di', value->>'dr'
              FROM json_each(?)`,
      params: [e.versaoId, JSON.stringify(lote)],
    })
  }

  // 4. Estatísticas pré-calculadas (nunca recalculadas por requisição).
  const dados: DadosEstatisticos = {
    ...estatisticas,
    versao: { id: e.versaoId, numero: e.numero, descricao: e.descricao, publicadaEm: e.publicadaEm },
    fonte: e.publicacao ? { titulo: e.publicacao.titulo, url: e.publicacao.url, data: e.publicacao.data } : null,
    etapa: resumoEtapa(e),
  }
  stmts.push({ sql: "INSERT INTO snapshots_estatisticas (versao_id, dados) VALUES (?, ?)", params: [e.versaoId, JSON.stringify(dados)] })

  // 5. Invalida caches derivados.
  stmts.push({
    sql: "INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES ('versao_dados', ?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em",
    params: [JSON.stringify(e.versaoDadosNova), e.publicadaEm],
  })

  return { stmts, estatisticas: dados, classificacoesAlteradas }
}

/** Posições gravadas nos snapshots de uma publicação (usado pelos scripts de seed para encadear versões). */
export function posicoesDasInstrucoes(stmts: Stmt[]): PosicoesVersao {
  const out: PosicoesVersao = new Map()
  for (const s of stmts) {
    if (!s.sql.includes("INSERT INTO snapshots_classificacao")) continue
    for (const l of JSON.parse(s.params[1] as string) as { c: string; p: number | null; pn: number | null; pp: number | null }[]) {
      out.set(l.c, { geral: l.p, negros: l.pn, pcd: l.pp })
    }
  }
  return out
}

/** Serializa instruções com parâmetros literais (usado no arquivo de seed). */
export function stmtParaSql(s: Stmt): string {
  let i = 0
  const lit = (v: unknown): string => {
    if (v === null || v === undefined) return "NULL"
    if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL"
    if (typeof v === "boolean") return v ? "1" : "0"
    return `'${String(v).replace(/'/g, "''")}'`
  }
  const sql = s.sql.replace(/\?/g, () => lit(s.params[i++]))
  return `${sql.replace(/\s+/g, " ").trim()};`
}
