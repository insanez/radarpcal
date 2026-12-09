import { createFileRoute, redirect } from "@tanstack/react-router"
import { sessaoQuery } from "@/features/sessao/queries"
import { CandidateLayout } from "@/layouts/candidate-layout"

/** Layout da área do candidato. Sem sessão válida no servidor, volta para a tela de acesso. */
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context }) => {
    const sessao = await context.queryClient.ensureQueryData(sessaoQuery)
    if (!sessao) throw redirect({ to: "/", replace: true })
    return { sessao }
  },
  component: CandidateLayout,
})
