import type { CargoSlug, InfoConcurso, Modalidade, Situacao, StatusEtapa, Zona } from "@radar/shared"

export interface PublicacaoRef {
  id: string
  titulo: string
  url: string | null
  data: string
}

export interface Etapa {
  id: string
  tipo: string
  nome: string
  descricao: string
  ordem: number
  dataInicio: string | null
  dataFim: string | null
  dataResultadoPrevista: string | null
  status: StatusEtapa
  publicacao: PublicacaoRef | null
}

export type VagasRegras = { vagas: Record<Modalidade, number>; cadastroReserva: Record<Modalidade, number> } | null

export interface Painel {
  candidato: { nome: string; inscricaoMascarada: string; cargo: CargoSlug; cargoNome: string; modalidades: Modalidade[]; situacao: Situacao }
  etapaAtual: { nome: string; status: StatusEtapa } | null
  proximaEtapa: Etapa | null
  classificacao: {
    atual: number | null
    inicial: number | null
    oficial: number | null
    conquistadas: number | null
    ultimaVariacao: number | null
    empatePendente: boolean
    zona: Zona
    zonaModalidade: Modalidade | null
    posicaoNegros: number | null
    posicaoPcd: number | null
    distanciaImediatas: number | null
    distanciaReserva: number | null
    classificados: number | null
    superados: { numerador: number; denominador: number } | null
  } | null
  notas: { objetiva: number | null; discursiva: number | null; total: number | null } | null
  evolucao: { numero: number; descricao: string; publicadaEm: string; posicao: number | null }[]
  vagas: VagasRegras
  ultimaAtualizacao: string | null
  fonte: { titulo: string; url: string | null; data: string | null } | null
}

export interface LinhaRanking {
  /** Posição na lista exibida (geral ou, no ranking por cota, dentro da cota). */
  posicao: number | null
  /** Posição na classificação geral. */
  posicaoGeral: number | null
  posicaoAnterior: number | null
  posicaoOficial: number | null
  evolucao: number | null
  /** Posição considerando só a prova objetiva. */
  posicaoObjetiva: number | null
  /** Posições ganhas (+) ou perdidas (−) com a redação. */
  ganhoRedacao: number | null
  /** Posições ganhas (+) ou perdidas (−) desde a última lista da etapa anterior. */
  variacaoEtapa: number | null
  /** Posições ganhas (+) ou perdidas (−) desde a última lista da primeira etapa. */
  variacaoInicio: number | null
  nome: string
  inscricao: string
  notaObjetiva: number | null
  notaDiscursiva: number | null
  notaTotal: number | null
  situacao: Situacao
  zona: Zona
  zonaModalidade: Modalidade | null
  modalidades: Modalidade[]
  empatePendente: boolean
  propria: boolean
}

export interface RankingResposta {
  linhas: LinhaRanking[]
  total: number
  pagina: number
  porPagina: number
  versao: { numero: number; descricao: string; publicadaEm: string } | null
  regras?: VagasRegras
  /** A versão traz a comparação objetiva × objetiva + redação (coluna "Redação"). */
  comparaRedacao?: boolean
  /** A versão traz a variação em relação à etapa anterior (coluna "Etapa"). */
  comparaEtapa?: boolean
  /** A versão traz a variação desde a primeira etapa (coluna "Início"). */
  comparaInicio?: boolean
}

export interface ResumoNotas {
  n: number
  maior: number | null
  menor: number | null
  media: number | null
  mediana: number | null
  desvioPadrao: number | null
  percentis: Record<"p10" | "p25" | "p50" | "p75" | "p90", number | null>
}

export interface Corte {
  modalidade: Modalidade
  imediatas: number | null
  reserva: number | null
}

export interface EstatisticasAtual {
  totalMonitorados: number
  porSituacao: Record<Situacao, number>
  concorrendo: number
  notasTotal: ResumoNotas
  notasObjetiva: ResumoNotas
  notasDiscursiva: ResumoNotas
  histogramaTotal: { inicio: number; fim: number; quantidade: number }[]
  larguraFaixa: number
  cortes: Corte[]
  vagas: { imediatas: number; reserva: number }
  empatesPendentes: number
  versao: { id: string; numero: number; descricao: string; publicadaEm: string }
  fonte: { titulo: string; url: string | null; data: string | null } | null
}

export interface EtapaEstatistica {
  etapaId: string
  etapaNome: string
  etapaTipo: string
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
  saidasLiquidas: number
  publicadaEm: string
  fonte: { titulo: string; url: string | null; data: string | null } | null
}

export interface Estatisticas {
  cargo: CargoSlug
  atual: EstatisticasAtual | null
  historico: {
    numero: number
    descricao: string
    publicadaEm: string
    tipoResultado: string | null
    concorrendo: number
    porSituacao: Record<Situacao, number>
    cortes: Corte[]
    etapa: string | null
  }[]
  etapas: EtapaEstatistica[]
  regras: VagasRegras
}

export interface PontoEvolucao {
  versaoId: string
  numero: number
  descricao: string
  etapa: string | null
  tipoResultado: string | null
  publicadaEm: string
  publicacao: PublicacaoRef | null
  posicao: number | null
  variacao: number | null
  notaTotal: number | null
  notaObjetiva: number | null
  notaDiscursiva: number | null
  situacao: Situacao
  zona: Zona
  empatePendente: boolean
  distanciaImediatas: number | null
  distanciaReserva: number | null
  corteImediatas: number | null
  corteReserva: number | null
  classificados: number | null
}

export interface Evolucao {
  pontos: PontoEvolucao[]
  resumo: { inicial: number | null; atual: number | null; melhor: number | null; conquistadas: number | null }
}

export interface Comparacao {
  a: ResumoVersao
  b: ResumoVersao
  movimentacao: { subiram: number | null; desceram: number | null; mantiveram: number | null; sairam: number | null; entraram: number | null } | null
}
interface ResumoVersao {
  numero: number
  descricao: string
  publicadaEm: string
  concorrendo: number
  corteImediatas: number | null
  corteReserva: number | null
  media: number | null
  candidato: { posicao: number | null; nota_total: number | null; situacao: Situacao; zona: Zona; distancia_imediatas: number | null; distancia_reserva: number | null } | null
}

export interface Publicacao {
  id: string
  titulo: string
  numero: string | null
  data: string
  categoria: string
  cargos: CargoSlug[]
  descricao: string | null
  url: string | null
  temArquivo: boolean
  etapa: { id: string; nome: string } | null
}

export interface VisaoGeral {
  concurso: { slug: string; nome: string; orgao: string; banca: string; ambiente: "demonstracao" | "referencia" | "oficial" }
  info: InfoConcurso | null
  temResultados: boolean
  cargos: {
    slug: CargoSlug
    nome: string
    vagas: { vagas: Record<Modalidade, number>; cadastroReserva: Record<Modalidade, number> } | null
    versaoAtiva: { numero: number; descricao: string; publicadaEm: string } | null
    concorrendo: number | null
    etapaAtual: { nome: string; status: StatusEtapa; dataResultadoPrevista: string | null } | null
    proximaEtapa: { nome: string; dataInicio: string | null } | null
  }[]
  publicacoes: Record<string, { id: string; titulo: string; url: string | null; data: string }>
}
