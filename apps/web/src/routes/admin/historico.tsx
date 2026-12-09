import { createFileRoute } from "@tanstack/react-router"
import { PageHeader } from "@/components/page-header"

export const Route = createFileRoute("/admin/historico")({
  component: () => <PageHeader title="Histórico de alterações" />,
})
