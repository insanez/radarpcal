import { estaConcorrendo, type Modalidade, type Situacao, type Zona } from "./constants"

/**
 * Regras de classificação configuráveis por cargo.
 * Nada aqui é presumido: os valores vêm do edital, cadastrados pelo administrador.
 */
export interface RegrasClassificacao {
  /** Pesos inteiros das provas para compor a nota total. */
  pesos: { objetiva: number; discursiva: number }
  /** Critérios de desempate, na ordem do edital. */
  criteriosDesempate: CriterioDesempate[]
  /** Vagas imediatas por modalidade. */
  vagas: Record<Modalidade, number>
  /** Cadastro de reserva por modalidade. */
  cadastroReserva: Record<Modalidade, number>
  /** Vagas reservadas não preenchidas revertem para a ampla concorrência. */
  reverterVagasNaoPreenchidas: boolean
}

/**
 * Critérios suportados. Os que dependem de dados que a plataforma não armazena
 * (ex.: idade) não podem ser aplicados: o empate é marcado como pendente.
 */
export const CRITERIOS_DESEMPATE = ["maior_discursiva", "maior_objetiva", "maior_idade", "sorteio"] as const
export type CriterioDesempate = (typeof CRITERIOS_DESEMPATE)[number]
export const CRITERIO_DESEMPATE_LABEL: Record<CriterioDesempate, string> = {
  maior_discursiva: "Maior nota na prova discursiva",
  maior_objetiva: "Maior nota na prova objetiva",
  maior_idade: "Maior idade (dado não armazenado)",
  sorteio: "Sorteio público (dado não armazenado)",
}

export interface CandidatoRanking {
  id: string
  modalidades: Modalidade[] // sempre contém "ampla"; cotistas concorrem também nas listas reservadas
  situacao: Situacao
  notaObjetiva: number | null // centésimos
  notaDiscursiva: number | null
}

export interface Classificacao {
  id: string
  notaTotal: number | null
  /** Posição geral calculada (empates não resolvidos compartilham a menor posição). */
  posicao: number | null
  /** Posição nas listas reservadas a que o candidato pertence. */
  posicaoModalidade: Partial<Record<Modalidade, number>>
  empatePendente: boolean
  zona: Zona
  /** Modalidade pela qual o candidato está na zona estimada. */
  zonaModalidade: Modalidade | null
  /** Posições que faltam para entrar na zona de vagas imediatas (0 = dentro). */
  distanciaImediatas: number | null
  /** Posições que faltam para entrar na zona de cadastro de reserva (0 = dentro). */
  distanciaReserva: number | null
}

export function notaTotal(c: Pick<CandidatoRanking, "notaObjetiva" | "notaDiscursiva">, r: RegrasClassificacao): number | null {
  if (c.notaObjetiva === null) return null
  const disc = r.pesos.discursiva > 0 ? c.notaDiscursiva : 0
  if (disc === null) return c.notaObjetiva * r.pesos.objetiva
  return c.notaObjetiva * r.pesos.objetiva + disc * r.pesos.discursiva
}

/** Compara dois candidatos segundo os critérios. Retorna null quando o empate não pode ser resolvido. */
function comparar(
  a: CandidatoRanking & { total: number },
  b: CandidatoRanking & { total: number },
  criterios: CriterioDesempate[],
): number | null {
  if (a.total !== b.total) return b.total - a.total
  for (const c of criterios) {
    if (c === "maior_discursiva") {
      const d = (b.notaDiscursiva ?? -1) - (a.notaDiscursiva ?? -1)
      if (d !== 0) return d
    } else if (c === "maior_objetiva") {
      const d = (b.notaObjetiva ?? -1) - (a.notaObjetiva ?? -1)
      if (d !== 0) return d
    } else {
      // Critério sem dados disponíveis: não inventamos uma ordem.
      return null
    }
  }
  return null
}

/**
 * Calcula a classificação recalculada pelo sistema.
 * - Apenas candidatos concorrendo (ativo, aguardando, reintegrado, pendente) são classificados.
 * - Ausência de uma publicação NÃO elimina ninguém: isso é tratado na importação, não aqui.
 * - Empates não resolvíveis com os dados disponíveis compartilham posição e são sinalizados.
 * - As zonas respeitam as vagas por modalidade, não um limite global.
 */
