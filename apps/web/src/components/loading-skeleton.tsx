import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

type Variant = "page" | "cards" | "table" | "chart"

export function LoadingSkeleton({ variant = "page", rows = 8, className }: { variant?: Variant; rows?: number; className?: string }) {
  if (variant === "cards") {
    return (
      <div className={cn("grid grid-cols-2 gap-3 lg:grid-cols-4", className)} aria-busy="true" aria-label="Carregando">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[88px] rounded-lg" />
        ))}
      </div>
    )
  }
  if (variant === "table") {
    return (
      <div className={cn("space-y-2", className)} aria-busy="true" aria-label="Carregando">
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full opacity-70" />
        ))}
      </div>
    )
  }
  if (variant === "chart") {
    return <Skeleton className={cn("h-[260px] w-full rounded-lg", className)} aria-busy="true" aria-label="Carregando gráfico" />
  }
  return (
    <div className={cn("space-y-4 p-4 md:p-6", className)} aria-busy="true" aria-label="Carregando">
      <Skeleton className="h-7 w-48" />
      <LoadingSkeleton variant="cards" />
      <Skeleton className="h-[280px] w-full rounded-lg" />
    </div>
  )
}
