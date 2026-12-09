import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"

/** Encerra a sessão no servidor e limpa todo o cache local de dados autenticados. */
export function useLogout() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: () => api<void>("/sessao", { method: "DELETE" }),
    onSettled: async () => {
      qc.clear()
      await navigate({ to: "/", replace: true })
    },
    onError: () => toast.error("Não foi possível encerrar a sessão no servidor. Os dados locais foram removidos."),
  })
}
