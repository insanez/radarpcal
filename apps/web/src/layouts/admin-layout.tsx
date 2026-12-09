import { Outlet, useRouterState } from "@tanstack/react-router"
import { useSuspenseQuery } from "@tanstack/react-query"
import { ShieldCheckIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { ThemeToggle } from "@/components/theme-toggle"
import { adminEuQuery } from "@/features/admin/api"
import { api } from "@/lib/api"
import { AppSidebar } from "./app-sidebar"
import { ADMIN_NAV, PAGE_TITLES } from "./nav"

/** Layout administrativo. A autenticação é feita pela API (Cloudflare Access ou login próprio com senha + 2FA). */
async function sair(modo: "access" | "senha" | "dev") {
  if (modo === "access") return window.location.assign("/cdn-cgi/access/logout")
  if (modo === "senha") await api("/admin/auth/sair", { method: "POST" }).catch(() => undefined)
  window.location.assign(modo === "senha" ? "/admin/entrar" : "/")
}

export function AdminLayout() {
  const { data: eu } = useSuspenseQuery(adminEuQuery)
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const title = PAGE_TITLES[pathname.replace(/\/$/, "")] ?? "Administração"
  return (
    <SidebarProvider>
      <AppSidebar
        items={ADMIN_NAV}
        groupLabel="Administração"
        homeTo="/admin"
        logoutLabel="Sair do painel"
        onLogout={() => void sair(eu.modo)}
      />
      <SidebarInset className="min-w-0">
        <header className="bg-background/90 supports-[backdrop-filter]:bg-background/75 sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-3 backdrop-blur md:px-4">
          <SidebarTrigger />
          <Separator orientation="vertical" className="mx-1 h-5" />
          <p className="min-w-0 truncate text-sm font-semibold md:text-base">{title}</p>
          <div className="ml-auto flex items-center gap-2">
            <Badge variant="outline" className="hidden gap-1 sm:inline-flex">
              <ShieldCheckIcon className="size-3" /> {eu.papel === "admin" ? "Administrador" : "Editor"}
            </Badge>
            <span className="text-muted-foreground hidden max-w-[220px] truncate text-xs md:inline">{eu.email}</span>
            <ThemeToggle className="md:hidden" />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 animate-fade-in p-3 sm:p-4 md:p-6">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
