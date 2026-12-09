/**
 * Pipeline de publicação de resultados.
 *
 * Usado pela API (ao aprovar uma importação) e pelo gerador de dados fictícios,
 * garantindo que ambos produzam exatamente as mesmas versões, snapshots e estatísticas.
 *
 * Fluxo: registros importados → validação → comparação com o estado anterior (prévia)
 *        → aplicação → classificação → estatísticas → snapshot.
 */
import { MODALIDADES, SITUACOES, estaConcorrendo, type Modalidade, type Situacao } from "./constants"
import { parseScore } from "./decimal"
import { calcularClassificacao, type Classificacao, type RegrasClassificacao } from "./ranking"
import { histograma, resumir, type FaixaHistograma, type ResumoNotas } from "./stats"
import { normalizarInscricao } from "./text"

export interface EstadoCandidato {
  id: string
  inscricao: string
  nome: string
  modalidades: Modalidade[]
  situacao: Situacao
  notaObjetiva: number | null
  notaDiscursiva: number | null
  classificacaoOficial: number | null
}

/** Registro bruto, como vem de CSV/JSON ou da ferramenta Python. */
export interface RegistroBruto {
  linha?: number
  inscricao: string
  nome?: string | null
  modalidades?: string | string[] | null
  notaObjetiva?: string | number | null
  notaDiscursiva?: string | number | null
  situacao?: string | null
  classificacaoOficial?: string | number | null
}

export interface RegistroValidado {
  linha: number
  inscricao: string
  nome: string | null
  modalidades: Modalidade[] | null
  notaObjetiva: number | null | undefined // undefined = coluna ausente (não altera)
  notaDiscursiva: number | null | undefined
  situacao: Situacao | null
  classificacaoOficial: number | null
}

export interface Inconsistencia {
  linha: number
  inscricao: string
  motivo: string
}

export interface LimitesNotas {
  objetivaMax: number // centésimos
  discursivaMax: number
}

const SITUACAO_ALIASES: Record<string, Situacao> = {
  ativo: "ativo",
  aprovado: "ativo",
  apto: "ativo",
  classificado: "ativo",
  eliminado: "eliminado",
  inapto: "eliminado",
  reprovado: "eliminado",
  "nao recomendado": "eliminado",
  desistente: "desistente",
  ausente: "ausente",
  faltoso: "ausente",
  aguardando: "aguardando",
  reintegrado: "reintegrado",
  "sub judice": "pendente",
  pendente: "pendente",
}

export function normalizarSituacao(v: string | null | undefined): Situacao | null | "invalida" {
  if (v === null || v === undefined || v.trim() === "") return null
  const k = v
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
  if ((SITUACOES as readonly string[]).includes(k)) return k as Situacao
  return SITUACAO_ALIASES[k] ?? "invalida"
}

function normalizarModalidades(v: RegistroBruto["modalidades"]): Modalidade[] | null | "invalida" {
  if (v === null || v === undefined || v === "") return null
  const parts = (Array.isArray(v) ? v : v.split(/[;,|]/)).map((s) => s.trim().toLowerCase()).filter(Boolean)
  const set = new Set<Modalidade>(["ampla"])
  for (const p of parts) {
    if (p === "ampla" || p === "ac") set.add("ampla")
    else if (p === "negros" || p === "ppp" || p === "negro") set.add("negros")
    else if (p === "pcd" || p === "deficiencia") set.add("pcd")
    else return "invalida"
  }
  return MODALIDADES.filter((m) => set.has(m))
}

