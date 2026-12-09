import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/privacidade")({
  component: () => <div className="p-6">Política de privacidade</div>,
})
