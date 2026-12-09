/**
 * Gera a migration com os dados oficiais do concurso PCAL 2026 a partir de `manifesto.json`.
 *
 *   pnpm oficial:pcal2026            -> reescreve migrations/0002_pcal2026_dados.sql
 *   pnpm oficial:pcal2026 0005_nome  -> escreve em outra migration (use para atualizações futuras
 *                                       depois que a 0002 já foi aplicada em produção)
 *
 * O concurso entra como ambiente "oficial", sem acesso livre: enquanto não houver candidatos
 * importados, qualquer pessoa entra sem inscrição e vê os dados do edital ("Aguardando
 * publicação" onde faltar resultado). Depois do primeiro resultado, o acesso exige inscrição.
 * O concurso padrão da área administrativa continua sendo o configurado em Admin → Configurações.
 *
 * O SQL é idempotente (apaga e recria publicações, etapas e regras deste concurso), então
 * pode ser usado para atualizações enquanto não houver candidatos importados.
 */
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const aqui = path.dirname(fileURLToPath(import.meta.url))
const raiz = path.resolve(aqui, "../../..")
const m = JSON.parse(readFileSync(path.join(aqui, "manifesto.json"), "utf8"))

const q = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL"
  if (typeof v === "number") return String(v)
  if (typeof v === "boolean") return v ? "1" : "0"
  return `'${String(v).replace(/'/g, "''")}'`
}

const C = m.concurso.id as string
const cargoId = (slug: string) => `pcal26-cargo-${slug}`
const todos = m.cargos.map((c: { slug: string }) => c.slug).join(";")

const sql: string[] = [
  "-- Gerado por scripts/oficial/pcal2026/gerar-migracao.ts a partir de manifesto.json. Não edite à mão.",
  "-- Concurso PCAL 2026 (Cebraspe, PC_AL_26): dados oficiais publicados até " + m.info.atualizadoEm + ".",
  `DELETE FROM etapas WHERE concurso_id = ${q(C)};`,
  `DELETE FROM publicacoes WHERE concurso_id = ${q(C)};`,
  `DELETE FROM regras_classificacao WHERE cargo_id IN (SELECT id FROM cargos WHERE concurso_id = ${q(C)});`,
  `INSERT INTO concursos (id, slug, nome, orgao, banca, ambiente, ativo, acesso_livre, info) VALUES (${q(C)}, ${q(m.concurso.slug)}, ${q(m.concurso.nome)}, ${q(m.concurso.orgao)}, ${q(m.concurso.banca)}, 'oficial', 0, 0, ${q(JSON.stringify(m.info))})
  ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, orgao = excluded.orgao, banca = excluded.banca, info = excluded.info;`,
]

m.cargos.forEach((c: { slug: string; nome: string; limites: { objetivaMax: number; discursivaMax: number }; regras: unknown; fonteRegras: string }, i: number) => {
  sql.push(
    `INSERT INTO cargos (id, concurso_id, slug, nome, nota_objetiva_max, nota_discursiva_max, ordem) VALUES (${q(cargoId(c.slug))}, ${q(C)}, ${q(c.slug)}, ${q(c.nome)}, ${c.limites.objetivaMax}, ${c.limites.discursivaMax}, ${i})
  ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, nota_objetiva_max = excluded.nota_objetiva_max, nota_discursiva_max = excluded.nota_discursiva_max;`,
    `INSERT INTO regras_classificacao (id, cargo_id, regras, fonte, criado_por) VALUES (${q(`pcal26-regras-${c.slug}`)}, ${q(cargoId(c.slug))}, ${q(JSON.stringify(c.regras))}, ${q(c.fonteRegras)}, 'manifesto-pcal2026');`,
  )
})

for (const p of m.publicacoes) {
  sql.push(
    `INSERT INTO publicacoes (id, concurso_id, titulo, numero, data, categoria, etapa_id, cargos, descricao, url) VALUES (${q(p.id)}, ${q(C)}, ${q(p.titulo)}, ${q(p.numero)}, ${q(p.data)}, ${q(p.categoria)}, ${q(p.etapa ?? null)}, ${q((p.cargos ?? []).join(";") || todos)}, ${q(p.descricao)}, ${q(m.concurso.cdn + p.arquivo)});`,
  )
}

m.etapas.forEach((e: Record<string, string | undefined>, i: number) => {
  sql.push(
    `INSERT INTO etapas (id, concurso_id, tipo, nome, descricao, ordem, cargos, data_inicio, data_fim, data_resultado_prevista, status, publicacao_id) VALUES (${q(e.id)}, ${q(C)}, ${q(e.tipo)}, ${q(e.nome)}, ${q(e.descricao)}, ${i + 1}, ${q(e.cargos ?? todos)}, ${q(e.dataInicio)}, ${q(e.dataFim)}, ${q(e.dataResultadoPrevista)}, ${q(e.status ?? "aguardando")}, ${q(e.publicacao)});`,
  )
})

sql.push(
  `INSERT INTO logs_auditoria (ator_tipo, ator_id, acao, entidade, entidade_id, justificativa) VALUES ('sistema', 'migration', 'cadastro_pcal2026', 'concursos', ${q(C)}, ${q(`Dados oficiais publicados até ${m.info.atualizadoEm} em ${m.info.paginaOficial}`)});`,
  // Invalida o cache de contexto dos Workers.
  "UPDATE configuracoes SET valor = json(CAST(valor AS INTEGER) + 1) WHERE chave = 'versao_dados';",
)

const destino = process.argv[2] ?? "0002_pcal2026_dados"
const arquivo = path.join(raiz, "migrations", `${destino}.sql`)
writeFileSync(arquivo, sql.join("\n") + "\n")
console.log(`Gravado ${path.relative(raiz, arquivo)} (${m.publicacoes.length} publicações, ${m.etapas.length} etapas)`)
