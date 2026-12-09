import { useEffect } from "react"
import { useRegisterSW } from "virtual:pwa-register/react"
import { toast } from "sonner"

/**
 * Atualização controlada: uma nova versão só é ativada quando o usuário confirma.
 */
export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true })

  useEffect(() => {
    if (!needRefresh) return
    toast("Nova versão disponível", {
      description: "Atualize para usar a versão mais recente do Radar PCAL.",
      duration: Number.POSITIVE_INFINITY,
      action: { label: "Atualizar", onClick: () => void updateServiceWorker(true) },
    })
  }, [needRefresh, updateServiceWorker])

  return null
}