export function calcularClassificacao(candidatos: CandidatoRanking[], regras: RegrasClassificacao): Classificacao[] {
  const concorrendo = candidatos
    .filter((c) => estaConcorrendo(c.situacao))
    .map((c) => ({ ...c, total: notaTotal(c, regras) }))
    .filter((c): c is CandidatoRanking & { total: number } => c.total !== null)

  // Ordenação estável: empates não resolvidos mantêm ordem por id (apenas para exibição).
  concorrendo.sort((a, b) => comparar(a, b, regras.criteriosDesempate) ?? a.id.localeCompare(b.id))

  const resultado = new Map<string, Classificacao>()
  const pendentes = new Set<string>()

  // Posição geral com empates.
  let posAnterior = 0
  for (let i = 0; i < concorrendo.length; i++) {
    const atual = concorrendo[i]!
    const anterior = concorrendo[i - 1]
    let pos = i + 1
    if (anterior && comparar(anterior, atual, regras.criteriosDesempate) === null) {
      pos = posAnterior
      pendentes.add(anterior.id)
      pendentes.add(atual.id)
    }
    posAnterior = pos
    resultado.set(atual.id, {
      id: atual.id,
      notaTotal: atual.total,
      posicao: pos,
      posicaoModalidade: {},
      empatePendente: false,
      zona: "demais",
      zonaModalidade: null,
      distanciaImediatas: null,
      distanciaReserva: null,
    })
  }
  for (const id of pendentes) resultado.get(id)!.empatePendente = true

  // Posições nas listas reservadas.
  const listas: Record<Modalidade, (CandidatoRanking & { total: number })[]> = { ampla: concorrendo, negros: [], pcd: [] }
  for (const c of concorrendo) {
    for (const m of c.modalidades) if (m !== "ampla") listas[m].push(c)
  }
  for (const m of ["negros", "pcd"] as const) {
    let pAnt = 0
    listas[m].forEach((c, i) => {
      const prev = listas[m][i - 1]
      const p = prev && resultado.get(prev.id)!.posicao === resultado.get(c.id)!.posicao && pendentes.has(c.id) ? pAnt : i + 1
      pAnt = p
      resultado.get(c.id)!.posicaoModalidade[m] = p
    })
  }

  atribuirZonas(listas, resultado, regras)

  // Candidatos fora da concorrência aparecem sem posição.
  for (const c of candidatos) {
    if (!resultado.has(c.id)) {
      resultado.set(c.id, {
        id: c.id,
        notaTotal: notaTotal(c, regras),
        posicao: null,
        posicaoModalidade: {},
        empatePendente: false,
        zona: "fora",
        zonaModalidade: null,
        distanciaImediatas: null,
        distanciaReserva: null,
      })
    }
  }
  return candidatos.map((c) => resultado.get(c.id)!)
}

