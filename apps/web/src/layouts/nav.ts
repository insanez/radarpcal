import {
  BarChart3Icon,
  CalculatorIcon,
  CalendarClockIcon,
  ClipboardListIcon,
  DatabaseIcon,
  FileTextIcon,
  FileUpIcon,
  InfoIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  LineChartIcon,
  ListOrderedIcon,
  SettingsIcon,
  UsersIcon,
  ActivityIcon,
  type LucideIcon,
} from "lucide-react"
import type { FileRoutesByTo } from "@/routeTree.gen"

export interface NavItem {
  to: keyof FileRoutesByTo
  label: string
  short?: string
  icon: LucideIcon
}

export const CANDIDATE_NAV: NavItem[] = [
  { to: "/painel", label: "Meu painel", short: "Painel", icon: LayoutDashboardIcon },
  { to: "/concurso", label: "Sobre o concurso", short: "Concurso", icon: InfoIcon },
  { to: "/ranking", label: "Ranking geral", short: "Ranking", icon: ListOrderedIcon },
  { to: "/estatisticas", label: "Estatísticas", short: "Estatísticas", icon: BarChart3Icon },
  { to: "/evolucao", label: "Evolução", icon: LineChartIcon },
  { to: "/simulador", label: "Simulador", short: "Simulador", icon: CalculatorIcon },
  { to: "/cronograma", label: "Cronograma", icon: CalendarClockIcon },
  { to: "/publicacoes", label: "Publicações oficiais", icon: FileTextIcon },
]

/** Telas pessoais, que só existem para quem entrou com o número de inscrição. */
export const SOMENTE_COM_INSCRICAO: NavItem["to"][] = ["/painel", "/evolucao"]

/** Navegação do candidato; visitantes (sem inscrição) não veem as telas pessoais. */
export function navCandidato(visitante: boolean): NavItem[] {
  return visitante ? CANDIDATE_NAV.filter((i) => !SOMENTE_COM_INSCRICAO.includes(i.to)) : CANDIDATE_NAV
}

/** Itens fixos da navegação inferior no celular; o restante fica em "Mais". */
export const MOBILE_PRIMARY: NavItem["to"][] = ["/painel", "/concurso", "/ranking", "/estatisticas", "/simulador"]

export const ADMIN_NAV: NavItem[] = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboardIcon },
  { to: "/admin/importacao", label: "Importação de resultados", icon: FileUpIcon },
  { to: "/admin/candidatos", label: "Candidatos", icon: UsersIcon },
  { to: "/admin/etapas", label: "Etapas", icon: ClipboardListIcon },
  { to: "/admin/publicacoes", label: "Publicações", icon: FileTextIcon },
  { to: "/admin/historico", label: "Histórico de alterações", icon: HistoryIcon },
  { to: "/admin/metricas", label: "Métricas de acesso", icon: ActivityIcon },
  { to: "/admin/configuracoes", label: "Configurações", icon: SettingsIcon },
]

export const PAGE_TITLES: Record<string, string> = Object.fromEntries(
  [...CANDIDATE_NAV, ...ADMIN_NAV].map((i) => [i.to, i.label]),
)

export { DatabaseIcon }
