import { z } from "zod"
import { CARGOS } from "./constants"

export const inscricaoSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ""))
  .pipe(z.string().min(5, "Informe o número de inscrição completo.").max(12, "Número de inscrição inválido."))

export const acessoSchema = z.object({
  cargo: z.enum(CARGOS, { error: "Selecione o cargo." }),
  inscricao: inscricaoSchema,
  turnstileToken: z.string().max(4096).optional(),
})
export type AcessoInput = z.input<typeof acessoSchema>
