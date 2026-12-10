/**
 * Gera scripts/referencia/pcpe2023/out/seed.sql com o ambiente de REFERÊNCIA (PCPE 2023, dados reais).
 *
 * Executa, passo a passo, exatamente o pipeline que a API usa ao aprovar uma importação no painel:
 * validação → prévia → decisão sobre não localizados → recálculo → snapshot → estatísticas.
 *
 * Pré-requisito: python3 scripts/referencia/preparar_pcpe.py (baixa os editais e converte as listas).
 *
 * Uso:
 *   pnpm referencia:seed            # gera o SQL
 *   pnpm db:seed:referencia         # gera e aplica no D1 local
 */
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { CargoSlug, RegrasClassificacao, TipoEtapa, TipoResultado } from "../../packages/shared/src"
import {
  aplicarImportacao,
  validarRegistros,
  versoesDeReferencia,
  type AcaoNaoLocalizados,
  type EstadoCandidato,
  type LimitesNotas,
  type RegistroBruto,
} from "../../packages/shared/src/pipeline"
import { montarPublicacao, stmtParaSql, type Stmt } from "../../apps/api/src/services/publicar"

interface Manifesto {
  concurso: { id: string; slug: string; nome: string; orgao: string; banca: string }
  cargos: { slug: CargoSlug; nome: string; limites: LimitesNotas; regras: RegrasClassificacao; fonteRegras: string }[]
  etapas: { id: string; tipo: TipoEtapa; nome: string; cargos: CargoSlug[]; editalResultado: number; descricao: string }[]
  passos: {
    edital: number
    cargos: CargoSlug[]
    etapa: string
    tipoResultado: TipoResultado
    acaoNaoLocalizados: AcaoNaoLocalizados
    notasMinimas?: { objetiva?: number; discursiva?: number }
    titulo: string
    fundamento?: string
  }[]
}
interface Publicacao {
  id: string
  numero: string | null
  titulo: string
  data: string
  categoria: string
  url: string
  arquivo: string
}
interface ArquivoPasso {
  passo: number
  origem: { arquivo: string; edital: number; data: string; url: string; listas: unknown[] }
  cargo: CargoSlug
  registros: RegistroBruto[]
}

const base = join(dirname(fileURLToPath(import.meta.url)), "pcpe2023")
const outDir = join(base, "out")
if (!existsSync(join(outDir, "publicacoes.json"))) {
  console.error("Execute antes: python3 scripts/referencia/preparar_pcpe.py")
  process.exit(1)
}
const m = JSON.parse(readFileSync(join(base, "manifesto.json"), "utf8")) as Manifesto
const publicacoes = JSON.parse(readFileSync(join(outDir, "publicacoes.json"), "utf8")) as Publicacao[]
const C = m.concurso.id
const out: string[] = []
const push = (s: Stmt) => out.push(stmtParaSql(s))
const cargoId = (slug: string) => `cargo_pcpe_${slug}`
/** Ids não derivam de forma reversível da inscrição (nunca expomos a inscrição completa). */
const idCandidato = (inscricao: string) => "cpe_" + createHash("sha256").update(`pcpe2023:${inscricao}`).digest("hex").slice(0, 20)

const pubDoEdital = (n: number) => {
  const p = publicacoes.find((x) => x.numero === String(n))
  if (!p) throw new Error(`Publicação do Edital nº ${n} não encontrada`)
  return p
}

// Limpeza apenas deste concurso (ordem respeita as chaves estrangeiras).
const doConc = `(SELECT id FROM cargos WHERE concurso_id = '${C}')`
out.push(
  `DELETE FROM sessoes WHERE cargo_id IN ${doConc};`,
  `DELETE FROM snapshots_estatisticas WHERE versao_id IN (SELECT id FROM versoes_ranking WHERE cargo_id IN ${doConc});`,
  `DELETE FROM snapshots_classificacao WHERE versao_id IN (SELECT id FROM versoes_ranking WHERE cargo_id IN ${doConc});`,
  `DELETE FROM versoes_ranking WHERE cargo_id IN ${doConc};`,
  `DELETE FROM registros_importados WHERE importacao_id IN (SELECT id FROM importacoes WHERE concurso_id = '${C}');`,
  `DELETE FROM importacoes WHERE concurso_id = '${C}';`,
  `DELETE FROM candidatos WHERE concurso_id = '${C}';`,
  `DELETE FROM regras_classificacao WHERE cargo_id IN ${doConc};`,
  `UPDATE etapas SET publicacao_id = NULL WHERE concurso_id = '${C}';`,
  `DELETE FROM publicacoes WHERE concurso_id = '${C}';`,
  `DELETE FROM etapas WHERE concurso_id = '${C}';`,
  `DELETE FROM cargos WHERE concurso_id = '${C}';`,
  `DELETE FROM concursos WHERE id = '${C}';`,
  // A referência substitui a demonstração como concurso ativo, mas nunca um concurso oficial.
  `UPDATE concursos SET ativo = 0 WHERE ambiente = 'demonstracao' AND NOT EXISTS (SELECT 1 FROM concursos WHERE ativo = 1 AND ambiente = 'oficial');`,
)
push({
  sql: "INSERT INTO concursos (id, slug, nome, orgao, banca, ambiente, acesso_livre, ativo) VALUES (?, ?, ?, ?, ?, 'referencia', 1, CASE WHEN EXISTS (SELECT 1 FROM concursos WHERE ativo = 1) THEN 0 ELSE 1 END)",
  params: [C, m.concurso.slug, m.concurso.nome, m.concurso.orgao, m.concurso.banca],
})
m.cargos.forEach((c, i) => {
  push({
    sql: "INSERT INTO cargos (id, concurso_id, slug, nome, nota_objetiva_max, nota_discursiva_max, ordem) VALUES (?, ?, ?, ?, ?, ?, ?)",
    params: [cargoId(c.slug), C, c.slug, c.nome, c.limites.objetivaMax, c.limites.discursivaMax, i],
  })
  push({
    sql: "INSERT INTO regras_classificacao (id, cargo_id, regras, fonte, criado_por, criado_em) VALUES (?, ?, ?, ?, 'sistema', '2023-12-22T12:00:00.000Z')",
    params: [`regras_pcpe_${c.slug}`, cargoId(c.slug), JSON.stringify(c.regras), c.fonteRegras],
  })
})

