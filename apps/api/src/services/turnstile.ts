/** Validação do Cloudflare Turnstile sempre no backend. */
export async function validarTurnstile(secret: string, token: string | undefined, ip: string): Promise<boolean> {
  if (!token) return false
  const body = new FormData()
  body.append("secret", secret)
  body.append("response", token)
  if (ip !== "local") body.append("remoteip", ip)
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body })
    const data = (await res.json()) as { success: boolean }
    return data.success === true
  } catch {
    return false
  }
}
