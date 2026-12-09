import {
  CARGOS,
  CATEGORIAS_PUBLICACAO,
  CRITERIOS_DESEMPATE,
  SITUACOES,
  STATUS_ETAPA,
  TIPOS_ETAPA,
  normalizarInscricao,
  normalizarNome,
  parseScore,
  type RegistroBruto,
} from "@radar/shared"
import { Hono } from "hono"
import { z } from "zod"
import type { AppEnv } from "../env"
import { novoId, sha256 } from "../lib/crypto"
import { ApiError, naoEncontrado, requisicaoInvalida } from "../lib/http"
import { exigirAdmin, exigirPapelAdmin } from "../middleware/admin"
import { limiteCorpo } from "../middleware/security"
import {
  auditoria,
  calcularPrevia,
  publicarImportacao,
  recalcularComRegras,
  restaurarVersao,
  resumirPrevia,
  salvarRascunho,
} from "../services/admin"
import { cargoPorSlug, contexto, invalidarContexto } from "../services/contexto"
import { metricasAdmin } from "../services/metricas"
import { modoAuthAdmin } from "../services/sessao-admin"
import { CONVITE_HORAS, gerarConvite } from "./admin-auth"

export const admin = new Hono<AppEnv>()
admin.use("*", exigirAdmin)

const justificativa = z.string().trim().min(5, "Informe uma justificativa (mín. 5 caracteres).").max(500)
const justificativaOpcional = z.string().trim().max(500).optional()
const dataIso = z.iso.date()
const nota = z
  .union([z.string(), z.number()])
  .optional()
  .transform((v, ctx) => {
    if (v === undefined || v === "") return undefined
    const n = parseScore(v)
    if (n === null) {
      ctx.addIssue({ code: "custom", message: "Nota inválida" })
      return z.NEVER
    }
    return n
  })

/** Invalida caches após qualquer alteração de conteúdo público. */
async function tocarVersaoDados(db: D1Database) {
  await db
    .prepare(
      "INSERT INTO configuracoes (chave, valor) VALUES ('versao_dados', '1') ON CONFLICT(chave) DO UPDATE SET valor = CAST(CAST(valor AS INTEGER) + 1 AS TEXT), atualizado_em = ?",
    )
    .bind(new Date().toISOString())
    .run()
  invalidarContexto()
}

admin.get("/eu", (c) => c.json({ ...c.get("admin"), modo: modoAuthAdmin(c.env) }))

// ───────────────────────────── Dashboard ─────────────────────────────
admin.get("/dashboard", async (c) => {
  const ctx = await contexto(c.env)
  const db = c.env.DB
  const [porCargo, ultimas, rascunhos, logs] = await db.batch([
    db.prepare(
      `SELECT c.slug, COUNT(k.id) AS total,
              SUM(CASE WHEN k.situacao IN ('ativo','aguardando','reintegrado','pendente') THEN 1 ELSE 0 END) AS concorrendo,
              SUM(CASE WHEN k.situacao = 'pendente' THEN 1 ELSE 0 END) AS pendentes,
              (SELECT COUNT(*) FROM versoes_ranking v WHERE v.cargo_id = c.id) AS versoes
         FROM cargos c LEFT JOIN candidatos k ON k.cargo_id = c.id
        WHERE c.concurso_id = ? GROUP BY c.id ORDER BY c.ordem`,
    ).bind(ctx.concurso.id),
    db.prepare(
      `SELECT i.id, i.status, i.arquivo_nome, i.tipo_resultado, i.criado_em, i.publicada_em, i.criado_por, c.nome AS cargo, e.nome AS etapa, i.previa, i.total_registros
         FROM importacoes i JOIN cargos c ON c.id = i.cargo_id LEFT JOIN etapas e ON e.id = i.etapa_id
        WHERE i.concurso_id = ? ORDER BY COALESCE(i.publicada_em, i.criado_em) DESC LIMIT 6`,
    ).bind(ctx.concurso.id),
    db.prepare("SELECT COUNT(*) AS n FROM importacoes WHERE concurso_id = ? AND status = 'rascunho'").bind(ctx.concurso.id),
    db.prepare("SELECT id, ator_id, acao, entidade, criado_em FROM logs_auditoria ORDER BY id DESC LIMIT 8"),
  ])
  const metricas = await metricasAdmin(c.env, "24h")
  return c.json({
    concurso: ctx.concurso,
    exibirNomes: ctx.exibirNomes,
    cargos: ctx.cargos.map((k) => ({
      slug: k.slug,
      nome: k.nome,
      versaoAtiva: k.versaoAtiva,
      ...(porCargo!.results as Record<string, unknown>[]).find((r) => r.slug === k.slug),
    })),
    ultimasImportacoes: (ultimas!.results as Record<string, unknown>[]).map((r) => ({ ...r, previa: r.previa ? (JSON.parse(String(r.previa)) as { resumo?: unknown }).resumo ?? null : null })),
    rascunhos: Number((rascunhos!.results[0] as { n: number }).n),
    auditoria: logs!.results,
    acessos: metricas.agora,
  })
})

