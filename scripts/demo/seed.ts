/**
 * Gera scripts/demo/out/seed.sql com o ambiente de DEMONSTRAÇÃO (dados fictícios),
 * executando exatamente o mesmo pipeline de publicação usado pela API.
 *
 * Uso:
 *   pnpm demo:seed                    # gera o arquivo
 *   pnpm db:seed:local                # gera e aplica no D1 local
 *
 * O seed recusa-se a rodar sobre um concurso "oficial": ele apaga e recria apenas
 * o concurso de demonstração (slug pcal-2026-demo).
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { DEMO_SEED, gerarDemo } from "../../packages/shared/src/demo"
import { aplicarImportacao, validarRegistros, versoesDeReferencia, type EstadoCandidato } from "../../packages/shared/src/pipeline"
import { montarPublicacao, stmtParaSql, type Stmt } from "../../apps/api/src/services/publicar"

const demo = gerarDemo(DEMO_SEED, 1500)
const concursoId = "conc_demo"
const out: string[] = []
const push = (s: Stmt) => out.push(stmtParaSql(s))

// Limpeza apenas do concurso de demonstração (ordem respeita as chaves estrangeiras).
const doDemo = `(SELECT id FROM cargos WHERE concurso_id = '${concursoId}')`
out.push(
  `DELETE FROM sessoes WHERE cargo_id IN ${doDemo};`,
  `DELETE FROM snapshots_estatisticas WHERE versao_id IN (SELECT id FROM versoes_ranking WHERE cargo_id IN ${doDemo});`,
  `DELETE FROM snapshots_classificacao WHERE versao_id IN (SELECT id FROM versoes_ranking WHERE cargo_id IN ${doDemo});`,
  `DELETE FROM versoes_ranking WHERE cargo_id IN ${doDemo};`,
  `DELETE FROM registros_importados WHERE importacao_id IN (SELECT id FROM importacoes WHERE concurso_id = '${concursoId}');`,
  `DELETE FROM importacoes WHERE concurso_id = '${concursoId}';`,
  `DELETE FROM candidatos WHERE concurso_id = '${concursoId}';`,
  `DELETE FROM regras_classificacao WHERE cargo_id IN ${doDemo};`,
  `UPDATE etapas SET publicacao_id = NULL WHERE concurso_id = '${concursoId}';`,
  `DELETE FROM publicacoes WHERE concurso_id = '${concursoId}';`,
  `DELETE FROM etapas WHERE concurso_id = '${concursoId}';`,
  `DELETE FROM cargos WHERE concurso_id = '${concursoId}';`,
  `DELETE FROM concursos WHERE id = '${concursoId}';`,
)

// Só ativa a demonstração se não houver concurso oficial ativo.
push({
  sql: "INSERT INTO concursos (id, slug, nome, orgao, banca, ambiente, ativo) VALUES (?, ?, ?, ?, ?, 'demonstracao', CASE WHEN EXISTS (SELECT 1 FROM concursos WHERE ativo = 1) THEN 0 ELSE 1 END)",
  params: [concursoId, demo.concurso.slug, demo.concurso.nome, demo.concurso.orgao, demo.concurso.banca],
})
const cargoId = (slug: string) => `cargo_demo_${slug}`
demo.cargos.forEach((c, i) => {
  push({
    sql: "INSERT INTO cargos (id, concurso_id, slug, nome, nota_objetiva_max, nota_discursiva_max, ordem) VALUES (?, ?, ?, ?, ?, ?, ?)",
    params: [cargoId(c.slug), concursoId, c.slug, c.nome, c.limites.objetivaMax, c.limites.discursivaMax, i],
  })
  push({
    sql: "INSERT INTO regras_classificacao (id, cargo_id, regras, fonte, criado_por, criado_em) VALUES (?, ?, ?, ?, 'sistema', '2026-03-10T00:00:00.000Z')",
    params: [`regras_demo_${c.slug}`, cargoId(c.slug), JSON.stringify(c.regras), "Regras FICTÍCIAS de demonstração"],
  })
})
for (const p of demo.publicacoes) {
  push({
    sql: "INSERT INTO publicacoes (id, concurso_id, titulo, numero, data, categoria, etapa_id, cargos, descricao, url) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)",
    params: [p.id, concursoId, p.titulo, p.numero, p.data, p.categoria, p.cargos.join(";"), p.descricao, p.url],
  })
}
for (const e of demo.etapas) {
  push({
    sql: "INSERT INTO etapas (id, concurso_id, tipo, nome, descricao, ordem, cargos, data_inicio, data_fim, data_resultado_prevista, status, publicacao_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    params: [e.id, concursoId, e.tipo, e.nome, e.descricao, e.ordem, e.cargos.join(";"), e.dataInicio, e.dataFim, e.dataResultadoPrevista, e.status, e.publicacaoId],
  })
}
for (const p of demo.publicacoes) {
  if (p.etapaTipo) out.push(`UPDATE publicacoes SET etapa_id = 'etapa-${p.etapaTipo}' WHERE id = '${p.id}';`)
}
out.push(
  `INSERT INTO configuracoes (chave, valor) VALUES ('exibir_nomes', 'true') ON CONFLICT(chave) DO NOTHING;`,
  `INSERT INTO configuracoes (chave, valor) VALUES ('turnstile_obrigatorio', 'false') ON CONFLICT(chave) DO NOTHING;`,
)
// Inscrições de teste exibidas na tela de acesso APENAS no ambiente de demonstração.
push({
  sql: "INSERT INTO configuracoes (chave, valor) VALUES ('inscricoes_demo', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
  params: [JSON.stringify(demo.inscricoesTeste)],
})

let versaoDados = 1
for (const cargo of demo.cargos) {
  const idPorInscricao = new Map(demo.candidatos.filter((c) => c.cargo === cargo.slug).map((c) => [c.inscricao, c.id]))
  let estado: EstadoCandidato[] = []
  let anteriores = new Map<string, number | null>()
  // Versões já geradas (para a variação por etapa) e as posições de cada uma.
  const versoesGeradas: { id: string; numero: number; etapaId: string | null }[] = []
  const posicoesPorVersao = new Map<string, Map<string, number | null>>()
  let numero = 0
  for (const imp of demo.importacoes.filter((i) => i.cargo === cargo.slug)) {
    numero++
    const pub = demo.publicacoes.find((p) => p.id === imp.publicacaoId)!
    const etapa = demo.etapas.find((e) => e.tipo === imp.etapaTipo)!
    const validacao = validarRegistros(imp.registros, cargo.limites)
    const { novoEstado, previa } = aplicarImportacao(estado, validacao, { exigirNomeParaNovos: true, gerarId: (i) => idPorInscricao.get(i)! })
    const versaoId = `ver_demo_${cargo.slug}_${String(numero).padStart(2, "0")}`
    push({
      sql: "INSERT INTO importacoes (id, concurso_id, cargo_id, etapa_id, publicacao_id, tipo_resultado, formato, arquivo_nome, arquivo_hash, status, previa, total_registros, criado_por, criado_em, publicada_em, versao_id) VALUES (?, ?, ?, ?, ?, ?, 'json', ?, ?, 'publicada', NULL, ?, 'sistema', ?, ?, ?)",
      params: [imp.id, concursoId, cargoId(cargo.slug), etapa.id, pub.id, imp.tipoResultado, `${imp.id}.json`, imp.id, imp.registros.length, imp.publicadaEm, imp.publicadaEm, versaoId],
    })
    const { stmts, classificacoesAlteradas } = montarPublicacao({
      concursoId,
      cargoId: cargoId(cargo.slug),
      versaoId,
      numero,
      descricao: pub.titulo,
      publicadaEm: imp.publicadaEm,
      criadoPor: "sistema",
      importacaoId: imp.id,
      publicacao: { id: pub.id, titulo: pub.titulo, url: pub.url, data: pub.data },
      etapa: { id: etapa.id, nome: etapa.nome, tipo: etapa.tipo },
      tipoResultado: imp.tipoResultado,
      regras: cargo.regras,
      estadoAnterior: estado,
      novoEstado,
      previa,
      posicoesAnteriores: anteriores,
      posicoesReferencia: (() => {
        const ref = versoesDeReferencia(versoesGeradas, etapa.id)
        return {
          etapaAnterior: ref.etapaAnterior ? posicoesPorVersao.get(ref.etapaAnterior)! : null,
          primeiraEtapa: ref.primeiraEtapa ? posicoesPorVersao.get(ref.primeiraEtapa)! : null,
        }
      })(),
      versaoDadosNova: versaoDados++,
    })
    stmts.forEach(push)
    previa.classificacoesAlteradas = classificacoesAlteradas
    out.push(stmtParaSql({ sql: "UPDATE importacoes SET previa = ? WHERE id = ?", params: [JSON.stringify(resumoPrevia(previa)), imp.id] }))
    estado = novoEstado
    // Posições desta versão viram as "anteriores" da próxima.
    const snap = stmts.filter((s) => s.sql.includes("INSERT INTO snapshots_classificacao"))
    anteriores = new Map()
    for (const s of snap) for (const l of JSON.parse(s.params[1] as string) as { c: string; p: number | null }[]) anteriores.set(l.c, l.p)
    versoesGeradas.push({ id: versaoId, numero, etapaId: etapa.id })
    posicoesPorVersao.set(versaoId, anteriores)
  }
}
push({
  sql: "INSERT INTO logs_auditoria (ator_tipo, ator_id, acao, entidade, entidade_id, justificativa) VALUES ('sistema', 'seed', 'seed_demonstracao', 'concursos', ?, ?)",
  params: [concursoId, "Carga do ambiente de demonstração com dados fictícios"],
})

function resumoPrevia(p: ReturnType<typeof aplicarImportacao>["previa"]) {
  return {
    novos: p.novos.length,
    existentes: p.existentes,
    duplicados: p.duplicados.length,
    notasAlteradas: p.notasAlteradas.length,
    classificacoesAlteradas: p.classificacoesAlteradas,
    eliminacoes: p.eliminacoes.length,
    reintegracoes: p.reintegracoes.length,
    inconsistentes: p.inconsistentes.length,
    naoLocalizados: p.naoLocalizados.length,
    pendentesRevisao: p.pendentesRevisao.length,
    totalRegistros: p.totalRegistros,
  }
}

const dir = join(dirname(fileURLToPath(import.meta.url)), "out")
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, "seed.sql"), out.join("\n") + "\n")
writeFileSync(
  join(dir, "inscricoes-teste.md"),
  demo.inscricoesTeste.map((t) => `| ${t.cargo === "agente" ? "Agente" : "Escrivão"} | \`${t.inscricao}\` | ${t.perfil} |`).join("\n") + "\n",
)
console.log(`seed.sql gerado com ${out.length} instruções em ${dir}`)
