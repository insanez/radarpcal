import { Link } from "@tanstack/react-router"
import { CompassIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "./empty-state"

export function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <EmptyState
        icon={CompassIcon}
        title="Página não encontrada"
        description="O endereço acessado não existe ou foi movido."
        action={
          <Button asChild size="sm">
            <Link to="/">Voltar ao início</Link>
          </Button>
        }
      />
    </div>
  )
}
