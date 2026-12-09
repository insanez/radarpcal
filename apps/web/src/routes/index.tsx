import { createFileRoute } from "@tanstack/react-router"
import { Logo } from "@/components/logo"

export const Route = createFileRoute("/")({
  component: AccessPage,
})

function AccessPage() {
  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <Logo />
    </div>
  )
}
