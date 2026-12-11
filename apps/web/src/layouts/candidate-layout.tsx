import { Outlet, useRouterState } from "@tanstack/react-router"
import { useSuspenseQuery } from "@tanstack/react-query"
import { LogOutIcon, RefreshCcwIcon, UserRoundIcon } from "lucide-react"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { DemoBanner } from "@/components/demo-banner"
import { LogoMark } from "@/components/logo"
import { ThemeToggle } from "@/components/theme-toggle"
import { sessaoQuery } from "@/features/sessao/queries"
import { useLogout } from "@/features/sessao/use-logout"
import { useVisita } from "@/hooks/use-visita"
import { formatDate } from "@/lib/format"
import { AppSidebar } from "./app-sidebar"
import { MobileNavigation } from "./mobile-navigation"
import { PAGE_TITLES, navCandidato } from "./nav"

export function CandidateLayout() {
  const { data: sessao } = useSuspenseQuery(sessaoQuery)
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const logout = useLogout()
  useVisita(pathname)
  const title = PAGE_TITLES[pathname] ?? "Radar Policial"
  if (!sessao) return null
  const nav = navCandidato(sessao.visitante)
  const cand = sessao.candidato

  return (
    <SidebarProvider>
      <AppSidebar items={nav} groupLabel={sessao.concurso.nome} onLogout={() => logout.mutate()} />
      <SidebarInset className="min-w-0">
        {sessao.concurso.ambiente !== "oficial" && <DemoBanner ambiente={sessao.concurso.ambiente} />}
        <header className="bg-background/90 supports-[backdrop-filter]:bg-background/75 sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-3 backdrop-blur md:px-4">
          <LogoMark className="size-7 md:hidden" />
          <SidebarTrigger className="hidden md:inline-flex" />
          <Separator orientation="vertical" className="mx-1 hidden h-5 md:block" />
          <p className="min-w-0 truncate text-sm font-semibold md:text-base">{title}</p>
          <Badge variant="outline" className="ml-1 hidden shrink-0 sm:inline-flex">
            {sessao.concurso.nome}
          </Badge>
          <Badge variant="secondary" className="shrink-0">
            {sessao.cargoNome}
          </Badge>
          <div className="ml-auto flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="max-w-[200px] gap-2 px-2" aria-label="Informações da sessão">
                  <UserRoundIcon className="text-muted-foreground" />
                  <span className="hidden truncate text-sm sm:inline">{cand ? cand.nome.split(" ")[0] : "Visitante"}</span>
                  {cand && <span className="text-muted-foreground hidden font-mono text-xs lg:inline">{cand.inscricaoMascarada}</span>}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="grid gap-0.5">
                  <span className="truncate">{cand ? cand.nome : "Visitante (sem inscrição)"}</span>
                  <span className="text-muted-foreground text-xs font-normal">
                    {sessao.concurso.nome} · {sessao.cargoNome}
                    {cand && (
                      <>
                        {" "}
                        · inscrição <span className="font-mono">{cand.inscricaoMascarada}</span>
                      </>
                    )}
                  </span>
                  <span className="text-muted-foreground text-xs font-normal">Sessão válida até {formatDate(sessao.expiraEm)}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => logout.mutate()}>
                  <RefreshCcwIcon /> {cand ? "Trocar concurso ou inscrição" : "Trocar concurso ou informar inscrição"}
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => logout.mutate()}>
                  <LogOutIcon /> Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ThemeToggle className="md:hidden" />
          </div>
        </header>
        <main id="conteudo" className="mx-auto w-full max-w-[1400px] flex-1 animate-fade-in p-3 pb-24 sm:p-4 md:p-6 md:pb-8">
          <Outlet />
        </main>
        <MobileNavigation items={nav} onLogout={() => logout.mutate()} />
      </SidebarInset>
    </SidebarProvider>
  )
}
