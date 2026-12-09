import type { CargoSlug, RegrasClassificacao } from "@radar/shared"
import type { Env } from "../env"
import { ApiError } from "../lib/http"

export type Ambiente = "demonstracao" | "referencia" | "oficial"

export interface CargoCtx {
  id: string
  slug: CargoSlug
  nome: string
  notaObjetivaMax: number
  notaDiscursivaMax: number
  regras: RegrasClassificacao | null
  versaoAtiva: { id: string; numero: number; publicadaEm: string; descricao: string; publicacaoId: string | null } | null
}

export interface Contexto {
  concurso: { id: string; slug: string; nome: string; ambiente: Ambiente }
  cargos: CargoCtx[]
  versaoDados: number
  exibirNomes: boolean
  turnstileObrigatorio: boolean
}

/**
 * Contexto do concurso ativo. Fica em memória no isolate e é invalidado sempre que
 * `versao_dados` muda (incrementada atomicamente a cada publicação/alteração).
 */
let cache: { versao: number; ctx: Contexto; verificadoEm: number } | null = null

export async function versaoDados(db: D1Database): Promise<number> {
  const r = await db.prepare("SELECT valor FROM configuracoes WHERE chave = 'versao_dados'").first<{ valor: string }>()
  return r ? Number(JSON.parse(r.valor)) : 0
}

export function invalidarContexto() {
  cache = null
}

export async function contexto(env: Env): Promise<Contexto> {
  // Revalida no máximo a cada 5 s por isolate — uma consulta mínima por chave primária.
  if (cache && Date.now() - cache.verificadoEm < 5000) return cache.ctx
  const versao = await versaoDados(env.DB)
  if (cache && cache.versao === versao) {
    cache.verificadoEm = Date.now()
    return cache.ctx
  }
  const concurso = await env.DB.prepare("SELECT id, slug, nome, ambiente FROM concursos WHERE ativo = 1 LIMIT 1").first<Contexto["concurso"]>()
  if (!concurso) throw new ApiError(503, "Nenhum concurso configurado. Execute as migrations e o seed.", "sem_concurso")
  const cargosRows = await env.DB.prepare(
    `SELECT c.id, c.slug, c.nome, c.nota_objetiva_max, c.nota_discursiva_max,
            (SELECT regras FROM regras_classificacao r WHERE r.cargo_id = c.id ORDER BY r.criado_em DESC, r.rowid DESC LIMIT 1) AS regras,
            v.id AS v_id, v.numero AS v_numero, v.publicada_em AS v_publicada_em, v.descricao AS v_descricao, v.publicacao_id AS v_publicacao_id
       FROM cargos c LEFT JOIN versoes_ranking v ON v.cargo_id = c.id AND v.ativa = 1
      WHERE c.concurso_id = ? ORDER BY c.ordem`,
  )
    .bind(concurso.id)
    .all<Record<string, unknown>>()
  const confs = await env.DB.prepare("SELECT chave, valor FROM configuracoes WHERE chave IN ('exibir_nomes', 'turnstile_obrigatorio')").all<{ chave: string; valor: string }>()
  const conf = Object.fromEntries(confs.results.map((r) => [r.chave, JSON.parse(r.valor)]))

  const ctx: Contexto = {
    concurso,
    versaoDados: versao,
    // As listas do Cebraspe são públicas e nominais: nomes aparecem por padrão.
    // O administrador pode ocultá-los em Configurações (exibir_nomes = false).
    exibirNomes: conf.exibir_nomes !== false,
    turnstileObrigatorio: conf.turnstile_obrigatorio === true,
    cargos: cargosRows.results.map((r) => ({
      id: r.id as string,
      slug: r.slug as CargoSlug,
      nome: r.nome as string,
      notaObjetivaMax: r.nota_objetiva_max as number,
      notaDiscursivaMax: r.nota_discursiva_max as number,
      regras: r.regras ? (JSON.parse(r.regras as string) as RegrasClassificacao) : null,
      versaoAtiva: r.v_id
        ? {
            id: r.v_id as string,
            numero: r.v_numero as number,
            publicadaEm: r.v_publicada_em as string,
            descricao: r.v_descricao as string,
            publicacaoId: (r.v_publicacao_id as string | null) ?? null,
          }
        : null,
    })),
  }
  cache = { versao, ctx, verificadoEm: Date.now() }
  return ctx
}

export function cargoPorSlug(ctx: Contexto, slug: string): CargoCtx {
  const c = ctx.cargos.find((x) => x.slug === slug)
  if (!c) throw new ApiError(404, "Cargo não encontrado.", "cargo")
  return c
}

export function cargoPorId(ctx: Contexto, id: string): CargoCtx {
  const c = ctx.cargos.find((x) => x.id === id)
  if (!c) throw new ApiError(404, "Cargo não encontrado.", "cargo")
  return c
}
