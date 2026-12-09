import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query"
import type { CargoSlug, RegrasClassificacao } from "@radar/shared"
import { toast } from "sonner"
import { errorMessage } from "@/components/error-state"
import { api } from "@/lib/api"

export interface AdminEu {
  id: string
  email: string
  nome: string
  papel: "admin" | "editor"
  /** Como a área administrativa autentica: Cloudflare Access, login próprio (senha + 2FA) ou desenvolvimento. */
  modo: "access" | "senha" | "dev"
}

export interface CargoRef {
  id: string
  slug: CargoSlug
  nome: string
  notaObjetivaMax: number
  notaDiscursivaMax: number
  regras: RegrasClassificacao | null
  versaoAtiva: { id: string; numero: number; publicadaEm: string; descricao: string } | null
}

export interface Referencias {
  concurso: { id: string; nome: string; ambiente: "demonstracao" | "referencia" | "oficial" }
  cargos: CargoRef[]
  etapas: { id: string; nome: string; tipo: string; cargos: string; ordem: number }[]
  publicacoes: { id: string; titulo: string; numero: string | null; data: string; categoria: string }[]
}

const CURTO = 15_000

export const adminEuQuery = queryOptions({
  queryKey: ["admin", "eu"],
  queryFn: ({ signal }) => api<AdminEu>("/admin/eu", { signal }),
  retry: false,
  staleTime: 5 * 60_000,
})

export const referenciasQuery = queryOptions({
  queryKey: ["admin", "referencias"],
  queryFn: ({ signal }) => api<Referencias>("/admin/referencias", { signal }),
  staleTime: CURTO,
})

export const adminQuery = <T,>(path: string, query?: Record<string, string | number | undefined>, opts?: { refetchInterval?: number }) =>
  queryOptions({
    queryKey: ["admin", path, query ?? {}],
    queryFn: ({ signal }) => api<T>(`/admin${path}`, { signal, query }),
    staleTime: CURTO,
    placeholderData: keepPreviousData,
    refetchInterval: opts?.refetchInterval,
  })

/** Mutação administrativa padrão: toast de sucesso/erro e invalidação de todas as consultas. */
export function useAdminMutation<TBody, TResp = void>(fn: (body: TBody) => Promise<TResp>, sucesso?: string | ((r: TResp) => string)) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      if (sucesso) toast.success(typeof sucesso === "function" ? sucesso(r) : sucesso)
      void qc.invalidateQueries()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
}
