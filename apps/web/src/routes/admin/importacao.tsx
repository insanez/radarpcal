import { createFileRoute } from "@tanstack/react-router"
import { PageHeader } from "@/components/page-header"

export const Route = createFileRoute("/admin/importacao")({
  component: () => <PageHeader title="Importação de resultados" />,
})