/** Dados de apoio para formulários (cargos, etapas, publicações). */
admin.get("/referencias", async (c) => {
  const ctx = await contexto(c.env)
  const [etapas, pubs] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT id, nome, tipo, cargos, ordem FROM etapas WHERE concurso_id = ? ORDER BY ordem").bind(ctx.concurso.id),
    c.env.DB.prepare("SELECT id, titulo, numero, data, categoria FROM publicacoes WHERE concurso_id = ? ORDER BY data DESC, numero DESC").bind(ctx.concurso.id),
  ])
  return c.json({
    concurso: ctx.concurso,
    cargos: ctx.cargos.map((k) => ({ id: k.id, slug: k.slug, nome: k.nome, notaObjetivaMax: k.notaObjetivaMax, notaDiscursivaMax: k.notaDiscursivaMax, regras: k.regras, versaoAtiva: k.versaoAtiva })),
    etapas: etapas!.results,
    publicacoes: pubs!.results,
  })
})

// ───────────────────────────── Importação ─────────────────────────────
const registroSchema = z
  .object({
    linha: z.number().int().optional(),
    inscricao: z.union([z.string(), z.number()]).transform(String),
    nome: z.string().max(200).nullish(),
    modalidades: z.union([z.string().max(40), z.array(z.string().max(20)).max(3)]).nullish(),
    notaObjetiva: z.union([z.string().max(12), z.number()]).nullish(),
    notaDiscursiva: z.union([z.string().max(12), z.number()]).nullish(),
    situacao: z.string().max(30).nullish(),
    classificacaoOficial: z.union([z.string().max(8), z.number()]).nullish(),
    classificacaoOficialPcd: z.union([z.string().max(8), z.number()]).nullish(),
    subJudice: z.union([z.boolean(), z.string().max(8)]).nullish(),
  })
  .strip()

const previaBody = z.object({
  cargo: z.enum(CARGOS),
  etapaId: z.string().min(1).max(64),
  publicacaoId: z.string().min(1).max(80),
  tipoResultado: z.enum(["provisorio", "definitivo"]),
  acaoNaoLocalizados: z.enum(["manter", "pendente", "eliminado"]).default("manter"),
  notasMinimas: z.object({ objetiva: nota, discursiva: nota }).optional(),
  formato: z.enum(["json", "csv"]),
  arquivoNome: z.string().trim().min(1).max(200),
  registros: z.array(registroSchema).min(1, "O arquivo não contém registros.").max(30000),
})

admin.post("/importacoes/previa", limiteCorpo(12 * 1024 * 1024), async (c) => {
  const b = previaBody.parse(await c.req.json())
  const ctx = await contexto(c.env)
  const cargo = cargoPorSlug(ctx, b.cargo)
  const [etapa, pub] = await Promise.all([
    c.env.DB.prepare("SELECT id FROM etapas WHERE id = ? AND concurso_id = ?").bind(b.etapaId, ctx.concurso.id).first(),
    c.env.DB.prepare("SELECT id FROM publicacoes WHERE id = ? AND concurso_id = ?").bind(b.publicacaoId, ctx.concurso.id).first(),
  ])
  if (!etapa) throw requisicaoInvalida("Etapa inválida.")
  if (!pub) throw requisicaoInvalida("Cadastre a publicação oficial de origem antes de importar.")
  const notasMinimas = b.notasMinimas && (b.notasMinimas.objetiva !== undefined || b.notasMinimas.discursiva !== undefined) ? { objetiva: b.notasMinimas.objetiva, discursiva: b.notasMinimas.discursiva } : undefined
  const opcoes = { cargoId: cargo.id, etapaId: b.etapaId, publicacaoId: b.publicacaoId, tipoResultado: b.tipoResultado, acaoNaoLocalizados: b.acaoNaoLocalizados, notasMinimas, formato: b.formato, arquivoNome: b.arquivoNome }
  const registros = b.registros as RegistroBruto[]
  const { previa, estatisticas } = await calcularPrevia(c.env, ctx, cargo, registros, opcoes)

  // Mesmo arquivo já publicado para a mesma publicação: alerta (não bloqueia).
  const hash = await sha256(JSON.stringify(registros))
  const repetida = await c.env.DB.prepare("SELECT id, publicada_em FROM importacoes WHERE cargo_id = ? AND publicacao_id = ? AND arquivo_hash = ? AND status = 'publicada' LIMIT 1")
    .bind(cargo.id, b.publicacaoId, hash)
    .first<{ id: string; publicada_em: string }>()
  const id = await salvarRascunho(c.env, ctx, c.get("admin"), registros, opcoes, previa, cargo.versaoAtiva?.id ?? null)
  return c.json({
    id,
    previa: resumirPrevia(previa),
    impacto: { concorrendo: estatisticas.concorrendo, cortes: estatisticas.cortes, empatesPendentes: estatisticas.empatesPendentes },
    avisos: repetida ? [`Este mesmo conteúdo já foi publicado em ${repetida.publicada_em} para esta publicação.`] : [],
  })
})

