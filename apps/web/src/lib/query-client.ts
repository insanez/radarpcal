import { QueryClient } from "@tanstack/react-query"
import { ApiError } from "./api"

/**
 * Os dados só mudam quando uma nova versão do ranking é publicada,
 * então usamos cache longo e nenhuma revalidação automática por foco/polling.
 */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60_000,
        gcTime: 30 * 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      },
      mutations: { retry: false },
    },
  })
}
