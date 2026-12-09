import { useState } from "react"
import { Link, useRouterState } from "@tanstack/react-router"
import { LogOutIcon, MenuIcon } from "lucide-react"
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "@/components/theme-toggle"
import { cn } from "@/lib/utils"
import { MOBILE_PRIMARY, type NavItem } from "./nav"

export function MobileNavigation({ items, onLogout }: { items: NavItem[]; onLogout: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const [open, setOpen] = useState(false)
  // Até 4 atalhos fixos, na ordem de preferência, entre os itens disponíveis para esta sessão.
  const primary = MOBILE_PRIMARY.map((to) => items.find((i) => i.to === to))
    .filter((i): i is NavItem => Boolean(i))
    .slice(0, 4)
  const secondary = items.filter((i) => !primary.includes(i))
  const secondaryActive = secondary.some((i) => pathname === i.to)

  const itemClass = (active: boolean) =>
    cn(
      "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[11px] font-medium transition-colors",
      active ? "text-primary" : "text-muted-foreground hover:text-foreground",
    )

  return (
    <nav aria-label="Navegação principal" className="bg-sidebar/95 supports-[backdrop-filter]:bg-sidebar/85 fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur md:hidden safe-bottom">
      <ul className="mx-auto flex h-14 max-w-lg items-stretch gap-1 px-2">
        {primary.map((item) => {
          const active = pathname === item.to
          return (
            <li key={item.to} className="flex flex-1">
              <Link to={item.to} className={itemClass(active)} aria-current={active ? "page" : undefined}>
                <item.icon className="size-5" aria-hidden="true" />
                <span className="truncate">{item.short ?? item.label}</span>
              </Link>
            </li>
          )
        })}
        <li className="flex flex-1">
          <Drawer open={open} onOpenChange={setOpen}>
            <DrawerTrigger asChild>
              <button type="button" className={itemClass(secondaryActive)} aria-label="Mais opções">
                <MenuIcon className="size-5" aria-hidden="true" />
                <span>Mais</span>
              </button>
            </DrawerTrigger>
            <DrawerContent>
              <DrawerHeader className="text-left">
                <DrawerTitle>Mais opções</DrawerTitle>
                <DrawerDescription>Páginas secundárias e preferências.</DrawerDescription>
              </DrawerHeader>
              <div className="grid gap-1 px-4 pb-6 safe-bottom">
                {secondary.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium",
                      pathname === item.to ? "bg-accent text-accent-foreground" : "hover:bg-accent/60",
                    )}
                  >
                    <item.icon className="text-muted-foreground size-4" aria-hidden="true" />
                    {item.label}
                  </Link>
                ))}
                <div className="mt-2 flex items-center justify-between border-t pt-3">
                  <Button
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => {
                      setOpen(false)
                      onLogout()
                    }}
                  >
                    <LogOutIcon /> Sair / trocar inscrição
                  </Button>
                  <ThemeToggle />
                </div>
              </div>
            </DrawerContent>
          </Drawer>
        </li>
      </ul>
    </nav>
  )
}