admin.post("/importacoes/:id/publicar", async (c) => {
  const b = z.object({ descricao: z.string().trim().min(3).max(160), justificativa: justificativaOpcional }).parse(await c.req.json())
  const ctx = await contexto(c.env)
  const imp = await c.env.DB.prepare("SELECT cargo_id FROM importacoes WHERE id = ?").bind(c.req.param("id")).first<{ cargo_id: string }>()
  if (!imp) throw naoEncontrado("Importação não encontrada.")
  const cargo = ctx.cargos.find((k) => k.id === imp.cargo_id)
  if (!cargo) throw naoEncontrado("Cargo não encontrado.")
  return c.json(await publicarImportacao(c.env, ctx, cargo, c.get("admin"), c.req.param("id"), b.descricao, b.justificativa ?? null))
})

admin.post("/importacoes/:id/descartar", async (c) => {
  const id = c.req.param("id")
  const r = await c.env.DB.prepare("UPDATE importacoes SET status = 'descartada' WHERE id = ? AND status IN ('rascunho', 'requer_ferramenta')").bind(id).run()
  if (!r.meta.changes) throw new ApiError(409, "Somente rascunhos podem ser descartados.", "status")
  await c.env.DB.batch([c.env.DB.prepare("DELETE FROM registros_importados WHERE importacao_id = ?").bind(id), auditoria(c.env, c.get("admin"), "importacao_descartada", "importacoes", id, null, null, null)])
  return c.body(null, 204)
})

admin.get("/importacoes", async (c) => {
  const ctx = await contexto(c.env)
  const r = await c.env.DB.prepare(
    `SELECT i.id, i.status, i.formato, i.arquivo_nome, i.tipo_resultado, i.total_registros, i.criado_em, i.criado_por, i.publicada_em, i.previa,
            c.nome AS cargo, e.nome AS etapa, p.titulo AS publicacao, v.numero AS versao
       FROM importacoes i JOIN cargos c ON c.id = i.cargo_id LEFT JOIN etapas e ON e.id = i.etapa_id
       LEFT JOIN publicacoes p ON p.id = i.publicacao_id LEFT JOIN versoes_ranking v ON v.id = i.versao_id
      WHERE i.concurso_id = ? ORDER BY i.criado_em DESC, i.rowid DESC LIMIT 200`,
  )
    .bind(ctx.concurso.id)
    .all<Record<string, unknown>>()
  return c.json(r.results.map((x) => ({ ...x, previa: x.previa ? JSON.parse(String(x.previa)) : null })))
})

