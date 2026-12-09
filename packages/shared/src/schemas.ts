import { z } from "zod"
import { CARGOS } from "./constants"

export const inscricaoSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ""))
  .pipe(z.string().min(5, "Informe o número de inscrição completo.").max(12, "Número de inscrição inválido."))

export const acessoSchema = z.object({
  /** Slug do concurso escolhido; o acesso fica restrito a ele. */
  concurso: z.string({ error: "Selecione o concurso." }).trim().regex(/^[a-z0-9-]{2,64}$/, "Selecione o concurso."),
  cargo: z.enum(CARGOS, { error: "Selecione o cargo." }),
  /** Opcional apenas em concursos que aceitam visitantes. */
  inscricao: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), inscricaoSchema.optional()),
  turnstileToken: z.string().max(4096).optional(),
})
export type AcessoInput = z.input<typeof acessoSchema>
