import { AlertTriangleIcon, RotateCcwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { cn } from "@/lib/utils"

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return "Ocorreu um erro inesperado. Tente novamente em instantes."
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-6 py-10 text-center", className)}>
      <AlertTriangleIcon className="text-destructive size-6" aria-hidden="true" />
      <p className="text-sm font-medium">Não foi possível carregar as informações</p>
      <p className="text-muted-foreground max-w-sm text-sm">{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
          <RotateCcwIcon /> Tentar novamente
        </Button>
      )}
    </div>
  )
}
