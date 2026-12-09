/**
 * Enumerações de domínio compartilhadas entre frontend, API e scripts.
 * Os rótulos exibidos ao usuário ficam junto dos valores para evitar divergências.
 */

export const CARGOS = ["agente", "escrivao"] as const
export type CargoSlug = (typeof CARGOS)[number]
export const CARGO_LABEL: Record<CargoSlug, string> = {
  agente: "Agente",
  escrivao: "Escrivão",
}

/** Situações internas possíveis de um candidato (seção 16 da especificação). */
export const SITUACOES = [
  "ativo",
  "eliminado",
  "desistente",
  "ausente",
  "aguardando",
  "reintegrado",
  "pendente",
] as const
export type Situacao = (typeof SITUACOES)[number]
export const SITUACAO_LABEL: Record<Situacao, string> = {
  ativo: "Ativo",
  eliminado: "Eliminado confirmado",
  desistente: "Desistente confirmado",
  ausente: "Ausente confirmado",
  aguardando: "Aguardando resultado",
  reintegrado: "Reintegrado",
  pendente: "Situação pendente",
}
/** Situações que mantêm o candidato concorrendo na classificação. */
export const SITUACOES_CONCORRENDO: readonly Situacao[] = ["ativo", "aguardando", "reintegrado", "pendente"]
export function estaConcorrendo(s: Situacao): boolean {
  return SITUACOES_CONCORRENDO.includes(s)
}

/** Modalidades de concorrência. As quantidades de vagas vêm das regras configuradas. */
export const MODALIDADES = ["ampla", "negros", "pcd"] as const
export type Modalidade = (typeof MODALIDADES)[number]
export const MODALIDADE_LABEL: Record<Modalidade, string> = {
  ampla: "Ampla concorrência",
  negros: "Pessoas negras",
  pcd: "Pessoas com deficiência",
}

export const CATEGORIAS_PUBLICACAO = [
  "edital",
  "retificacao",
  "convocacao",
  "resultado_provisorio",
  "resultado_definitivo",
  "comunicado",
  "homologacao",
  "nomeacao",
] as const
export type CategoriaPublicacao = (typeof CATEGORIAS_PUBLICACAO)[number]
export const CATEGORIA_LABEL: Record<CategoriaPublicacao, string> = {
  edital: "Edital",
  retificacao: "Retificação",
  convocacao: "Convocação",
  resultado_provisorio: "Resultado provisório",
  resultado_definitivo: "Resultado definitivo",
  comunicado: "Comunicado",
  homologacao: "Homologação",
  nomeacao: "Nomeação",
}

export const TIPOS_ETAPA = [
  "objetiva",
  "discursiva",
  "taf",
  "digitacao",
  "medico",
  "psicologico",
  "investigacao_social",
  "verificacao",
  "curso_formacao",
  "resultado_final",
  "homologacao",
  "nomeacao",
] as const
export type TipoEtapa = (typeof TIPOS_ETAPA)[number]
export const TIPO_ETAPA_LABEL: Record<TipoEtapa, string> = {
  objetiva: "Prova objetiva",
  discursiva: "Prova discursiva",
  taf: "Teste de aptidão física",
  digitacao: "Prova prática de digitação",
  medico: "Exames médicos",
  psicologico: "Avaliação psicológica",
  investigacao_social: "Investigação social",
  verificacao: "Procedimento de verificação",
  curso_formacao: "Curso de formação policial",
  resultado_final: "Resultado final",
  homologacao: "Homologação",
  nomeacao: "Nomeações",
}
/** Etapas cujo resultado individual é sensível: só exibimos agregados e nunca o motivo. */
export const ETAPAS_SENSIVEIS: readonly TipoEtapa[] = ["medico", "psicologico", "investigacao_social"]

export const STATUS_ETAPA = ["concluida", "em_andamento", "aguardando", "reagendada", "suspensa"] as const
export type StatusEtapa = (typeof STATUS_ETAPA)[number]
export const STATUS_ETAPA_LABEL: Record<StatusEtapa, string> = {
  concluida: "Concluída",
  em_andamento: "Em andamento",
  aguardando: "Aguardando",
  reagendada: "Reagendada",
  suspensa: "Suspensa",
}

export const TIPOS_RESULTADO = ["provisorio", "definitivo"] as const
export type TipoResultado = (typeof TIPOS_RESULTADO)[number]
export const TIPO_RESULTADO_LABEL: Record<TipoResultado, string> = {
  provisorio: "Provisório",
  definitivo: "Definitivo",
}

/** Origem de uma classificação exibida — a interface sempre diferencia as três. */
export const ORIGENS_CLASSIFICACAO = ["oficial", "calculada", "projetada"] as const
export type OrigemClassificacao = (typeof ORIGENS_CLASSIFICACAO)[number]

export const ZONAS = ["imediatas", "reserva", "demais", "fora"] as const
export type Zona = (typeof ZONAS)[number]
export const ZONA_LABEL: Record<Zona, string> = {
  imediatas: "Zona estimada de vagas imediatas",
  reserva: "Zona estimada de cadastro de reserva",
  demais: "Demais classificados",
  fora: "Fora da classificação",
}

export const SESSION_COOKIE = "radar_sessao"
export const SESSION_MAX_AGE_DAYS = 30