export function validarRegistros(
  brutos: RegistroBruto[],
  limites: LimitesNotas,
): { validos: RegistroValidado[]; duplicados: Inconsistencia[]; inconsistentes: Inconsistencia[] } {
  const validos: RegistroValidado[] = []
  const duplicados: Inconsistencia[] = []
  const inconsistentes: Inconsistencia[] = []
  const vistos = new Map<string, RegistroValidado>()

  brutos.forEach((b, i) => {
    const linha = b.linha ?? i + 1
    const inscricao = normalizarInscricao(String(b.inscricao ?? ""))
    const erro = (motivo: string) => inconsistentes.push({ linha, inscricao, motivo })
    if (inscricao.length < 5 || inscricao.length > 12) return erro("Número de inscrição inválido")

    const lerNota = (v: RegistroBruto["notaObjetiva"], max: number, nome: string): number | null | undefined | "erro" => {
      if (v === undefined) return undefined
      if (v === null || v === "") return null
      const n = parseScore(v)
      if (n === null) {
        erro(`${nome} em formato inválido`)
        return "erro"
      }
      if (n < 0 || n > max) {
        erro(`${nome} fora do intervalo permitido`)
        return "erro"
      }
      return n
    }
    const notaObjetiva = lerNota(b.notaObjetiva, limites.objetivaMax, "Nota objetiva")
    const notaDiscursiva = lerNota(b.notaDiscursiva, limites.discursivaMax, "Nota discursiva")
    if (notaObjetiva === "erro" || notaDiscursiva === "erro") return

    const situacao = normalizarSituacao(b.situacao)
    if (situacao === "invalida") return erro(`Situação desconhecida: "${b.situacao}"`)
    const modalidades = normalizarModalidades(b.modalidades)
    if (modalidades === "invalida") return erro("Modalidade de concorrência desconhecida")

    let classificacaoOficial: number | null = null
    if (b.classificacaoOficial !== undefined && b.classificacaoOficial !== null && b.classificacaoOficial !== "") {
      const n = Number(String(b.classificacaoOficial).replace(/\D/g, ""))
      if (!Number.isSafeInteger(n) || n < 1) return erro("Classificação oficial inválida")
      classificacaoOficial = n
    }

    const reg: RegistroValidado = {
      linha,
      inscricao,
      nome: b.nome?.trim() || null,
      modalidades,
      notaObjetiva,
      notaDiscursiva,
      situacao,
      classificacaoOficial,
    }
    const anterior = vistos.get(inscricao)
    if (anterior) {
      const igual = JSON.stringify({ ...anterior, linha: 0 }) === JSON.stringify({ ...reg, linha: 0 })
      duplicados.push({
        linha,
        inscricao,
        motivo: igual ? `Registro repetido (linha ${anterior.linha})` : `Inscrição repetida com dados divergentes (linha ${anterior.linha})`,
      })
      if (!igual) inconsistentes.push({ linha, inscricao, motivo: "Inscrição duplicada com dados divergentes" })
      return
    }
    vistos.set(inscricao, reg)
    validos.push(reg)
  })
  // Registros duplicados com dados divergentes são inconsistentes: removemos a primeira ocorrência também.
  const divergentes = new Set(inconsistentes.filter((x) => x.motivo.startsWith("Inscrição duplicada")).map((x) => x.inscricao))
  return { validos: validos.filter((v) => !divergentes.has(v.inscricao)), duplicados, inconsistentes }
}

export interface AlteracaoCandidato {
  inscricao: string
  candidatoId: string | null
  nome: string | null
  antes: Pick<EstadoCandidato, "notaObjetiva" | "notaDiscursiva" | "situacao" | "classificacaoOficial"> | null
  depois: Pick<EstadoCandidato, "notaObjetiva" | "notaDiscursiva" | "situacao" | "classificacaoOficial">
}

export interface PreviaImportacao {
  novos: AlteracaoCandidato[]
  existentes: number
  duplicados: Inconsistencia[]
  notasAlteradas: AlteracaoCandidato[]
  eliminacoes: AlteracaoCandidato[]
  reintegracoes: AlteracaoCandidato[]
  outrasSituacoes: AlteracaoCandidato[]
  inconsistentes: Inconsistencia[]
  naoLocalizados: { candidatoId: string; inscricao: string; nome: string }[]
  pendentesRevisao: AlteracaoCandidato[]
  /** Classificações alteradas são preenchidas após o recálculo. */
  classificacoesAlteradas: number
  totalRegistros: number
}

