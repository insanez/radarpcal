/**
 * Cliente HTTP da API. Todas as chamadas são same-origin, com cookie HttpOnly de sessão.
 * Requisições que alteram estado enviam um cabeçalho customizado, exigido pelo backend
 * como proteção adicional contra CSRF (além de SameSite e verificação de Origin).
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public details?: unknown,
  ) {
    super(message)
    this.name = "ApiError"
  }
}

type Query = Record<string, string | number | boolean | null | undefined>

function withQuery(path: string, query?: Query) {
  if (!query) return path
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v))
  const s = qs.toString()
  return s ? `${path}?${s}` : path
}

export async function api<T>(
  path: string,
  opts: { method?: string; body?: unknown; query?: Query; signal?: AbortSignal; form?: FormData } = {},
): Promise<T> {
  const method = opts.method ?? "GET"
  const headers: Record<string, string> = { Accept: "application/json" }
  if (method !== "GET") headers["X-Radar-Request"] = "1"
  let body: BodyInit | undefined
  if (opts.form) body = opts.form
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json"
    body = JSON.stringify(opts.body)
  }
  let res: Response
  try {
    res = await fetch(withQuery(`/api${path}`, opts.query), { method, headers, body, signal: opts.signal, credentials: "same-origin" })
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e
    throw new ApiError(0, "Não foi possível conectar ao servidor. Verifique sua conexão.")
  }
  if (res.status === 204) return undefined as T
  const data = (await res.json().catch(() => null)) as { error?: { message?: string; code?: string; details?: unknown } } | null
  if (!res.ok) {
    throw new ApiError(res.status, data?.error?.message ?? "Ocorreu um erro inesperado.", data?.error?.code, data?.error?.details)
  }
  return data as T
}
