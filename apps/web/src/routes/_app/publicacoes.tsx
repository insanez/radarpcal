import { createFileRoute } from "@tanstack/react-router"
import { ConstructionIcon } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/page-header"

export const Route = createFileRoute("/_app/publicacoes")({
  component: Page,
})

function Page() {
  return (
    <div className="space-y-4">
      <PageHeader title="Publicações oficiais" />
      <EmptyState icon={ConstructionIcon} title="Em implementação" description="Esta página será entregue na Fase 2." />
    </div>
  )
}
