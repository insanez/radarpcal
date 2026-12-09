import { useEffect, useState } from "react"

/** Contagem regressiva em dias/horas até uma data confirmada (AAAA-MM-DD, início do dia em Maceió, UTC−3). */
export function useCountdown(data: string | null) {
  const alvo = data ? new Date(data.length === 10 ? `${data}T00:00:00-03:00` : data).getTime() : null
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    if (!alvo) return
    const t = setInterval(() => setAgora(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [alvo])
  if (!alvo || Number.isNaN(alvo)) return null
  const diff = alvo - agora
  if (diff <= 0) return { passou: true, dias: 0, horas: 0 }
  return { passou: false, dias: Math.floor(diff / 864e5), horas: Math.floor((diff % 864e5) / 36e5) }
}
