import {
  aplicarImportacao,
  validarRegistros,
  versoesDeReferencia,
  type AcaoNaoLocalizados,
  type EstadoCandidato,
  type Modalidade,
  type PreviaImportacao,
  type RegistroBruto,
  type RegrasClassificacao,
  type Situacao,
  type TipoResultado,
} from "@radar/shared"
import type { AdminCtx, Env } from "../env"
import { novoId, sha256 } from "../lib/crypto"
import { ApiError, naoEncontrado } from "../lib/http"
import { invalidarContexto, versaoDados, type CargoCtx, type Contexto } from "./contexto"
import { montarPublicacao, type PosicoesVersao, type Stmt } from "./publicar"

export async function carregarEstado(env: Env, cargoId: string): Promise<EstadoCandidato[]> {
  const r = await env.DB.prepare(
    `SELECT id, inscricao, nome, modalidades, situacao, nota_objetiva, nota_discursiva, classificacao_oficial, classificacao_oficial_pcd, sub_judice
       FROM candidatos WHERE cargo_id = ?`,
  )
    .bind(cargoId)
    .all<Record<string, unknown>>()
  return r.results.map((c) => ({
    id: c.id as string,
    inscricao: c.inscricao as string,
    nome: c.nome as string,
    modalidades: String(c.modalidades).split(";").filter(Boolean) as Modalidade[],
    situacao: c.situacao as Situacao,
    notaObjetiva: (c.nota_objetiva as number | null) ?? null,
    notaDiscursiva: (c.nota_discursiva as number | null) ?? null,
    classificacaoOficial: (c.classificacao_oficial as number | null) ?? null,
    classificacaoOficialPcd: (c.classificacao_oficial_pcd as number | null) ?? null,
    subJudice: c.sub_judice === 1,
  }))
}

export async function posicoesDaVersao(env: Env, versaoId: string | null): Promise<PosicoesVersao> {
  if (!versaoId) return new Map()
  const r = await env.DB.prepare("SELECT candidato_id, posicao, posicao_negros, posicao_pcd FROM snapshots_classificacao WHERE versao_id = ?")
    .bind(versaoId)
    .all<{ candidato_id: string; posicao: number | null; posicao_negros: number | null; posicao_pcd: number | null }>()
  return new Map(r.results.map((x) => [x.candidato_id, { geral: x.posicao, negros: x.posicao_negros, pcd: x.posicao_pcd }]))
}

/** Posições nas listas de referência (etapa anterior e primeira etapa) para uma nova versão. */
/** `antesDe`: só versões com número menor (na restauração, o número da versão restaurada). */
export async function posicoesDeReferencia(env: Env, cargoId: string, etapaId: string | null, antesDe: number) {
  const r = await env.DB.prepare("SELECT id, numero, etapa_id, restaurada_de FROM versoes_ranking WHERE cargo_id = ? AND numero < ?")
    .bind(cargoId, antesDe)
    .all<{ id: string; numero: number; etapa_id: string | null; restaurada_de: string | null }>()
  const ref = versoesDeReferencia(
    r.results.map((v) => ({ id: v.id, numero: v.numero, etapaId: v.etapa_id, restauradaDe: v.restaurada_de })),
    etapaId,
  )
  return {
    etapaAnterior: ref.etapaAnterior ? await posicoesDaVersao(env, ref.etapaAnterior) : null,
    primeiraEtapa: ref.primeiraEtapa ? await posicoesDaVersao(env, ref.primeiraEtapa) : null,
  }
}

async function proximoNumero(env: Env, cargoId: string) {
  const r = await env.DB.prepare("SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM versoes_ranking WHERE cargo_id = ?").bind(cargoId).first<{ n: number }>()
  return r?.n ?? 1
}

export function regrasOuErro(cargo: CargoCtx): RegrasClassificacao {
  if (!cargo.regras) throw new ApiError(409, "Configure as regras de classificação do cargo antes de publicar.", "sem_regras")
  return cargo.regras
}

export interface OpcoesImportacao {
  cargoId: string
  etapaId: string
  publicacaoId: string
  tipoResultado: TipoResultado
  acaoNaoLocalizados: AcaoNaoLocalizados
  notasMinimas?: { objetiva?: number; discursiva?: number }
  formato: "json" | "csv"
  arquivoNome: string
}