// ───────────────────────────── Candidatos ─────────────────────────────
admin.get("/candidatos", async (c) => {
  const q = z
    .object({
      cargo: z.enum(CARGOS),
      busca: z.string().trim().max(80).optional(),
      situacao: z.enum(SITUACOES).optional(),
      pagina: z.coerce.number().int().min(1).default(1),
    })
    .parse(c.req.query())
  const ctx = await contexto(c.env)
  const cargo = cargoPorSlug(ctx, q.cargo)
  const cond: string[] = ["k.cargo_id = ?"]
  const params: unknown[] = [cargo.id]
  if (q.busca) {
    const dig = normalizarInscricao(q.busca)
    if (/^\d{3,}$/.test(dig)) {
      cond.push("k.inscricao LIKE ?")
      params.push(`%${dig}%`)
    } else {
      cond.push("k.nome_normalizado LIKE ?")
      params.push(`%${normalizarNome(q.busca)}%`)
    }
  }
  if (q.situacao) {
    cond.push("k.situacao = ?")
    params.push(q.situacao)
  }
  const where = cond.join(" AND ")
  const porPagina = 50
  const [total, linhas] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM candidatos k WHERE ${where}`).bind(...params),
    c.env.DB.prepare(
      `SELECT k.id, k.inscricao, k.nome, k.modalidades, k.situacao, k.nota_objetiva, k.nota_discursiva, k.classificacao_oficial, k.classificacao_oficial_pcd, k.sub_judice, k.anonimizado, k.atualizado_em,
              s.posicao, s.nota_total
         FROM candidatos k LEFT JOIN snapshots_classificacao s ON s.candidato_id = k.id AND s.versao_id = ?
        WHERE ${where} ORDER BY s.posicao IS NULL, s.posicao, k.nome_normalizado LIMIT ? OFFSET ?`,
    ).bind(cargo.versaoAtiva?.id ?? "", ...params, porPagina, (q.pagina - 1) * porPagina),
  ])
  return c.json({ total: Number((total!.results[0] as { n: number }).n), pagina: q.pagina, porPagina, linhas: linhas!.results })
})

admin.get("/candidatos/:id", async (c) => {
  const id = c.req.param("id")
  const [cand, hist, logs] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT * FROM candidatos WHERE id = ?").bind(id),
    c.env.DB.prepare(
      `SELECT v.numero, v.descricao, v.publicada_em, s.posicao, s.situacao, s.nota_total, s.posicao_oficial FROM snapshots_classificacao s JOIN versoes_ranking v ON v.id = s.versao_id
        WHERE s.candidato_id = ? ORDER BY v.numero`,
    ).bind(id),
    c.env.DB.prepare("SELECT id, ator_id, acao, antes, depois, justificativa, criado_em FROM logs_auditoria WHERE entidade = 'candidatos' AND entidade_id = ? ORDER BY id DESC").bind(id),
  ])
  if (!cand!.results[0]) throw naoEncontrado()
  return c.json({ candidato: cand!.results[0], historico: hist!.results, auditoria: logs!.results })
})

/**
 * Correções que NÃO alteram a classificação (nome exibido e anonimização a pedido do titular).
 * Notas e situações só mudam por importação de publicação oficial, com prévia e versão.
 */
admin.patch("/candidatos/:id", async (c) => {
  const b = z
    .object({ nome: z.string().trim().min(3).max(200).optional(), anonimizado: z.boolean().optional(), justificativa })
    .refine((x) => x.nome !== undefined || x.anonimizado !== undefined, "Nada para alterar.")
    .parse(await c.req.json())
  const id = c.req.param("id")
  const antes = await c.env.DB.prepare("SELECT nome, anonimizado FROM candidatos WHERE id = ?").bind(id).first<{ nome: string; anonimizado: number }>()
  if (!antes) throw naoEncontrado()
  const nome = b.nome ?? antes.nome
  const anon = b.anonimizado ?? antes.anonimizado === 1
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE candidatos SET nome = ?, nome_normalizado = ?, anonimizado = ?, atualizado_em = ? WHERE id = ?").bind(nome, normalizarNome(nome), anon ? 1 : 0, new Date().toISOString(), id),
    auditoria(c.env, c.get("admin"), "candidato_corrigido", "candidatos", id, { nome: antes.nome, anonimizado: antes.anonimizado === 1 }, { nome, anonimizado: anon }, b.justificativa),
  ])
  await tocarVersaoDados(c.env.DB)
  return c.body(null, 204)
})

// ───────────────────────────── Etapas ─────────────────────────────
const etapaBody = z.object({
  tipo: z.enum(TIPOS_ETAPA),
  nome: z.string().trim().min(2).max(120),
  descricao: z.string().trim().max(500).nullish(),
  ordem: z.number().int().min(0).max(999),
  cargos: z.array(z.enum(CARGOS)).min(1),
  dataInicio: dataIso.nullish(),
  dataFim: dataIso.nullish(),
  dataResultadoPrevista: dataIso.nullish(),
  status: z.enum(STATUS_ETAPA),
  publicacaoId: z.string().max(80).nullish(),
})

admin.get("/etapas", async (c) => {
  const ctx = await contexto(c.env)
  const r = await c.env.DB.prepare(
    `SELECT e.*, p.titulo AS publicacao_titulo FROM etapas e LEFT JOIN publicacoes p ON p.id = e.publicacao_id WHERE e.concurso_id = ? ORDER BY e.ordem`,
  )
    .bind(ctx.concurso.id)
    .all()
  return c.json(r.results)
})

admin.post("/etapas", async (c) => {
  const b = etapaBody.parse(await c.req.json())
  const ctx = await contexto(c.env)
  const id = novoId("etapa")
  await c.env.DB.batch([
    c.env.DB.prepare(
      "INSERT INTO etapas (id, concurso_id, tipo, nome, descricao, ordem, cargos, data_inicio, data_fim, data_resultado_prevista, status, publicacao_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(id, ctx.concurso.id, b.tipo, b.nome, b.descricao ?? null, b.ordem, b.cargos.join(";"), b.dataInicio ?? null, b.dataFim ?? null, b.dataResultadoPrevista ?? null, b.status, b.publicacaoId ?? null),
    auditoria(c.env, c.get("admin"), "etapa_criada", "etapas", id, null, b, null),
  ])
  await tocarVersaoDados(c.env.DB)
  return c.json({ id }, 201)
})

admin.patch("/etapas/:id", async (c) => {
  const b = etapaBody.parse(await c.req.json())
  const id = c.req.param("id")
  const antes = await c.env.DB.prepare("SELECT * FROM etapas WHERE id = ?").bind(id).first()
  if (!antes) throw naoEncontrado()
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE etapas SET tipo = ?, nome = ?, descricao = ?, ordem = ?, cargos = ?, data_inicio = ?, data_fim = ?, data_resultado_prevista = ?, status = ?, publicacao_id = ?, atualizado_em = ? WHERE id = ?",
    ).bind(b.tipo, b.nome, b.descricao ?? null, b.ordem, b.cargos.join(";"), b.dataInicio ?? null, b.dataFim ?? null, b.dataResultadoPrevista ?? null, b.status, b.publicacaoId ?? null, new Date().toISOString(), id),
    auditoria(c.env, c.get("admin"), "etapa_alterada", "etapas", id, antes, b, null),
  ])
  await tocarVersaoDados(c.env.DB)
  return c.body(null, 204)
})

admin.delete("/etapas/:id", async (c) => {
  const id = c.req.param("id")
  const uso = await c.env.DB.prepare("SELECT (SELECT COUNT(*) FROM importacoes WHERE etapa_id = ?) + (SELECT COUNT(*) FROM versoes_ranking WHERE etapa_id = ?) AS n").bind(id, id).first<{ n: number }>()
  if (uso && uso.n > 0) throw new ApiError(409, "Esta etapa já tem importações ou versões vinculadas e não pode ser excluída.", "em_uso")
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE publicacoes SET etapa_id = NULL WHERE etapa_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM etapas WHERE id = ?").bind(id),
    auditoria(c.env, c.get("admin"), "etapa_excluida", "etapas", id, null, null, null),
  ])
  await tocarVersaoDados(c.env.DB)
  return c.body(null, 204)
})

// ───────────────────────────── Publicações ─────────────────────────────
const publicacaoBody = z.object({
  titulo: z.string().trim().min(3).max(300),
  numero: z.string().trim().max(20).nullish(),
  data: dataIso,
  categoria: z.enum(CATEGORIAS_PUBLICACAO),
  etapaId: z.string().max(64).nullish(),
  cargos: z.array(z.enum(CARGOS)).min(1),
  descricao: z.string().trim().max(1000).nullish(),
  url: z
    .url()
    .max(500)
    .refine((u) => u.startsWith("https://"), "Use um link HTTPS.")
    .nullish(),
})

admin.get("/publicacoes", async (c) => {
  const ctx = await contexto(c.env)
  const r = await c.env.DB.prepare(
    `SELECT p.*, e.nome AS etapa_nome, (SELECT COUNT(*) FROM importacoes i WHERE i.publicacao_id = p.id AND i.status = 'publicada') AS importacoes
       FROM publicacoes p LEFT JOIN etapas e ON e.id = p.etapa_id WHERE p.concurso_id = ? ORDER BY p.data DESC, p.rowid DESC`,
  )
    .bind(ctx.concurso.id)
    .all()
  return c.json(r.results)
})

admin.post("/publicacoes", async (c) => {
  const b = publicacaoBody.parse(await c.req.json())
  const ctx = await contexto(c.env)
  const id = novoId("pub")
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO publicacoes (id, concurso_id, titulo, numero, data, categoria, etapa_id, cargos, descricao, url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(
      id,
      ctx.concurso.id,
      b.titulo,
      b.numero ?? null,
      b.data,
      b.categoria,
      b.etapaId ?? null,
      b.cargos.join(";"),
      b.descricao ?? null,
      b.url ?? null,
    ),
    auditoria(c.env, c.get("admin"), "publicacao_criada", "publicacoes", id, null, b, null),
  ])
  await tocarVersaoDados(c.env.DB)
  return c.json({ id }, 201)
})

admin.patch("/publicacoes/:id", async (c) => {
  const b = publicacaoBody.parse(await c.req.json())
  const id = c.req.param("id")
  const antes = await c.env.DB.prepare("SELECT * FROM publicacoes WHERE id = ?").bind(id).first()
  if (!antes) throw naoEncontrado()
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE publicacoes SET titulo = ?, numero = ?, data = ?, categoria = ?, etapa_id = ?, cargos = ?, descricao = ?, url = ? WHERE id = ?").bind(
      b.titulo,
      b.numero ?? null,
      b.data,
      b.categoria,
      b.etapaId ?? null,
      b.cargos.join(";"),
      b.descricao ?? null,
      b.url ?? null,
      id,
    ),
    auditoria(c.env, c.get("admin"), "publicacao_alterada", "publicacoes", id, antes, b, null),
  ])
  await tocarVersaoDados(c.env.DB)
  return c.body(null, 204)
})

admin.delete("/publicacoes/:id", async (c) => {
  const id = c.req.param("id")
  const uso = await c.env.DB.prepare("SELECT (SELECT COUNT(*) FROM importacoes WHERE publicacao_id = ?) + (SELECT COUNT(*) FROM versoes_ranking WHERE publicacao_id = ?) AS n").bind(id, id).first<{ n: number }>()
  if (uso && uso.n > 0) throw new ApiError(409, "Esta publicação é fonte de importações ou versões e não pode ser excluída.", "em_uso")
  const p = await c.env.DB.prepare("SELECT arquivo_key FROM publicacoes WHERE id = ?").bind(id).first<{ arquivo_key: string | null }>()
  if (p?.arquivo_key) await c.env.ARQUIVOS.delete(p.arquivo_key)
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE etapas SET publicacao_id = NULL WHERE publicacao_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM publicacoes WHERE id = ?").bind(id),
    auditoria(c.env, c.get("admin"), "publicacao_excluida", "publicacoes", id, null, null, null),
  ])
  await tocarVersaoDados(c.env.DB)
  return c.body(null, 204)
})

/** Guarda uma cópia do PDF oficial no R2 (o link público continua sendo o oficial). */
admin.post("/publicacoes/:id/arquivo", limiteCorpo(25 * 1024 * 1024), async (c) => {
  const id = c.req.param("id")
  const form = await c.req.formData()
  const arquivo = form.get("arquivo") as unknown
  if (!arquivo || typeof arquivo === "string" || typeof (arquivo as File).arrayBuffer !== "function") throw requisicaoInvalida("Envie um arquivo PDF.")
  const arquivoPdf = arquivo as File
  const bytes = await arquivoPdf.arrayBuffer()
  const cab = new Uint8Array(bytes.slice(0, 5))
  if (String.fromCharCode(...cab) !== "%PDF-") throw requisicaoInvalida("O arquivo não é um PDF válido.")
  const hash = await sha256(bytes)
  const key = `publicacoes/${id}/${hash.slice(0, 16)}.pdf`
  await c.env.ARQUIVOS.put(key, bytes, { httpMetadata: { contentType: "application/pdf" }, customMetadata: { nome: arquivoPdf.name.slice(0, 200), sha256: hash } })
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE publicacoes SET arquivo_key = ? WHERE id = ?").bind(key, id),
    auditoria(c.env, c.get("admin"), "publicacao_arquivo", "publicacoes", id, null, { key, sha256: hash, nome: arquivoPdf.name }, null),
  ])
  return c.json({ key, sha256: hash })
})

admin.get("/publicacoes/:id/arquivo", async (c) => {
  const p = await c.env.DB.prepare("SELECT arquivo_key FROM publicacoes WHERE id = ?").bind(c.req.param("id")).first<{ arquivo_key: string | null }>()
  if (!p?.arquivo_key) throw naoEncontrado("Nenhum arquivo armazenado.")
  const obj = await c.env.ARQUIVOS.get(p.arquivo_key)
  if (!obj) throw naoEncontrado("Arquivo não encontrado no armazenamento.")
  return new Response(obj.body, { headers: { "Content-Type": "application/pdf", "Cache-Control": "private, no-store", "Content-Disposition": "inline" } })
})

// ───────────────────────────── Versões e histórico ─────────────────────────────
admin.get("/versoes", async (c) => {
  const { cargo: slug } = z.object({ cargo: z.enum(CARGOS) }).parse(c.req.query())
  const ctx = await contexto(c.env)
  const cargo = cargoPorSlug(ctx, slug)
  const r = await c.env.DB.prepare(
    `SELECT v.id, v.numero, v.descricao, v.publicada_em, v.ativa, v.tipo_resultado, v.criado_por, v.restaurada_de, e.nome AS etapa, p.titulo AS publicacao,
            (SELECT numero FROM versoes_ranking r WHERE r.id = v.restaurada_de) AS restaurada_de_numero,
            json_extract(se.dados, '$.concorrendo') AS concorrendo
       FROM versoes_ranking v LEFT JOIN etapas e ON e.id = v.etapa_id LEFT JOIN publicacoes p ON p.id = v.publicacao_id
       LEFT JOIN snapshots_estatisticas se ON se.versao_id = v.id
      WHERE v.cargo_id = ? ORDER BY v.numero DESC`,
  )
    .bind(cargo.id)
    .all()
  return c.json(r.results)
})

admin.post("/versoes/:id/restaurar", exigirPapelAdmin, async (c) => {
  const b = z.object({ justificativa }).parse(await c.req.json())
  const ctx = await contexto(c.env)
  const v = await c.env.DB.prepare("SELECT cargo_id FROM versoes_ranking WHERE id = ?").bind(c.req.param("id")).first<{ cargo_id: string }>()
  if (!v) throw naoEncontrado("Versão não encontrada.")
  const cargo = ctx.cargos.find((k) => k.id === v.cargo_id)
  if (!cargo) throw naoEncontrado()
  return c.json(await restaurarVersao(c.env, ctx, cargo, c.get("admin"), c.req.param("id"), b.justificativa))
})

admin.get("/auditoria", async (c) => {
  const q = z.object({ pagina: z.coerce.number().int().min(1).default(1), entidade: z.string().max(40).optional() }).parse(c.req.query())
  const porPagina = 50
  const cond = q.entidade ? "WHERE entidade = ?" : ""
  const params = q.entidade ? [q.entidade] : []
  const [total, linhas] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM logs_auditoria ${cond}`).bind(...params),
    c.env.DB.prepare(`SELECT * FROM logs_auditoria ${cond} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...params, porPagina, (q.pagina - 1) * porPagina),
  ])
  return c.json({ total: Number((total!.results[0] as { n: number }).n), pagina: q.pagina, porPagina, linhas: linhas!.results })
})

// ───────────────────────────── Métricas ─────────────────────────────
admin.get("/metricas", async (c) => {
  const { periodo } = z.object({ periodo: z.enum(["24h", "7d", "30d", "90d"]).default("24h") }).parse(c.req.query())
  return c.json(await metricasAdmin(c.env, periodo))
})

// ───────────────────────────── Configurações ─────────────────────────────
admin.get("/configuracoes", async (c) => {
  const ctx = await contexto(c.env)
  const [confs, concursos, admins] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT chave, valor, atualizado_em FROM configuracoes WHERE chave IN ('exibir_nomes', 'turnstile_obrigatorio')"),
    c.env.DB.prepare("SELECT id, nome, ambiente, ativo, banca, orgao FROM concursos ORDER BY criado_em"),
    c.env.DB.prepare("SELECT id, email, nome, papel, ativo, ultimo_acesso_em, senha_hash IS NOT NULL AS login_configurado FROM administradores ORDER BY criado_em"),
  ])
  const conf = Object.fromEntries((confs!.results as { chave: string; valor: string }[]).map((r) => [r.chave, JSON.parse(r.valor)]))
  return c.json({
    exibirNomes: ctx.exibirNomes,
    turnstileObrigatorio: conf.turnstile_obrigatorio === true,
    concursos: concursos!.results,
    administradores: admins!.results,
    cargos: ctx.cargos.map((k) => ({ slug: k.slug, nome: k.nome, regras: k.regras })),
  })
})

admin.patch("/configuracoes", exigirPapelAdmin, async (c) => {
  const b = z.object({ exibirNomes: z.boolean().optional(), turnstileObrigatorio: z.boolean().optional() }).parse(await c.req.json())
  const agora = new Date().toISOString()
  const stmts: D1PreparedStatement[] = []
  const set = (chave: string, valor: boolean) =>
    stmts.push(
      c.env.DB.prepare("INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES (?, ?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em").bind(chave, JSON.stringify(valor), agora),
    )
  if (b.exibirNomes !== undefined) set("exibir_nomes", b.exibirNomes)
  if (b.turnstileObrigatorio !== undefined) set("turnstile_obrigatorio", b.turnstileObrigatorio)
  if (!stmts.length) throw requisicaoInvalida("Nada para alterar.")
  stmts.push(auditoria(c.env, c.get("admin"), "configuracoes_alteradas", "configuracoes", null, null, b, null))
  await c.env.DB.batch(stmts)
  await tocarVersaoDados(c.env.DB)
  return c.body(null, 204)
})

/** Troca o concurso exibido no site (ex.: da referência PCPE para o oficial PCAL). Encerra as sessões. */
admin.post("/concursos/:id/ativar", exigirPapelAdmin, async (c) => {
  const b = z.object({ justificativa }).parse(await c.req.json())
  const id = c.req.param("id")
  const existe = await c.env.DB.prepare("SELECT id FROM concursos WHERE id = ?").bind(id).first()
  if (!existe) throw naoEncontrado()
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE concursos SET ativo = CASE WHEN id = ? THEN 1 ELSE 0 END").bind(id),
    c.env.DB.prepare("UPDATE sessoes SET revogada_em = ? WHERE revogada_em IS NULL").bind(new Date().toISOString()),
    auditoria(c.env, c.get("admin"), "concurso_ativado", "concursos", id, null, null, b.justificativa),
  ])
  await tocarVersaoDados(c.env.DB)
  return c.body(null, 204)
})

const regrasBody = z.object({
  regras: z.object({
    pesos: z.object({ objetiva: z.number().int().min(0).max(10), discursiva: z.number().int().min(0).max(10) }),
    criteriosDesempate: z.array(z.enum(CRITERIOS_DESEMPATE)).max(4),
    vagas: z.object({ ampla: z.number().int().min(0).max(10000), negros: z.number().int().min(0).max(10000), pcd: z.number().int().min(0).max(10000) }),
    cadastroReserva: z.object({ ampla: z.number().int().min(0).max(10000), negros: z.number().int().min(0).max(10000), pcd: z.number().int().min(0).max(10000) }),
    reverterVagasNaoPreenchidas: z.boolean(),
  }),
  fonte: z.string().trim().max(300).nullish(),
  justificativa,
})

admin.put("/cargos/:slug/regras", exigirPapelAdmin, async (c) => {
  const b = regrasBody.parse(await c.req.json())
  const ctx = await contexto(c.env)
  const cargo = cargoPorSlug(ctx, c.req.param("slug"))
  return c.json(await recalcularComRegras(c.env, ctx, cargo, c.get("admin"), b.regras, b.fonte ?? null, b.justificativa))
})

admin.post("/administradores", exigirPapelAdmin, async (c) => {
  const b = z.object({ email: z.email().max(200).transform((e) => e.toLowerCase()), nome: z.string().trim().min(2).max(120), papel: z.enum(["admin", "editor"]) }).parse(await c.req.json())
  const id = novoId("adm")
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO administradores (id, email, nome, papel) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET nome = excluded.nome, papel = excluded.papel, ativo = 1").bind(id, b.email, b.nome, b.papel),
    auditoria(c.env, c.get("admin"), "admin_incluido", "administradores", b.email, null, { nome: b.nome, papel: b.papel }, null),
  ])
  return c.body(null, 204)
})

/** Link de primeiro acesso ou redefinição do login próprio (senha + 2FA), válido por 48 h. */
admin.post("/administradores/:id/convite", exigirPapelAdmin, async (c) => {
  if (modoAuthAdmin(c.env) !== "senha") throw new ApiError(409, "O login por senha não está ativo neste ambiente.", "login_indisponivel")
  const id = c.req.param("id")
  const alvo = await c.env.DB.prepare("SELECT id FROM administradores WHERE id = ? AND ativo = 1").bind(id).first<{ id: string }>()
  if (!alvo) throw naoEncontrado("Administrador não encontrado ou inativo.")
  const token = await gerarConvite(c.env, id)
  await auditoria(c.env, c.get("admin"), "convite_gerado", "administradores", id, null, null, null).run()
  return c.json({ url: `${new URL(c.req.url).origin}/admin/configurar?token=${token}`, validadeHoras: CONVITE_HORAS })
})

admin.patch("/administradores/:id", exigirPapelAdmin, async (c) => {
  const b = z.object({ ativo: z.boolean().optional(), papel: z.enum(["admin", "editor"]).optional() }).parse(await c.req.json())
  const id = c.req.param("id")
  if (id === c.get("admin").id) throw new ApiError(409, "Você não pode alterar o próprio acesso.", "proprio")
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE administradores SET ativo = COALESCE(?, ativo), papel = COALESCE(?, papel) WHERE id = ?").bind(b.ativo === undefined ? null : b.ativo ? 1 : 0, b.papel ?? null, id),
    auditoria(c.env, c.get("admin"), "admin_alterado", "administradores", id, null, b, null),
  ])
  return c.body(null, 204)
})