function atribuirZonas(
  listas: Record<Modalidade, (CandidatoRanking & { total: number })[]>,
  resultado: Map<string, Classificacao>,
  regras: RegrasClassificacao,
) {
  const reservadas = ["negros", "pcd"] as const

  const preencher = (limiteAmpla: number, limiteReservado: Record<"negros" | "pcd", number>, zona: Zona, jaAtribuidos: Set<string>) => {
    const atribuidos = new Set<string>()
    const corteAmpla = { ultimaPosicao: 0 }
    let n = 0
    for (const c of listas.ampla) {
      if (n >= limiteAmpla) break
      if (jaAtribuidos.has(c.id)) continue
      atribuidos.add(c.id)
      n++
      corteAmpla.ultimaPosicao = resultado.get(c.id)!.posicao!
    }
    const cortes: Partial<Record<Modalidade, number>> = { ampla: corteAmpla.ultimaPosicao }
    const preenchidas: Record<"negros" | "pcd", number> = { negros: 0, pcd: 0 }
    for (const m of reservadas) {
      let k = 0
      for (const c of listas[m]) {
        if (k >= limiteReservado[m]) break
        if (jaAtribuidos.has(c.id) || atribuidos.has(c.id)) continue
        atribuidos.add(c.id)
        k++
        cortes[m] = resultado.get(c.id)!.posicaoModalidade[m]
        resultado.get(c.id)!.zonaModalidade = m
      }
      preenchidas[m] = k
    }
    for (const id of atribuidos) {
      const r = resultado.get(id)!
      r.zona = zona
      if (!r.zonaModalidade) r.zonaModalidade = "ampla"
    }
    return { atribuidos, cortes, preenchidas }
  }

  const naoPreenchidas = (lim: Record<"negros" | "pcd", number>, preenchidas: Record<"negros" | "pcd", number>) =>
    regras.reverterVagasNaoPreenchidas ? reservadas.reduce((s, m) => s + Math.max(0, lim[m] - preenchidas[m]), 0) : 0

  // Vagas imediatas (duas passagens para reverter vagas reservadas não preenchidas).
  const limImediatas = { negros: regras.vagas.negros, pcd: regras.vagas.pcd }
  let imediatas = preencher(regras.vagas.ampla, limImediatas, "imediatas", new Set())
  const extraImediatas = naoPreenchidas(limImediatas, imediatas.preenchidas)
  if (extraImediatas > 0) {
    for (const id of imediatas.atribuidos) Object.assign(resultado.get(id)!, { zona: "demais", zonaModalidade: null })
    imediatas = preencher(regras.vagas.ampla + extraImediatas, limImediatas, "imediatas", new Set())
  }

  const limReserva = { negros: regras.cadastroReserva.negros, pcd: regras.cadastroReserva.pcd }
  let reserva = preencher(regras.cadastroReserva.ampla, limReserva, "reserva", imediatas.atribuidos)
  const extraReserva = naoPreenchidas(limReserva, reserva.preenchidas)
  if (extraReserva > 0) {
    for (const id of reserva.atribuidos) Object.assign(resultado.get(id)!, { zona: "demais", zonaModalidade: null })
    reserva = preencher(regras.cadastroReserva.ampla + extraReserva, limReserva, "reserva", imediatas.atribuidos)
  }

  // Distâncias: menor distância entre a lista geral e as listas reservadas do candidato.
  const corteReservaAmpla = reserva.cortes.ampla || imediatas.cortes.ampla || 0
  for (const r of resultado.values()) {
    if (r.posicao === null) continue
    const dist = (corte: number | undefined, pos: number | undefined) =>
      corte === undefined || pos === undefined || corte === 0 ? Number.POSITIVE_INFINITY : Math.max(0, pos - corte)
    let dImed = dist(imediatas.cortes.ampla, r.posicao)
    let dRes = dist(corteReservaAmpla, r.posicao)
    for (const m of reservadas) {
      const pm = r.posicaoModalidade[m]
      if (pm === undefined) continue
      dImed = Math.min(dImed, dist(imediatas.cortes[m], pm))
      dRes = Math.min(dRes, dist(reserva.cortes[m] ?? imediatas.cortes[m], pm))
    }
    if (r.zona === "imediatas") {
      dImed = 0
      dRes = 0
    } else if (r.zona === "reserva") dRes = 0
    r.distanciaImediatas = Number.isFinite(dImed) ? dImed : null
    r.distanciaReserva = Number.isFinite(dRes) ? dRes : null
  }
}

/**
 * Posição que cada candidato classificado teria considerando APENAS a nota da prova objetiva,
 * dentro do mesmo grupo de classificados da versão (quem tem `posicao`).
 *
 * Serve para mostrar quantas posições cada um ganhou ou perdeu com a prova discursiva (redação):
 * `posicaoObjetiva - posicao` (positivo = subiu com a redação).
 *
 * Só é calculada quando a discursiva compõe a nota (peso > 0) e a lista já traz notas da
 * discursiva; caso contrário, devolve um mapa vazio. Notas objetivas iguais compartilham a
 * menor posição (não aplicamos desempates que dependam da discursiva).
 */
export function calcularPosicoesSoObjetiva(
  candidatos: Pick<CandidatoRanking, "id" | "notaObjetiva" | "notaDiscursiva">[],
  classificacao: Pick<Classificacao, "id" | "posicao">[],
  regras: Pick<RegrasClassificacao, "pesos">,
): Map<string, number> {
  const out = new Map<string, number>()
  if (regras.pesos.discursiva <= 0) return out
  const classificados = new Set(classificacao.filter((c) => c.posicao !== null).map((c) => c.id))
  const grupo = candidatos.filter((c) => classificados.has(c.id) && c.notaObjetiva !== null) as (Pick<CandidatoRanking, "id" | "notaDiscursiva"> & {
    notaObjetiva: number
  })[]
  if (!grupo.some((c) => c.notaDiscursiva !== null)) return out
  grupo.sort((a, b) => b.notaObjetiva - a.notaObjetiva)
  let pos = 0
  grupo.forEach((c, i) => {
    if (i === 0 || grupo[i - 1]!.notaObjetiva !== c.notaObjetiva) pos = i + 1
    out.set(c.id, pos)
  })
  return out
}