export interface OpcoesAplicacao {
  /** Quando true, novos candidatos sem nome viram pendência de revisão em vez de serem criados. */
  exigirNomeParaNovos: boolean
  gerarId: (inscricao: string) => string
}

/**
 * Compara registros validados com o estado atual e produz o novo estado + prévia.
 * Não altera `estado` (imutável): a publicação só ocorre após confirmação do administrador.
 */
export function aplicarImportacao(
  estado: EstadoCandidato[],
  validacao: ReturnType<typeof validarRegistros>,
  opcoes: OpcoesAplicacao,
): { novoEstado: EstadoCandidato[]; previa: PreviaImportacao } {
  const porInscricao = new Map(estado.map((c) => [c.inscricao, c]))
  const novoEstado = new Map(estado.map((c) => [c.inscricao, { ...c }]))
  const previa: PreviaImportacao = {
    novos: [],
    existentes: 0,
    duplicados: validacao.duplicados,
    notasAlteradas: [],
    eliminacoes: [],
    reintegracoes: [],
    outrasSituacoes: [],
    inconsistentes: [...validacao.inconsistentes],
    naoLocalizados: [],
    pendentesRevisao: [],
    classificacoesAlteradas: 0,
    totalRegistros: validacao.validos.length + validacao.duplicados.length + validacao.inconsistentes.length,
  }
  const localizados = new Set<string>()
  const snap = (c: EstadoCandidato) => ({
    notaObjetiva: c.notaObjetiva,
    notaDiscursiva: c.notaDiscursiva,
    situacao: c.situacao,
    classificacaoOficial: c.classificacaoOficial,
  })

  for (const r of validacao.validos) {
    localizados.add(r.inscricao)
    const atual = porInscricao.get(r.inscricao)
    if (!atual) {
      const alt: AlteracaoCandidato = {
        inscricao: r.inscricao,
        candidatoId: null,
        nome: r.nome,
        antes: null,
        depois: {
          notaObjetiva: r.notaObjetiva ?? null,
          notaDiscursiva: r.notaDiscursiva ?? null,
          situacao: r.situacao ?? "ativo",
          classificacaoOficial: r.classificacaoOficial,
        },
      }
      if (!r.nome && opcoes.exigirNomeParaNovos) {
        previa.pendentesRevisao.push(alt)
        continue
      }
      const id = opcoes.gerarId(r.inscricao)
      alt.candidatoId = id
      previa.novos.push(alt)
      novoEstado.set(r.inscricao, {
        id,
        inscricao: r.inscricao,
        nome: r.nome ?? "Nome não informado",
        modalidades: r.modalidades ?? ["ampla"],
        ...alt.depois,
      })
      continue
    }

    previa.existentes++
    const prox = novoEstado.get(r.inscricao)!
    if (r.notaObjetiva !== undefined) prox.notaObjetiva = r.notaObjetiva
    if (r.notaDiscursiva !== undefined) prox.notaDiscursiva = r.notaDiscursiva
    if (r.classificacaoOficial !== null) prox.classificacaoOficial = r.classificacaoOficial
    if (r.modalidades) prox.modalidades = r.modalidades
    if (r.situacao) {
      const saiu = !estaConcorrendo(atual.situacao)
      if (saiu && (r.situacao === "ativo" || r.situacao === "reintegrado")) prox.situacao = "reintegrado"
      else if (atual.situacao === "reintegrado" && r.situacao === "ativo") prox.situacao = "reintegrado"
      else prox.situacao = r.situacao
    }

    const alt: AlteracaoCandidato = { inscricao: r.inscricao, candidatoId: atual.id, nome: atual.nome, antes: snap(atual), depois: snap(prox) }
    if (prox.notaObjetiva !== atual.notaObjetiva || prox.notaDiscursiva !== atual.notaDiscursiva) previa.notasAlteradas.push(alt)
    if (prox.situacao !== atual.situacao) {
      if (prox.situacao === "eliminado") previa.eliminacoes.push(alt)
      else if (prox.situacao === "reintegrado") previa.reintegracoes.push(alt)
      else previa.outrasSituacoes.push(alt)
    }
    if (prox.situacao === "pendente" && atual.situacao !== "pendente") previa.pendentesRevisao.push(alt)
  }

  // Ausência em uma publicação NÃO elimina: apenas informamos para conferência.
  for (const c of estado) {
    if (!localizados.has(c.inscricao) && estaConcorrendo(c.situacao)) {
      previa.naoLocalizados.push({ candidatoId: c.id, inscricao: c.inscricao, nome: c.nome })
    }
  }

  return { novoEstado: [...novoEstado.values()], previa }
}

