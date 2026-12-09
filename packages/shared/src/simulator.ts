/**
 * Simulador de classificação — executado inteiramente no navegador.
 * As projeções são simulações matemáticas, não probabilidades de aprovação.
 */

export interface SimulacaoEntrada {
  posicaoAtual: number
  limiteReferencia: number
  /** Taxa estimada de eliminação dos candidatos à frente, de 0 a 100. */
  taxaEliminacao: number
}

export interface SimulacaoResultado {
  candidatosAFrente: number
  posicoesConquistadas: number
  posicaoProjetada: number
  distanciaLimite: number
  dentroDoLimite: boolean
  eliminacaoNecessaria: number
  /** null quando não há candidatos à frente (posição 1). */
  percentualNecessario: number | null
  /** true quando nem eliminando todos à frente o limite seria atingido (não ocorre com limite ≥ 1). */
  inatingivel: boolean
}

function inteiroPositivo(n: number): number {
  return Number.isFinite(n) ? Math.max(1, Math.floor(n)) : 1
}

export function clampTaxa(taxa: number): number {
  if (!Number.isFinite(taxa)) return 0
  return Math.min(100, Math.max(0, taxa))
}

export function simular(e: SimulacaoEntrada): SimulacaoResultado {
  const posicaoAtual = inteiroPositivo(e.posicaoAtual)
  const limite = inteiroPositivo(e.limiteReferencia)
  const taxa = clampTaxa(e.taxaEliminacao) / 100

  const candidatosAFrente = posicaoAtual - 1
  const posicoesConquistadas = Math.round(candidatosAFrente * taxa)
  const posicaoProjetada = posicaoAtual - posicoesConquistadas
  const eliminacaoNecessaria = Math.max(0, posicaoAtual - limite)
  const percentualNecessario = candidatosAFrente === 0 ? null : (eliminacaoNecessaria / candidatosAFrente) * 100

  return {
    candidatosAFrente,
    posicoesConquistadas,
    posicaoProjetada,
    distanciaLimite: Math.max(0, posicaoProjetada - limite),
    dentroDoLimite: posicaoProjetada <= limite,
    eliminacaoNecessaria,
    percentualNecessario,
    inatingivel: eliminacaoNecessaria > candidatosAFrente,
  }
}

export interface EtapaSimulada {
  nome: string
  taxaEliminacao: number
}

export interface PassoMultiEtapas {
  nome: string
  taxaEliminacao: number
  aFrenteAntes: number
  eliminados: number
  aFrenteDepois: number
  posicaoProjetada: number
}

/**
 * Aplica as taxas sucessivamente sobre os candidatos remanescentes à frente.
 * Ex.: 10% e 10% resultam em 19% acumulados, não 20%.
 */
export function simularMultiplasEtapas(posicaoAtual: number, etapas: EtapaSimulada[]): {
  passos: PassoMultiEtapas[]
  posicaoFinal: number
  taxaAcumulada: number
} {
  const pos = inteiroPositivo(posicaoAtual)
  let aFrente = pos - 1
  const passos: PassoMultiEtapas[] = []
  for (const etapa of etapas) {
    const taxa = clampTaxa(etapa.taxaEliminacao) / 100
    const eliminados = Math.round(aFrente * taxa)
    const depois = aFrente - eliminados
    passos.push({
      nome: etapa.nome,
      taxaEliminacao: clampTaxa(etapa.taxaEliminacao),
      aFrenteAntes: aFrente,
      eliminados,
      aFrenteDepois: depois,
      posicaoProjetada: depois + 1,
    })
    aFrente = depois
  }
  const inicial = pos - 1
  return {
    passos,
    posicaoFinal: aFrente + 1,
    taxaAcumulada: inicial === 0 ? 0 : ((inicial - aFrente) / inicial) * 100,
  }
}

export interface Cenario {
  id: "conservador" | "intermediario" | "otimista"
  nome: string
  taxaEliminacao: number
}

export const CENARIOS_PADRAO: Cenario[] = [
  { id: "conservador", nome: "Conservador", taxaEliminacao: 10 },
  { id: "intermediario", nome: "Intermediário", taxaEliminacao: 20 },
  { id: "otimista", nome: "Otimista", taxaEliminacao: 30 },
]
