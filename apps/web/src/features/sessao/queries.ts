import { queryOptions } from "@tanstack/react-query"
import type { CargoSlug } from "@radar/shared"
import { api, ApiError } from "@/lib/api"

export type Ambiente = "demonstracao" | "referencia" | "oficial"

export interface Sessao {
  cargo: CargoSlug
  cargoNome: string
  /** null quando entrou como visitante (sem inscrição). */
  candidato: { nome: string; inscricaoMascarada: string } | null
  visitante: boolean
  concurso: { slug: string; nome: string; orgao: string; ambiente: Ambiente }
  temResultados: boolean
  expiraEm: string
}

/** Concurso oferecido na tela de acesso. */
export interface ConcursoDisponivel {
  slug: string
  nome: string
  orgao: string
  banca: string
  ambiente: Ambiente
  ativo: boolean
  temResultados: boolean
  /** livre: inscrição opcional; aguardando_resultados: só visitante; inscricao: obrigatória. */
  acesso: "livre" | "inscricao" | "aguardando_resultados"
}

export const concursosQuery = queryOptions({
  queryKey: ["concursos-disponiveis"],
  queryFn: ({ signal }) => api<ConcursoDisponivel[]>("/concursos", { signal }),
  staleTime: 5 * 60_000,
})

/** Retorna null quando não há sessão válida (401), sem tratar como erro. */
export const sessaoQuery = queryOptions({
  queryKey: ["sessao"],
  queryFn: async ({ signal }) => {
    try {
      return await api<Sessao | null>("/sessao", { signal })
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null
      throw e
    }
  },
  staleTime: 5 * 60_000,
})

export interface ConfigPublica {
  ambiente: "demonstracao" | "referencia" | "oficial"
  concurso: string
  turnstileSiteKey: string | null
  ultimaAtualizacao: string | null
  inscricoesDemo: { cargo: CargoSlug; inscricao: string; perfil: string }[]
}

export const configPublicaQuery = queryOptions({
  queryKey: ["config-publica"],
  queryFn: ({ signal }) => api<ConfigPublica>("/config", { signal }),
  staleTime: 30 * 60_000,
})