export interface CorteObservado {
  modalidade: Modalidade
  imediatas: number | null // nota total do último candidato na zona
  reserva: number | null
}

export interface EstatisticasVersao {
  totalMonitorados: number
  porSituacao: Record<Situacao, number>
  concorrendo: number
  notasTotal: ResumoNotas
  notasObjetiva: ResumoNotas
  notasDiscursiva: ResumoNotas
  histogramaTotal: FaixaHistograma[]
  larguraFaixa: number
  cortes: CorteObservado[]
  vagas: { imediatas: number; reserva: number }
  empatesPendentes: number
}

export function calcularEstatisticas(
  estado: EstadoCandidato[],
  classificacao: Classificacao[],
  regras: RegrasClassificacao,
  larguraFaixa = 500,
): EstatisticasVersao {
  const porSituacao = Object.fromEntries(SITUACOES.map((s) => [s, 0])) as Record<Situacao, number>
  for (const c of estado) porSituacao[c.situacao]++
  const concorrendo = estado.filter((c) => estaConcorrendo(c.situacao))
  const totais = classificacao.filter((c) => c.posicao !== null && c.notaTotal !== null).map((c) => c.notaTotal!)

  const cortes: CorteObservado[] = MODALIDADES.map((m) => {
    const naZona = (z: "imediatas" | "reserva") =>
      classificacao.filter((c) => c.zona === z && c.zonaModalidade === m && c.notaTotal !== null).map((c) => c.notaTotal!)
    const im = naZona("imediatas")
    const re = naZona("reserva")
    return { modalidade: m, imediatas: im.length ? Math.min(...im) : null, reserva: re.length ? Math.min(...re) : null }
  })
  const soma = (r: Record<Modalidade, number>) => MODALIDADES.reduce((s, m) => s + r[m], 0)

  return {
    totalMonitorados: estado.length,
    porSituacao,
    concorrendo: concorrendo.length,
    notasTotal: resumir(totais),
    notasObjetiva: resumir(concorrendo.flatMap((c) => (c.notaObjetiva === null ? [] : [c.notaObjetiva]))),
    notasDiscursiva: resumir(concorrendo.flatMap((c) => (c.notaDiscursiva === null ? [] : [c.notaDiscursiva]))),
    histogramaTotal: histograma(totais, larguraFaixa),
    larguraFaixa,
    cortes,
    vagas: { imediatas: soma(regras.vagas), reserva: soma(regras.cadastroReserva) },
    empatesPendentes: classificacao.filter((c) => c.empatePendente).length,
  }
}

/** Executa a classificação e as estatísticas de uma versão. */
export function processarVersao(estado: EstadoCandidato[], regras: RegrasClassificacao) {
  const classificacao = calcularClassificacao(
    estado.map((c) => ({
      id: c.id,
      modalidades: c.modalidades,
      situacao: c.situacao,
      notaObjetiva: c.notaObjetiva,
      notaDiscursiva: c.notaDiscursiva,
    })),
    regras,
  )
  const estatisticas = calcularEstatisticas(estado, classificacao, regras)
  return { classificacao, estatisticas }
}

/** Conta classificações que mudaram entre duas versões (para a prévia). */
export function contarClassificacoesAlteradas(antes: Classificacao[], depois: Classificacao[]): number {
  const m = new Map(antes.map((c) => [c.id, c.posicao]))
  return depois.filter((c) => m.get(c.id) !== c.posicao).length
}
