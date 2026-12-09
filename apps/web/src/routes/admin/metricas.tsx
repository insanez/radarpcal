import { createFileRoute } from "@tanstack/react-router"
import { PageHeader } from "@/components/page-header"

export const Route = createFileRoute("/admin/metricas")({
  component: () => <PageHeader title="Métricas de acesso" />,
})
