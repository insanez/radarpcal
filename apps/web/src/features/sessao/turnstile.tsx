import { useEffect, useRef } from "react"

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string
      reset: (id?: string) => void
      remove: (id: string) => void
    }
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"

function carregarScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  const existente = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`)
  return new Promise((resolve, reject) => {
    const s = existente ?? Object.assign(document.createElement("script"), { src: SCRIPT, async: true, defer: true })
    s.addEventListener("load", () => resolve())
    s.addEventListener("error", () => reject(new Error("turnstile")))
    if (!existente) document.head.appendChild(s)
  })
}

/** Widget do Cloudflare Turnstile; o token é sempre validado no backend. */
export function Turnstile({ siteKey, onToken, resetKey }: { siteKey: string; onToken: (t: string | null) => void; resetKey: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const idRef = useRef<string | null>(null)
  const onTokenRef = useRef(onToken)
  onTokenRef.current = onToken

  useEffect(() => {
    let cancel = false
    carregarScript()
      .then(() => {
        if (cancel || !ref.current || !window.turnstile) return
        idRef.current = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          theme: document.documentElement.classList.contains("light") ? "light" : "dark",
          language: "pt-br",
          callback: (t: string) => onTokenRef.current(t),
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => onTokenRef.current(null),
        })
      })
      .catch(() => onTokenRef.current(null))
    return () => {
      cancel = true
      if (idRef.current) window.turnstile?.remove(idRef.current)
    }
  }, [siteKey])

  useEffect(() => {
    if (resetKey > 0 && idRef.current) window.turnstile?.reset(idRef.current)
  }, [resetKey])

  return <div ref={ref} className="flex min-h-[65px] justify-center" />
}
