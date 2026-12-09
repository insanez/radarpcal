import { Link, useRouterState } from "@tanstack/react-router"
import { LogOutIcon } from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"
import { Logo } from "@/components/logo"
import { ThemeToggle } from "@/components/theme-toggle"
import type { NavItem } from "./nav"

export function AppSidebar({
  items,
  groupLabel,
  onLogout,
  logoutLabel = "Sair",
  footerExtra,
  homeTo = "/painel",
}: {
  items: NavItem[]
  groupLabel: string
  onLogout?: () => void
  logoutLabel?: string
  footerExtra?: React.ReactNode
  homeTo?: "/painel" | "/admin"
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  return (
    <Sidebar collapsible="icon" variant="sidebar">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-3">
        <Link to={homeTo} className="flex items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring" aria-label="Radar PCAL 2026 — Início">
          <Logo className="group-data-[collapsible=icon]:[&>div]:hidden" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{groupLabel}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => {
                const active = item.to === "/admin" ? pathname === "/admin" : pathname === item.to || pathname.startsWith(`${item.to}/`)
                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                      <Link to={item.to}>
                        <item.icon />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        {footerExtra}
        <SidebarMenu>
          <SidebarMenuItem className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
            {onLogout && (
              <SidebarMenuButton onClick={onLogout} tooltip={logoutLabel} className="flex-1">
                <LogOutIcon />
                <span>{logoutLabel}</span>
              </SidebarMenuButton>
            )}
            <ThemeToggle className="size-8 shrink-0" />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
