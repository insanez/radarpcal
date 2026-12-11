import type { CargoSlug, InfoConcurso, RegrasClassificacao } from "@radar/shared"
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
  concurso: {
    id: string
    slug: string
    nome: string
    orgao: string
    banca: string
    ambiente: Ambiente
    acessoLivre: boolean
    info: InfoConcurso | null
  }
  cargos: CargoCtx[]
  versaoDados: number
  exibirNomes: boolean
  turnstileObrigatorio: boolean
}

/**
 * Contexto de um concurso (o da sessão do candidato ou, sem id, o concurso ativo usado pela
 * administração). Fica em memória no isolate e é invalidado sempre que `versao_dados` muda
 * (incrementada atomicamente a cada publicação/alteração).
 */
const caches = new Map<string, { versao: number; ctx: Contexto; verificadoEm: number }>()
const ATIVO = "__ativo"

export async function versaoDados(db: D1Database): Promise<number> {
  const r = await db.prepare("SELECT valor FROM configuracoes WHERE chave = 'versao_dados'").first<{ valor: string }>()
  return r ? Number(JSON.parse(r.valor)) : 0
}

export function invalidarContexto() {
  caches.clear()
}

const COLUNAS_CONCURSO = "id, slug, nome, orgao, banca, ambiente, acesso_livre, info"

export function lerConcurso(r: Record<string, unknown>): Contexto["concurso"] {
  return {
    id: r.id as string,
    slug: r.slug as string,
    nome: r.nome as string,
    orgao: r.orgao as string,
    banca: r.banca as string,
    ambiente: r.ambiente as Ambiente,
    acessoLivre: r.acesso_livre === 1 || r.acesso_livre === true,
    info: r.info ? (JSON.parse(r.info as string) as InfoConcurso) : null,
  }
}

/** Contexto do concurso `concursoId` ou, se omitido, do concurso ativo (padrão da administração). */
export async function contexto(env: Env, concursoId?: string): Promise<Contexto> {
  const chave = concursoId ?? ATIVO
  const cache = caches.get(chave)
  // Revalida no máximo a cada 5 s por isolate — uma consulta mínima por chave primária.
  if (cache && Date.now() - cache.verificadoEm < 5000) return cache.ctx
  const versao = await versaoDados(env.DB)
  if (cache && cache.versao === versao) {
    cache.verificadoEm = Date.now()
    return cache.ctx
  }
  const row = concursoId
    ? await env.DB.prepare(`SELECT ${COLUNAS_CONCURSO} FROM concursos WHERE id = ?`).bind(concursoId).first<Record<string, unknown>>()
    : await env.DB.prepare(`SELECT ${COLUNAS_CONCURSO} FROM concursos WHERE ativo = 1 LIMIT 1`).first<Record<string, unknown>>()
  if (!row) {
    if (concursoId) throw new ApiError(404, "Concurso não encontrado.", "concurso")
    throw new ApiError(503, "Nenhum concurso configurado. Execute as migrations e o seed.", "sem_concurso")
  }
  const concurso = lerConcurso(row)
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
  caches.set(chave, { versao, ctx, verificadoEm: Date.now() })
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