/** Resumo enxuto da prévia para listas na interface (limita o tamanho da resposta). */
export function resumirPrevia(p: PreviaImportacao, limite = 300) {
  const lista = <T,>(xs: T[]) => ({ total: xs.length, itens: xs.slice(0, limite) })
  return {
    totalRegistros: p.totalRegistros,
    existentes: p.existentes,
    novos: lista(p.novos),
    notasAlteradas: lista(p.notasAlteradas),
    eliminacoes: lista(p.eliminacoes),
    eliminacoesPorNotaMinima: p.eliminacoesPorNotaMinima,
    reintegracoes: lista(p.reintegracoes),
    outrasSituacoes: lista(p.outrasSituacoes),
    pendentesRevisao: lista(p.pendentesRevisao),
    naoLocalizados: lista(p.naoLocalizados),
    duplicados: lista(p.duplicados),
    inconsistentes: lista(p.inconsistentes),
    acaoNaoLocalizados: p.acaoNaoLocalizados,
    classificacoesAlteradas: p.classificacoesAlteradas,
  }
}

/** Calcula a prévia sem gravar nada no estado público. */
export async function calcularPrevia(env: Env, ctx: Contexto, cargo: CargoCtx, registros: RegistroBruto[], o: OpcoesImportacao) {
  const regras = regrasOuErro(cargo)
  const estado = await carregarEstado(env, cargo.id)
  const validacao = validarRegistros(registros, { objetivaMax: cargo.notaObjetivaMax, discursivaMax: cargo.notaDiscursivaMax })
  const { novoEstado, previa } = aplicarImportacao(estado, validacao, {
    exigirNomeParaNovos: true,
    gerarId: () => novoId("cand"),
    acaoNaoLocalizados: o.acaoNaoLocalizados,
    notasMinimas: o.notasMinimas,
  })
  // Simulação completa da publicação (função pura) para medir mudanças de classificação.
  const posicoes = await posicoesDaVersao(env, cargo.versaoAtiva?.id ?? null)
  const sim = montarPublicacao({
    concursoId: ctx.concurso.id,
    cargoId: cargo.id,
    versaoId: "previa",
    numero: 0,
    descricao: "",
    publicadaEm: new Date().toISOString(),
    criadoPor: "previa",
    importacaoId: null,
    publicacao: null,
    etapa: null,
    tipoResultado: o.tipoResultado,
    regras,
    estadoAnterior: estado,
    novoEstado,
    previa,
    posicoesAnteriores: posicoes,
    versaoDadosNova: 0,
  })
  previa.classificacoesAlteradas = sim.classificacoesAlteradas
  return { previa, validacao, estado, novoEstado, regras, posicoes, estatisticas: sim.estatisticas }
}

