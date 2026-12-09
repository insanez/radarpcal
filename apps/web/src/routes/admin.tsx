import { createFileRoute } from "@tanstack/react-router"
import { ShieldAlertIcon } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { errorMessage } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { adminEuQuery } from "@/features/admin/api"
import { AdminLayout } from "@/layouts/admin-layout"

/**
 * Área administrativa. Uma sessão de candidato NÃO dá acesso: a API exige a identidade do
 * Cloudflare Access (com MFA) e um cadastro ativo em "administradores".
 */
export const Route = createFileRoute("/admin")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminEuQuery),
  pendingComponent: () => <LoadingSkeleton />,
  errorComponent: ({ error }) => (
    <div className="grid min-h-svh place-items-center p-6">
      <EmptyState icon={ShieldAlertIcon} title="Acesso administrativo não autorizado" description={errorMessage(error)} />
    </div>
  ),
  component: AdminLayout,
})
