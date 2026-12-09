import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

const MAPA: Record<string, [string, string]> = {
  rascunho: ["Rascunho", "border-warning/30 bg-warning/10 text-warning"],
  publicada: ["Publicada", "border-success/30 bg-success/10 text-success"],
  descartada: ["Descartada", "border-border bg-muted text-muted-foreground"],
  revertida: ["Revertida", "border-info/30 bg-info/10 text-info"],
  requer_ferramenta: ["Requer conversão", "border-warning/30 bg-warning/10 text-warning"],
}

export function StatusImportacao({ status }: { status: string }) {
  const [l, c] = MAPA[status] ?? [status, ""]
  return (
    <Badge variant="outline" className={cn("font-medium", c)}>
      {l}
    </Badge>
  )
}