/** Grava o rascunho da importação (registros brutos + prévia). Nada público muda. */
export async function salvarRascunho(env: Env, ctx: Contexto, admin: AdminCtx, registros: RegistroBruto[], o: OpcoesImportacao, previa: PreviaImportacao, baseVersaoId: string | null) {
  const id = novoId("imp")
  const hash = await sha256(JSON.stringify(registros))
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO importacoes (id, concurso_id, cargo_id, etapa_id, publicacao_id, tipo_resultado, formato, arquivo_nome, arquivo_hash, status, previa, total_registros, criado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'rascunho', ?, ?, ?)`,
    ).bind(
      id,
      ctx.concurso.id,
      o.cargoId,
      o.etapaId,
      o.publicacaoId,
      o.tipoResultado,
      o.formato,
      o.arquivoNome,
      hash,
      JSON.stringify({ resumo: resumoNumerico(previa), opcoes: { acaoNaoLocalizados: o.acaoNaoLocalizados, notasMinimas: o.notasMinimas ?? null }, baseVersaoId }),
      registros.length,
      admin.email,
    ),
  ]
  for (let i = 0; i < registros.length; i += 200) {
    const lote = registros.slice(i, i + 200).map((r, j) => ({ l: r.linha ?? i + j + 1, i: String(r.inscricao ?? ""), d: r }))
    stmts.push(
      env.DB.prepare(
        `INSERT INTO registros_importados (importacao_id, linha, inscricao, dados, status)
         SELECT ?, value->>'l', value->>'i', json(value->'d'), 'valido' FROM json_each(?)`,
      ).bind(id, JSON.stringify(lote)),
    )
  }
  stmts.push(auditoria(env, admin, "importacao_previa", "importacoes", id, null, resumoNumerico(previa), null))
  await env.DB.batch(stmts)
  return id
}

export function resumoNumerico(p: PreviaImportacao) {
  return {
    totalRegistros: p.totalRegistros,
    novos: p.novos.length,
    existentes: p.existentes,
    notasAlteradas: p.notasAlteradas.length,
    eliminacoes: p.eliminacoes.length,
    eliminacoesPorNotaMinima: p.eliminacoesPorNotaMinima,
    reintegracoes: p.reintegracoes.length,
    outrasSituacoes: p.outrasSituacoes.length,
    pendentesRevisao: p.pendentesRevisao.length,
    naoLocalizados: p.naoLocalizados.length,
    acaoNaoLocalizados: p.acaoNaoLocalizados,
    duplicados: p.duplicados.length,
    inconsistentes: p.inconsistentes.length,
    classificacoesAlteradas: p.classificacoesAlteradas,
  }
}

export function auditoria(env: Env, admin: AdminCtx | null, acao: string, entidade: string, entidadeId: string | null, antes: unknown, depois: unknown, justificativa: string | null) {
  return env.DB.prepare(
    "INSERT INTO logs_auditoria (ator_tipo, ator_id, acao, entidade, entidade_id, antes, depois, justificativa) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(admin ? "admin" : "sistema", admin?.email ?? null, acao, entidade, entidadeId, antes == null ? null : JSON.stringify(antes), depois == null ? null : JSON.stringify(depois), justificativa)
}

async function publicacaoEtapa(env: Env, publicacaoId: string | null, etapaId: string | null) {
  const [pub, etapa] = await Promise.all([
    publicacaoId ? env.DB.prepare("SELECT id, titulo, url, data FROM publicacoes WHERE id = ?").bind(publicacaoId).first<{ id: string; titulo: string; url: string | null; data: string }>() : null,
    etapaId ? env.DB.prepare("SELECT id, nome, tipo FROM etapas WHERE id = ?").bind(etapaId).first<{ id: string; nome: string; tipo: string }>() : null,
  ])
  return { pub: pub ?? null, etapa: etapa ?? null }
}

/**
 * Publica um rascunho: refaz a prévia sobre o estado ATUAL (que pode ter mudado) e aplica tudo
 * em um único batch atômico. Se outra versão foi publicada depois da prévia, exige nova prévia.
 */
export async function publicarImportacao(env: Env, ctx: Contexto, cargo: CargoCtx, admin: AdminCtx, importacaoId: string, descricao: string, justificativa: string | null) {
  const imp = await env.DB.prepare("SELECT * FROM importacoes WHERE id = ? AND cargo_id = ?").bind(importacaoId, cargo.id).first<Record<string, unknown>>()
  if (!imp) throw naoEncontrado("Importação não encontrada.")
  if (imp.status !== "rascunho") throw new ApiError(409, "Esta importação não está mais em rascunho.", "status")
  const meta = JSON.parse(String(imp.previa ?? "{}")) as { opcoes?: { acaoNaoLocalizados: AcaoNaoLocalizados; notasMinimas: { objetiva?: number; discursiva?: number } | null }; baseVersaoId?: string | null }
  if ((meta.baseVersaoId ?? null) !== (cargo.versaoAtiva?.id ?? null)) {
    throw new ApiError(409, "Outra versão foi publicada depois desta prévia. Gere a prévia novamente para conferir as alterações.", "previa_desatualizada")
  }
  const regs = await env.DB.prepare("SELECT dados FROM registros_importados WHERE importacao_id = ? ORDER BY linha").bind(importacaoId).all<{ dados: string }>()
  const registros = regs.results.map((r) => JSON.parse(r.dados) as RegistroBruto)
  const { previa, estado, novoEstado, regras, posicoes } = await calcularPrevia(env, ctx, cargo, registros, {
    cargoId: cargo.id,
    etapaId: imp.etapa_id as string,
    publicacaoId: imp.publicacao_id as string,
    tipoResultado: imp.tipo_resultado as TipoResultado,
    acaoNaoLocalizados: meta.opcoes?.acaoNaoLocalizados ?? "manter",
    notasMinimas: meta.opcoes?.notasMinimas ?? undefined,
    formato: imp.formato as "json",
    arquivoNome: imp.arquivo_nome as string,
  })
  const { pub, etapa } = await publicacaoEtapa(env, imp.publicacao_id as string, imp.etapa_id as string)
  const numero = await proximoNumero(env, cargo.id)
  const versaoId = novoId("ver")
  const agora = new Date().toISOString()
  const { stmts, classificacoesAlteradas } = montarPublicacao({
    concursoId: ctx.concurso.id,
    cargoId: cargo.id,
    versaoId,
    numero,
    descricao,
    publicadaEm: agora,
    criadoPor: admin.email,
    importacaoId,
    publicacao: pub,
    etapa,
    tipoResultado: imp.tipo_resultado as TipoResultado,
    regras,
    estadoAnterior: estado,
    novoEstado,
    previa,
    posicoesAnteriores: posicoes,
    posicoesReferencia: await posicoesDeReferencia(env, cargo.id, etapa?.id ?? null, numero),
    versaoDadosNova: (await versaoDados(env.DB)) + 1,
  })
  previa.classificacoesAlteradas = classificacoesAlteradas
  const extras: Stmt[] = [
    {
      sql: "UPDATE importacoes SET status = 'publicada', publicada_em = ?, versao_id = ?, previa = json_set(previa, '$.resumo', json(?)) WHERE id = ?",
      params: [agora, versaoId, JSON.stringify(resumoNumerico(previa)), importacaoId],
    },
  ]
  await executar(env, [...stmts, ...extras], [auditoria(env, admin, "importacao_publicada", "importacoes", importacaoId, null, { versaoId, numero, ...resumoNumerico(previa) }, justificativa)])
  invalidarContexto()
  return { versaoId, numero, resumo: resumoNumerico(previa) }
}

/**
 * Restaura uma versão anterior criando uma NOVA versão com o mesmo estado (o histórico nunca é
 * apagado). Candidatos que ainda não existiam naquela versão voltam a "aguardando resultado".
 */
export async function restaurarVersao(env: Env, ctx: Contexto, cargo: CargoCtx, admin: AdminCtx, versaoId: string, justificativa: string) {
  const alvo = await env.DB.prepare("SELECT id, numero, descricao, publicacao_id, etapa_id, tipo_resultado FROM versoes_ranking WHERE id = ? AND cargo_id = ?")
    .bind(versaoId, cargo.id)
    .first<{ id: string; numero: number; descricao: string; publicacao_id: string | null; etapa_id: string | null; tipo_resultado: TipoResultado | null }>()
  if (!alvo) throw naoEncontrado("Versão não encontrada.")
  if (alvo.id === cargo.versaoAtiva?.id) throw new ApiError(409, "Esta já é a versão ativa.", "versao_ativa")
  const regras = regrasOuErro(cargo)
  const estado = await carregarEstado(env, cargo.id)
  const snap = await env.DB.prepare(
    "SELECT candidato_id, situacao, nota_objetiva, nota_discursiva, posicao_oficial, posicao_oficial_pcd FROM snapshots_classificacao WHERE versao_id = ?",
  )
    .bind(alvo.id)
    .all<{ candidato_id: string; situacao: Situacao; nota_objetiva: number | null; nota_discursiva: number | null; posicao_oficial: number | null; posicao_oficial_pcd: number | null }>()
  const porId = new Map(snap.results.map((s) => [s.candidato_id, s]))
  const novoEstado: EstadoCandidato[] = estado.map((c) => {
    const s = porId.get(c.id)
    if (!s) return { ...c, situacao: "aguardando", notaObjetiva: null, notaDiscursiva: null, classificacaoOficial: null, classificacaoOficialPcd: null }
    return {
      ...c,
      situacao: s.situacao,
      notaObjetiva: s.nota_objetiva,
      notaDiscursiva: s.nota_discursiva,
      classificacaoOficial: s.posicao_oficial,
      classificacaoOficialPcd: s.posicao_oficial_pcd,
    }
  })
  const { pub, etapa } = await publicacaoEtapa(env, alvo.publicacao_id, alvo.etapa_id)
  const numero = await proximoNumero(env, cargo.id)
  const novaId = novoId("ver")
  const agora = new Date().toISOString()
  const { stmts } = montarPublicacao({
    concursoId: ctx.concurso.id,
    cargoId: cargo.id,
    versaoId: novaId,
    numero,
    descricao: `Restauração da versão ${alvo.numero}: ${alvo.descricao}`,
    publicadaEm: agora,
    criadoPor: admin.email,
    importacaoId: null,
    publicacao: pub,
    etapa,
    tipoResultado: alvo.tipo_resultado,
    regras,
    estadoAnterior: estado,
    novoEstado,
    previa: null,
    posicoesAnteriores: await posicoesDaVersao(env, cargo.versaoAtiva?.id ?? null),
    posicoesReferencia: await posicoesDeReferencia(env, cargo.id, etapa?.id ?? null, alvo.numero),
    versaoDadosNova: (await versaoDados(env.DB)) + 1,
  })
  stmts.push({ sql: "UPDATE versoes_ranking SET restaurada_de = ? WHERE id = ?", params: [alvo.id, novaId] })
  await executar(env, stmts, [auditoria(env, admin, "versao_restaurada", "versoes_ranking", novaId, { versaoAtiva: cargo.versaoAtiva?.id ?? null }, { restauradaDe: alvo.id, numero }, justificativa)])
  invalidarContexto()
  return { versaoId: novaId, numero }
}

/** Recalcula a versão ativa com as regras atuais (ex.: após corrigir vagas ou critérios). */
export async function recalcularComRegras(env: Env, ctx: Contexto, cargo: CargoCtx, admin: AdminCtx, regras: RegrasClassificacao, fonte: string | null, justificativa: string) {
  const estado = await carregarEstado(env, cargo.id)
  const stmtsRegras: Stmt[] = [
    { sql: "INSERT INTO regras_classificacao (id, cargo_id, regras, fonte, criado_por) VALUES (?, ?, ?, ?, ?)", params: [novoId("regras"), cargo.id, JSON.stringify(regras), fonte, admin.email] },
  ]
  if (estado.length === 0 || !cargo.versaoAtiva) {
    await executar(env, stmtsRegras, [auditoria(env, admin, "regras_alteradas", "cargos", cargo.id, cargo.regras, regras, justificativa)])
    invalidarContexto()
    return { versaoId: null }
  }
  const atual = await env.DB.prepare("SELECT publicacao_id, etapa_id, tipo_resultado FROM versoes_ranking WHERE id = ?").bind(cargo.versaoAtiva.id).first<{ publicacao_id: string | null; etapa_id: string | null; tipo_resultado: TipoResultado | null }>()
  const { pub, etapa } = await publicacaoEtapa(env, atual?.publicacao_id ?? null, atual?.etapa_id ?? null)
  const numero = await proximoNumero(env, cargo.id)
  const versaoId = novoId("ver")
  const { stmts } = montarPublicacao({
    concursoId: ctx.concurso.id,
    cargoId: cargo.id,
    versaoId,
    numero,
    descricao: "Recálculo com regras de classificação atualizadas",
    publicadaEm: new Date().toISOString(),
    criadoPor: admin.email,
    importacaoId: null,
    publicacao: pub,
    etapa,
    tipoResultado: atual?.tipo_resultado ?? null,
    regras,
    estadoAnterior: estado,
    novoEstado: estado,
    previa: null,
    posicoesAnteriores: await posicoesDaVersao(env, cargo.versaoAtiva.id),
    posicoesReferencia: await posicoesDeReferencia(env, cargo.id, etapa?.id ?? null, numero),
    versaoDadosNova: (await versaoDados(env.DB)) + 1,
  })
  await executar(env, [...stmtsRegras, ...stmts], [auditoria(env, admin, "regras_alteradas", "cargos", cargo.id, cargo.regras, { regras, versaoId }, justificativa)])
  invalidarContexto()
  return { versaoId }
}

/** Executa tudo em um único batch (transação atômica do D1). */
export async function executar(env: Env, stmts: Stmt[], extras: D1PreparedStatement[] = []) {
  await env.DB.batch([...stmts.map((s) => env.DB.prepare(s.sql).bind(...s.params)), ...extras])
}
