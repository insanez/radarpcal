/**
 * Dados gerais de um concurso, extraídos dos documentos oficiais e exibidos na página pública
 * do concurso antes (e independentemente) de existir resultado importado.
 *
 * Regra: nada aqui é estimado. Cada bloco cita a publicação de origem em `fonte`.
 * Quando uma informação ainda não foi publicada, o campo fica ausente/null e a interface
 * mostra "Aguardando publicação".
 */
import type { CargoSlug } from "./constants"

export interface DistribuicaoVagas {
  /** Ampla concorrência. */
  ac: number
  pcd: number
  /** Pessoas pretas, pardas, indígenas e quilombolas. */
  ppiq: number
  total: number
}

export interface InfoCargo {
  nomeOficial: string
  requisitos: string
  remuneracao: string
  jornada: string
  vagas: { imediatas: DistribuicaoVagas; cadastroReserva: DistribuicaoVagas; fonte: string }
  /** Quantos são considerados aprovados nas objetivas (e têm a discursiva corrigida). */
  aprovadosObjetivas: { ac: number; pcd: number; ppiq: number; fonte: string }
  inscritos: { total: number; autodeclaradosPcd: number; autodeclaradosPpiq: number; fonte: string; data: string } | null
}

export interface ProvaInfo {
  codigo: string
  nome: string
  detalhe: string
}

export interface ItemCronograma {
  atividade: string
  /** AAAA-MM-DD */
  inicio: string
  /** AAAA-MM-DD; igual a `inicio` quando é um único dia. */
  fim: string
  /** Id da publicação que comprova que o evento ocorreu, quando houver. */
  publicacaoId?: string
}

export interface InfoConcurso {
  evento: string
  paginaOficial: string
  atualizadoEm: string
  situacao: string
  provas: {
    data: string
    horario: string
    cidades: string
    itens: ProvaInfo[]
    fonte: string
  }
  regras: {
    notasMinimas: string[]
    notaFinal: string[]
    desempate: string[]
    fonte: string
  }
  cargos: Record<CargoSlug, InfoCargo>
  cronograma: { itens: ItemCronograma[]; fonte: string; observacao: string }
  proximaPublicacao: { titulo: string; dataPrevista: string; fonte: string } | null
}
