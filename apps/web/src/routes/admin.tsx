import { createFileRoute, redirect } from "@tanstack/react-router"
import { ShieldAlertIcon } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { errorMessage } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { adminEuQuery } from "@/features/admin/api"
import { AdminLayout } from "@/layouts/admin-layout"
import { ApiError } from "@/lib/api"

/**
 * Área administrativa. Uma sessão de candidato NÃO dá acesso: a API exige a identidade do
 * Cloudflare Access ou o login próprio (e-mail + senha + código TOTP), e um cadastro ativo em "administradores".
 */
export const Route = createFileRoute("/admin")({
  loader: async ({ context, location }) => {
    try {
      return await context.queryClient.ensureQueryData(adminEuQuery)
    } catch (e) {
      // Login próprio: sem sessão administrativa, vai para a tela de entrada.
      if (e instanceof ApiError && e.code === "admin_login_necessario") throw redirect({ to: "/admin/entrar", search: { voltar: location.href } })
      throw e
    }
  },
  pendingComponent: () => <LoadingSkeleton />,
  errorComponent: ({ error }) => (
    <div className="grid min-h-svh place-items-center p-6">
      <EmptyState icon={ShieldAlertIcon} title="Acesso administrativo não autorizado" description={errorMessage(error)} />
    </div>
  ),
  component: AdminLayout,
})