const etapaDaPublicacao = new Map<string, string>()
for (const p of m.passos) etapaDaPublicacao.set(pubDoEdital(p.edital).id, p.etapa)
for (const p of publicacoes) {
  push({
    sql: "INSERT INTO publicacoes (id, concurso_id, titulo, numero, data, categoria, etapa_id, cargos, descricao, url) VALUES (?, ?, ?, ?, ?, ?, NULL, 'agente;escrivao', NULL, ?)",
    params: [p.id, C, p.titulo, p.numero, p.data, p.categoria, p.url],
  })
}
m.etapas.forEach((e, i) => {
  const pub = pubDoEdital(e.editalResultado)
  push({
    sql: "INSERT INTO etapas (id, concurso_id, tipo, nome, descricao, ordem, cargos, data_inicio, data_fim, data_resultado_prevista, status, publicacao_id) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, 'concluida', ?)",
    params: [e.id, C, e.tipo, e.nome, e.descricao, i + 1, e.cargos.join(";"), pub.data, pub.id],
  })
})
for (const [pubId, etapaId] of etapaDaPublicacao) {
  push({ sql: "UPDATE publicacoes SET etapa_id = ? WHERE id = ?", params: [etapaId, pubId] })
}
out.push(
  `INSERT INTO configuracoes (chave, valor) VALUES ('exibir_nomes', 'true') ON CONFLICT(chave) DO NOTHING;`,
  `INSERT INTO configuracoes (chave, valor) VALUES ('turnstile_obrigatorio', 'false') ON CONFLICT(chave) DO NOTHING;`,
)

