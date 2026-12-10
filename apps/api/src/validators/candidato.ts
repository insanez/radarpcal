import { CARGOS, CATEGORIAS_PUBLICACAO, SITUACOES, parseScore } from "@radar/shared"
import { z } from "zod"

const inteiroOpcional = (min: number, max: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? undefined : Number(v)))
    .pipe(z.number().int().min(min).max(max).optional())

const notaOpcional = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (v === undefined || v === "") return undefined
    const n = parseScore(v)
    if (n === null) {
      ctx.addIssue({ code: "custom", message: "Nota inválida" })
      return z.NEVER
    }
    return n
  })

export const rankingQuery = z.object({
  cargo: z.enum(CARGOS),
  pagina: inteiroOpcional(1, 100000).transform((v) => v ?? 1),
  porPagina: z
    .enum(["10", "25", "50", "100"])
    .optional()
    .transform((v) => Number(v ?? "25")),
  busca: z.string().trim().max(80).optional(),
  situacao: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",") : undefined))
    .pipe(z.array(z.enum(SITUACOES)).max(SITUACOES.length).optional()),
  notaMin: notaOpcional,
  notaMax: notaOpcional,
  posMin: inteiroOpcional(1, 1_000_000),
  posMax: inteiroOpcional(1, 1_000_000),
  ordem: z.enum(["posicao", "nota", "evolucao", "objetiva", "discursiva", "redacao", "etapa", "inicio"]).default("posicao"),
  direcao: z.enum(["asc", "desc"]).optional(),
  /** Ranking só da cota (PPP/PPIQ = "negros", PcD = "pcd"), com posições dentro dela. */
  cota: z.enum(["negros", "pcd"]).optional(),
})

export const cargoQuery = z.object({ cargo: z.enum(CARGOS).optional() })

export const publicacoesQuery = z.object({
  busca: z.string().trim().max(80).optional(),
  categoria: z.enum(CATEGORIAS_PUBLICACAO).optional(),
  etapa: z.string().max(64).optional(),
  de: z.iso.date().optional(),
  ate: z.iso.date().optional(),
  cargo: z.enum(CARGOS).optional(),
})

export const compararQuery = z.object({
  a: z.coerce.number().int().min(1),
  b: z.coerce.number().int().min(1),
})
