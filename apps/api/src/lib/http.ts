import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { ZodError } from "zod"

export class ApiError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    message: string,
    public code = "erro",
    public details?: unknown,
  ) {
    super(message)
  }
}

export const naoAutorizado = () => new ApiError(401, "Sessão inválida ou expirada. Acesse novamente com sua inscrição.", "sessao_invalida")
export const proibido = (msg = "Acesso não permitido.") => new ApiError(403, msg, "proibido")
export const naoEncontrado = (msg = "Registro não encontrado.") => new ApiError(404, msg, "nao_encontrado")
export const requisicaoInvalida = (msg: string, details?: unknown) => new ApiError(400, msg, "requisicao_invalida", details)

export function onError(err: Error, c: Context) {
  if (err instanceof ApiError) {
    return c.json({ error: { message: err.message, code: err.code, details: err.details } }, err.status)
  }
  if (err instanceof ZodError) {
    return c.json(
      { error: { message: "Dados inválidos.", code: "validacao", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) } },
      400,
    )
  }
  if (err instanceof HTTPException) {
    return c.json({ error: { message: err.message || "Erro na requisição.", code: "http" } }, err.status)
  }
  // Nunca expor detalhes internos; o log não contém inscrições completas.
  console.error("erro_interno", err.name, err.message)
  return c.json({ error: { message: "Erro interno. Tente novamente em instantes.", code: "interno" } }, 500)
}