let versaoDados = Math.floor(Date.now() / 1000)
const exemplos: string[] = []
for (const cargo of m.cargos) {
  let estado: EstadoCandidato[] = []
  let anteriores = new Map<string, number | null>()
  // Versões já geradas (para a variação por etapa) e as posições de cada uma.
  const versoesGeradas: { id: string; numero: number; etapaId: string | null }[] = []
  const posicoesPorVersao = new Map<string, Map<string, number | null>>()
  let numero = 0
  m.passos.forEach((passo, idx) => {
    if (!passo.cargos.includes(cargo.slug)) return
    numero++
    const arq = JSON.parse(readFileSync(join(outDir, `passo-${String(idx + 1).padStart(2, "0")}-${cargo.slug}.json`), "utf8")) as ArquivoPasso
    const pub = pubDoEdital(passo.edital)
    const etapa = m.etapas.find((e) => e.id === passo.etapa)!
    const publicadaEm = `${pub.data}T12:${String(idx).padStart(2, "0")}:00.000Z`
    const validacao = validarRegistros(arq.registros, cargo.limites)
    if (validacao.inconsistentes.length) {
      console.warn(`! passo ${idx + 1} ${cargo.slug}: ${validacao.inconsistentes.length} inconsistências`, validacao.inconsistentes.slice(0, 3))
    }
    const { novoEstado, previa } = aplicarImportacao(estado, validacao, {
      exigirNomeParaNovos: true,
      gerarId: idCandidato,
      acaoNaoLocalizados: passo.acaoNaoLocalizados,
      notasMinimas: passo.notasMinimas,
    })
    const versaoId = `ver_pcpe_${cargo.slug}_${String(numero).padStart(2, "0")}`
    const importacaoId = `imp_pcpe_${cargo.slug}_${String(numero).padStart(2, "0")}`
    push({
      sql: "INSERT INTO importacoes (id, concurso_id, cargo_id, etapa_id, publicacao_id, tipo_resultado, formato, arquivo_nome, arquivo_hash, status, previa, total_registros, criado_por, criado_em, publicada_em, versao_id) VALUES (?, ?, ?, ?, ?, ?, 'json', ?, ?, 'publicada', NULL, ?, 'sistema', ?, ?, ?)",
      params: [importacaoId, C, cargoId(cargo.slug), etapa.id, pub.id, passo.tipoResultado, arq.origem.arquivo, createHash("sha256").update(JSON.stringify(arq.registros)).digest("hex"), arq.registros.length, publicadaEm, publicadaEm, versaoId],
    })
    const { stmts, classificacoesAlteradas } = montarPublicacao({
      concursoId: C,
      cargoId: cargoId(cargo.slug),
      versaoId,
      numero,
      descricao: passo.titulo,
      publicadaEm,
      criadoPor: "sistema",
      importacaoId,
      publicacao: { id: pub.id, titulo: pub.titulo, url: pub.url, data: pub.data },
      etapa: { id: etapa.id, nome: etapa.nome, tipo: etapa.tipo },
      tipoResultado: passo.tipoResultado,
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
    push({
      sql: "UPDATE importacoes SET previa = ? WHERE id = ?",
      params: [
        JSON.stringify({
          novos: previa.novos.length,
          existentes: previa.existentes,
          duplicados: previa.duplicados.length,
          notasAlteradas: previa.notasAlteradas.length,
          classificacoesAlteradas,
          eliminacoes: previa.eliminacoes.length,
          eliminacoesPorNotaMinima: previa.eliminacoesPorNotaMinima,
          reintegracoes: previa.reintegracoes.length,
          inconsistentes: previa.inconsistentes.length,
          naoLocalizados: previa.naoLocalizados.length,
          acaoNaoLocalizados: previa.acaoNaoLocalizados,
          pendentesRevisao: previa.pendentesRevisao.length,
          totalRegistros: previa.totalRegistros,
          fundamento: passo.fundamento ?? null,
        }),
        importacaoId,
      ],
    })
    const ativos = novoEstado.filter((c) => c.situacao === "ativo" || c.situacao === "reintegrado").length
    console.log(
      `${cargo.slug.padEnd(8)} v${String(numero).padStart(2)} ed${String(passo.edital).padEnd(3)} ${passo.titulo.padEnd(52)} ` +
        `novos=${previa.novos.length} elim=${previa.eliminacoes.length} reint=${previa.reintegracoes.length} concorrendo=${ativos}`,
    )
    estado = novoEstado
    const snap = stmts.filter((s) => s.sql.includes("INSERT INTO snapshots_classificacao"))
    anteriores = new Map()
    for (const s of snap) for (const l of JSON.parse(s.params[1] as string) as { c: string; p: number | null }[]) anteriores.set(l.c, l.p)
    versoesGeradas.push({ id: versaoId, numero, etapaId: etapa.id })
    posicoesPorVersao.set(versaoId, anteriores)
  })

  // Inscrições de exemplo para testes locais (arquivo fora do Git; nunca exibidas no site).
  const perfis: [string, (c: EstadoCandidato) => boolean][] = [
    ["aprovado (resultado final)", (c) => c.classificacaoOficial !== null && c.situacao !== "eliminado" && c.classificacaoOficial <= 20],
    ["PcD com classificação própria", (c) => c.classificacaoOficialPcd !== null],
    ["classificado na 1ª etapa, fora das vagas", (c) => c.classificacaoOficial !== null && c.classificacaoOficial > 600],
    ["eliminado em fase posterior", (c) => c.situacao === "eliminado" && c.notaDiscursiva !== null && c.notaDiscursiva >= 1200],
    ["eliminado na discursiva", (c) => c.situacao === "eliminado" && c.notaDiscursiva !== null && c.notaDiscursiva < 1200],
    ["sub judice", (c) => c.subJudice],
  ]
  for (const [perfil, f] of perfis) {
    const c = estado.find(f)
    if (c) exemplos.push(`| ${cargo.nome} | \`${c.inscricao}\` | ${perfil} |`)
  }
}
push({
  sql: "INSERT INTO logs_auditoria (ator_tipo, ator_id, acao, entidade, entidade_id, justificativa) VALUES ('sistema', 'seed', 'seed_referencia', 'concursos', ?, ?)",
  params: [C, "Carga do ambiente de referência com os editais reais do concurso PCPE 2023 (Cebraspe)"],
})

writeFileSync(join(outDir, "seed.sql"), out.join("\n") + "\n")
writeFileSync(join(outDir, "inscricoes-teste.md"), "| Cargo | Inscrição | Perfil |\n|---|---|---|\n" + exemplos.join("\n") + "\n")
console.log(`seed.sql gerado com ${out.length} instruções em ${outDir}`)
