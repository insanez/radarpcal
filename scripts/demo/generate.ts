/**
 * Gera o conjunto de dados FICTÍCIOS e executa o mesmo pipeline de publicação da API,
 * produzindo um relatório das versões geradas. Saída em scripts/demo/out/.
 *
 * Uso: pnpm demo:generate [--seed 20260001] [--por-cargo 1500]
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { DEMO_SEED, gerarDemo } from "../../packages/shared/src/demo"
import { aplicarImportacao, processarVersao, validarRegistros, type EstadoCandidato } from "../../packages/shared/src/pipeline"
import { formatScore } from "../../packages/shared/src/decimal"

const args = process.argv.slice(2)
const arg = (k: string, d: number) => {
  const i = args.indexOf(k)
  return i >= 0 ? Number(args[i + 1]) : d
}
const seed = arg("--seed", DEMO_SEED)
const porCargo = arg("--por-cargo", 1500)

const demo = gerarDemo(seed, porCargo)
const out = join(dirname(fileURLToPath(import.meta.url)), "out")
mkdirSync(out, { recursive: true })
writeFileSync(join(out, "demo.json"), JSON.stringify(demo))

for (const cargo of demo.cargos) {
  const idPorInscricao = new Map(demo.candidatos.filter((c) => c.cargo === cargo.slug).map((c) => [c.inscricao, c.id]))
  let estado: EstadoCandidato[] = []
  console.log(`\n== ${cargo.nome} ==`)
  for (const imp of demo.importacoes.filter((i) => i.cargo === cargo.slug)) {
    const v = validarRegistros(imp.registros, cargo.limites)
    const { novoEstado, previa } = aplicarImportacao(estado, v, {
      exigirNomeParaNovos: true,
      gerarId: (insc) => idPorInscricao.get(insc)!,
    })
    estado = novoEstado
    const { estatisticas } = processarVersao(estado, cargo.regras)
    const corte = estatisticas.cortes.find((c) => c.modalidade === "ampla")
    console.log(
      `${imp.publicacaoId.padEnd(15)} novos=${previa.novos.length} notas=${previa.notasAlteradas.length} elim=${previa.eliminacoes.length} reint=${previa.reintegracoes.length} naoLoc=${previa.naoLocalizados.length} inconsist=${previa.inconsistentes.length} | concorrendo=${estatisticas.concorrendo} corteAmpla=${formatScore(corte?.imediatas)} empates=${estatisticas.empatesPendentes}`,
    )
  }
}
console.log("\nInscrições de teste:")
for (const t of demo.inscricoesTeste) console.log(`  ${t.cargo.padEnd(9)} ${t.inscricao}  ${t.perfil}`)
console.log(`\nArquivo: ${join(out, "demo.json")}`)
