import { queryOptions } from "@tanstack/react-query"
import type { CargoSlug } from "@radar/shared"
import { api, ApiError } from "@/lib/api"

export interface Sessao {
  cargo: CargoSlug
  cargoNome: string
  candidato: { nome: string; inscricaoMascarada: string }
  concurso: { nome: string; ambiente: "demonstracao" | "referencia" | "oficial" }
  expiraEm: string
}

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
