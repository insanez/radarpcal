import { useEffect } from "react"
import { api } from "@/lib/api"

const PAGINAS = new Set(["painel", "ranking", "estatisticas", "evolucao", "simulador", "cronograma", "publicacoes"])
const PULSO_MS = 2 * 60_000

/**
 * Métrica anônima de navegação: uma visualização por troca de página e um "pulso" a cada
 * 2 minutos enquanto a aba está visível (indicador "online agora" do painel administrativo).
 * Falhas são ignoradas: a métrica nunca interfere na navegação.
 */
export function useVisita(pathname: string) {
  const pagina = pathname.replace(/^\//, "").split("/")[0] ?? ""
  useEffect(() => {
    if (!PAGINAS.has(pagina)) return
    const enviar = (pulso: boolean) => void api("/visita", { method: "POST", body: { pagina, pulso } }).catch(() => {})
    enviar(false)
    const t = setInterval(() => {
      if (document.visibilityState === "visible") enviar(true)
    }, PULSO_MS)
    const aoVoltar = () => document.visibilityState === "visible" && enviar(true)
    document.addEventListener("visibilitychange", aoVoltar)
    return () => {
      clearInterval(t)
      document.removeEventListener("visibilitychange", aoVoltar)
    }
  }, [pagina])
}
