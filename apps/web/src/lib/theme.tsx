import * as React from "react"

export type ThemePreference = "dark" | "light" | "system"
type Resolved = "dark" | "light"

const STORAGE_KEY = "radar-theme"

interface ThemeContextValue {
  theme: ThemePreference
  resolved: Resolved
  setTheme: (t: ThemePreference) => void
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null)

function systemTheme(): Resolved {
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"
}

function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v === "dark" || v === "light" || v === "system") return v
  } catch {
    /* armazenamento indisponível */
  }
  return "dark" // modo escuro é o padrão
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<ThemePreference>(readPreference)
  const [system, setSystem] = React.useState<Resolved>(systemTheme)
  const resolved: Resolved = theme === "system" ? system : theme

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)")
    const onChange = () => setSystem(mq.matches ? "light" : "dark")
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  React.useEffect(() => {
    const root = document.documentElement
    root.classList.remove("dark", "light")
    root.classList.add(resolved)
    const meta = document.querySelector('meta[name="theme-color"]')
    meta?.setAttribute("content", resolved === "dark" ? "#090F1B" : "#F5F7FB")
  }, [resolved])

  const setTheme = React.useCallback((t: ThemePreference) => {
    try {
      localStorage.setItem(STORAGE_KEY, t)
    } catch {
      /* ignora */
    }
    setThemeState(t)
  }, [])

  const value = React.useMemo(() => ({ theme, resolved, setTheme }), [theme, resolved, setTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = React.useContext(ThemeContext)
  if (!ctx) throw new Error("useTheme deve ser usado dentro de ThemeProvider")
  return ctx
}
