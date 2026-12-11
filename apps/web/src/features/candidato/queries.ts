import { keepPreviousData, queryOptions } from "@tanstack/react-query"
import type { CargoSlug } from "@radar/shared"
import { api } from "@/lib/api"
import type { Comparacao, Estatisticas, Etapa, Evolucao, Painel, Publicacao, RankingResposta, VisaoGeral } from "./types"

/** Dados mudam apenas quando uma nova versão é publicada: cache longo, sem polling. */
const LONGO = 10 * 60_000

export const painelQuery = queryOptions({
  queryKey: ["painel"],
  queryFn: ({ signal }) => api<Painel>("/painel", { signal }),
  staleTime: LONGO,
})

export const visaoGeralQuery = queryOptions({
  queryKey: ["visao-geral"],
  queryFn: ({ signal }) => api<VisaoGeral>("/concurso", { signal }),
  staleTime: LONGO,
})

export interface RankingParams {
  cargo: CargoSlug
  pagina: number
  porPagina: number
  busca?: string
  situacao?: string
  notaMin?: string
  notaMax?: string
  posMin?: number
  posMax?: number
  ordem: "posicao" | "nota" | "evolucao" | "objetiva" | "discursiva" | "redacao" | "etapa" | "inicio"
  direcao?: "asc" | "desc"
  /** Só os candidatos da cota, com posições dentro dela. */
  cota?: "negros" | "pcd"
}

export const rankingQuery = (p: RankingParams) =>
  queryOptions({
    queryKey: ["ranking", p],
    // O signal cancela requisições obsoletas (ex.: digitação rápida na busca).
    queryFn: ({ signal }) => api<RankingResposta>("/ranking", { signal, query: { ...p } }),
    staleTime: LONGO,
    placeholderData: keepPreviousData,
  })

export const estatisticasQuery = (cargo: CargoSlug) =>
  queryOptions({
    queryKey: ["estatisticas", cargo],
    queryFn: ({ signal }) => api<Estatisticas>("/estatisticas", { signal, query: { cargo } }),
    staleTime: LONGO,
  })

export const comparativoQuery = queryOptions({
  queryKey: ["estatisticas", "comparativo"],
  queryFn: ({ signal }) => api<{ agente: Estatisticas; escrivao: Estatisticas }>("/estatisticas/comparativo", { signal }),
  staleTime: LONGO,
})

export const evolucaoQuery = queryOptions({
  queryKey: ["evolucao"],
  queryFn: ({ signal }) => api<Evolucao>("/evolucao", { signal }),
  staleTime: LONGO,
})

export const compararQuery = (a: number, b: number) =>
  queryOptions({
    queryKey: ["evolucao", "comparar", a, b],
    queryFn: ({ signal }) => api<Comparacao>("/evolucao/comparar", { signal, query: { a, b } }),
    staleTime: LONGO,
  })

export const cronogramaQuery = (cargo: CargoSlug) =>
  queryOptions({
    queryKey: ["cronograma", cargo],
    queryFn: ({ signal }) => api<{ etapas: Etapa[]; atualId: string | null; proximaId: string | null }>("/cronograma", { signal, query: { cargo } }),
    staleTime: LONGO,
  })

export interface PublicacoesParams {
  busca?: string
  categoria?: string
  etapa?: string
  de?: string
  ate?: string
}

export const publicacoesQuery = (p: PublicacoesParams) =>
  queryOptions({
    queryKey: ["publicacoes", p],
    queryFn: ({ signal }) => api<{ publicacoes: Publicacao[]; etapas: { id: string; nome: string }[] }>("/publicacoes", { signal, query: { ...p } }),
    staleTime: LONGO,
    placeholderData: keepPreviousData,
  })
