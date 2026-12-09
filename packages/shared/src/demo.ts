/**
 * Gerador determinístico de dados INTEIRAMENTE FICTÍCIOS para o ambiente de demonstração.
 *
 * Nada aqui representa resultados, vagas, regras, nomes ou datas oficiais.
 * A mesma semente sempre produz o mesmo conjunto, o que torna testes e seeds reprodutíveis.
 */
import type { CargoSlug, CategoriaPublicacao, Modalidade, Situacao, StatusEtapa, TipoEtapa, TipoResultado } from "./constants"
import type { RegrasClassificacao } from "./ranking"
import type { RegistroBruto } from "./pipeline"
import { formatScore } from "./decimal"

export const DEMO_SEED = 20260001

export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NOMES = [
  "Ana", "Bruno", "Camila", "Daniel", "Eduarda", "Felipe", "Gabriela", "Heitor", "Isabela", "João",
  "Karina", "Lucas", "Mariana", "Nicolas", "Olívia", "Pedro", "Quésia", "Rafael", "Sabrina", "Thiago",
  "Úrsula", "Vinícius", "Wesley", "Yasmin", "Alice", "Bernardo", "Cecília", "Davi", "Elisa", "Fábio",
  "Giovana", "Henrique", "Iara", "José", "Larissa", "Mateus", "Natália", "Otávio", "Paula", "Renan",
  "Sofia", "Tiago", "Valéria", "Arthur", "Beatriz", "Caio", "Débora", "Enzo", "Flávia", "Gustavo",
  "Helena", "Igor", "Júlia", "Kauã", "Lívia", "Marcelo", "Nathan", "Patrícia", "Rodrigo", "Sara",
]
const SOBRENOMES = [
  "Albuquerque", "Barros", "Cavalcante", "Duarte", "Esteves", "Farias", "Gusmão", "Holanda", "Inácio", "Jatobá",
  "Lins", "Macedo", "Nogueira", "Omena", "Peixoto", "Queiroz", "Rocha", "Sampaio", "Tenório", "Uchôa",
  "Vasconcelos", "Wanderley", "Xavier", "Zacarias", "Amorim", "Brandão", "Correia", "Dantas", "Ferraz", "Gouveia",
  "Leite", "Moura", "Neves", "Pacheco", "Ramalho", "Siqueira", "Teixeira", "Valença", "Araújo", "Bezerra",
]

export interface DemoCargo {
  slug: CargoSlug
  nome: string
  regras: RegrasClassificacao
  limites: { objetivaMax: number; discursivaMax: number }
}

export interface DemoEtapa {
  id: string
  cargos: CargoSlug[]
  tipo: TipoEtapa
  nome: string
  descricao: string
  ordem: number
  dataInicio: string | null
  dataFim: string | null
  dataResultadoPrevista: string | null
  status: StatusEtapa
  publicacaoId: string | null
}

export interface DemoPublicacao {
  id: string
  titulo: string
  numero: string
  data: string
  categoria: CategoriaPublicacao
  etapaTipo: TipoEtapa | null
  cargos: CargoSlug[]
  descricao: string
  url: string
}

export interface DemoCandidato {
  id: string
  cargo: CargoSlug
  inscricao: string
  nome: string
  modalidades: Modalidade[]
}

export interface DemoImportacao {
  id: string
  publicacaoId: string
  cargo: CargoSlug
  etapaTipo: TipoEtapa
  tipoResultado: TipoResultado
  publicadaEm: string
  registros: RegistroBruto[]
}

export interface DemoDataset {
  ambiente: "demonstracao"
  aviso: string
  concurso: { slug: string; nome: string; orgao: string; banca: string }
  cargos: DemoCargo[]
  etapas: DemoEtapa[]
  publicacoes: DemoPublicacao[]
  candidatos: DemoCandidato[]
  importacoes: DemoImportacao[]
  /** Inscrições de teste documentadas no README. */
  inscricoesTeste: { cargo: CargoSlug; inscricao: string; perfil: string }[]
}

const DEMO_URL = "https://example.org/demonstracao" // domínio reservado: nunca aponta para documentos reais

function regrasDemo(cargo: CargoSlug): RegrasClassificacao {
  // Quantidades FICTÍCIAS — o administrador configura as reais a partir do edital.
  const base = cargo === "agente" ? { ampla: 180, negros: 60, pcd: 12 } : { ampla: 90, negros: 30, pcd: 6 }
  return {
    pesos: { objetiva: 1, discursiva: 1 },
    criteriosDesempate: ["maior_discursiva", "maior_objetiva", "maior_idade"],
    vagas: base,
    cadastroReserva: { ampla: base.ampla, negros: base.negros, pcd: base.pcd },
    reverterVagasNaoPreenchidas: true,
  }
}

function gaussian(rand: () => number) {
  const u = Math.max(rand(), 1e-9)
  const v = rand()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
/** Arredonda para múltiplos de 0,25 — em centésimos. */
const q25 = (cents: number) => Math.round(cents / 25) * 25

export function gerarDemo(seed = DEMO_SEED, porCargo = 1500): DemoDataset {
  const rand = mulberry32(seed)
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)]!

  const cargos: DemoCargo[] = (["agente", "escrivao"] as const).map((slug) => ({
    slug,
    nome: slug === "agente" ? "Agente de Polícia" : "Escrivão de Polícia",
    regras: regrasDemo(slug),
    limites: { objetivaMax: 12000, discursivaMax: 3000 },
  }))

  const publicacoes: DemoPublicacao[] = []
  const pub = (p: Omit<DemoPublicacao, "url" | "numero"> & { numero?: string }) => {
    const full: DemoPublicacao = { numero: p.numero ?? `DEMO ${publicacoes.length + 1}/2026`, url: `${DEMO_URL}/${p.id}`, ...p }
    publicacoes.push(full)
    return full
  }
  const ambos: CargoSlug[] = ["agente", "escrivao"]
  pub({ id: "pub-edital", titulo: "Edital de abertura (fictício)", data: "2026-03-10", categoria: "edital", etapaTipo: null, cargos: ambos, descricao: "Documento fictício que simula a abertura do concurso." })
  pub({ id: "pub-retif-1", titulo: "Retificação do edital de abertura (fictícia)", data: "2026-04-02", categoria: "retificacao", etapaTipo: null, cargos: ambos, descricao: "Simula a retificação do cronograma." })
  const pObjProv = pub({ id: "pub-obj-prov", titulo: "Resultado provisório da prova objetiva (fictício)", data: "2026-06-20", categoria: "resultado_provisorio", etapaTipo: "objetiva", cargos: ambos, descricao: "Notas provisórias da prova objetiva." })
  const pObjDef = pub({ id: "pub-obj-def", titulo: "Resultado definitivo da prova objetiva (fictício)", data: "2026-07-10", categoria: "resultado_definitivo", etapaTipo: "objetiva", cargos: ambos, descricao: "Notas após análise de recursos." })
  const pDiscProv = pub({ id: "pub-disc-prov", titulo: "Resultado provisório da prova discursiva (fictício)", data: "2026-08-05", categoria: "resultado_provisorio", etapaTipo: "discursiva", cargos: ambos, descricao: "Notas provisórias da prova discursiva." })
  const pDiscDef = pub({ id: "pub-disc-def", titulo: "Resultado definitivo da prova discursiva e convocação para o TAF (fictício)", data: "2026-08-25", categoria: "resultado_definitivo", etapaTipo: "discursiva", cargos: ambos, descricao: "Notas definitivas após recursos, com reintegrações." })
  const pTafProv = pub({ id: "pub-taf-prov", titulo: "Resultado provisório do teste de aptidão física (fictício)", data: "2026-09-25", categoria: "resultado_provisorio", etapaTipo: "taf", cargos: ambos, descricao: "Aptos, inaptos e ausentes no TAF." })
  const pTafDef = pub({ id: "pub-taf-def", titulo: "Resultado definitivo do teste de aptidão física (fictício)", data: "2026-10-15", categoria: "resultado_definitivo", etapaTipo: "taf", cargos: ambos, descricao: "Resultado após recursos do TAF, com reintegrações." })
  const pDig = pub({ id: "pub-dig-prov", titulo: "Resultado provisório da prova prática de digitação — Escrivão (fictício)", data: "2026-10-30", categoria: "resultado_provisorio", etapaTipo: "digitacao", cargos: ["escrivao"], descricao: "Resultado provisório da digitação." })
  pub({ id: "pub-conv-med", titulo: "Convocação para os exames médicos (fictícia)", data: "2026-11-10", categoria: "convocacao", etapaTipo: "medico", cargos: ambos, descricao: "Convocação, locais e horários dos exames médicos." })
  pub({ id: "pub-comunicado-1", titulo: "Comunicado sobre o envio de exames (fictício)", data: "2026-11-24", categoria: "comunicado", etapaTipo: "medico", cargos: ambos, descricao: "Orientações gerais aos convocados." })

  const etapas: DemoEtapa[] = []
  const etapa = (e: Omit<DemoEtapa, "id" | "ordem" | "descricao"> & { descricao?: string }) =>
    etapas.push({ id: `etapa-${e.tipo}`, ordem: etapas.length + 1, descricao: e.descricao ?? "", ...e })
  etapa({ tipo: "objetiva", nome: "Prova objetiva", cargos: ambos, dataInicio: "2026-05-24", dataFim: "2026-05-24", dataResultadoPrevista: "2026-07-10", status: "concluida", publicacaoId: pObjDef.id, descricao: "Prova de conhecimentos gerais e específicos." })
  etapa({ tipo: "discursiva", nome: "Prova discursiva", cargos: ambos, dataInicio: "2026-05-24", dataFim: "2026-05-24", dataResultadoPrevista: "2026-08-25", status: "concluida", publicacaoId: pDiscDef.id, descricao: "Redação corrigida para os classificados na objetiva." })
  etapa({ tipo: "taf", nome: "Teste de aptidão física", cargos: ambos, dataInicio: "2026-09-12", dataFim: "2026-09-14", dataResultadoPrevista: "2026-10-15", status: "concluida", publicacaoId: pTafDef.id, descricao: "Avaliação física eliminatória." })
  etapa({ tipo: "digitacao", nome: "Prova prática de digitação", cargos: ["escrivao"], dataInicio: "2026-10-20", dataFim: "2026-10-20", dataResultadoPrevista: "2026-11-18", status: "em_andamento", publicacaoId: pDig.id, descricao: "Etapa exclusiva do cargo de Escrivão." })
  etapa({ tipo: "medico", nome: "Exames médicos", cargos: ambos, dataInicio: "2026-12-14", dataFim: "2026-12-18", dataResultadoPrevista: null, status: "aguardando", publicacaoId: "pub-conv-med", descricao: "Entrega e avaliação de exames médicos. Resultados individuais não são exibidos." })
  etapa({ tipo: "psicologico", nome: "Avaliação psicológica", cargos: ambos, dataInicio: null, dataFim: null, dataResultadoPrevista: null, status: "aguardando", publicacaoId: null, descricao: "Resultados individuais não são exibidos." })
  etapa({ tipo: "investigacao_social", nome: "Investigação social", cargos: ambos, dataInicio: null, dataFim: null, dataResultadoPrevista: null, status: "aguardando", publicacaoId: null, descricao: "Etapa de caráter sigiloso." })
  etapa({ tipo: "curso_formacao", nome: "Curso de formação policial", cargos: ambos, dataInicio: null, dataFim: null, dataResultadoPrevista: null, status: "aguardando", publicacaoId: null })
  etapa({ tipo: "resultado_final", nome: "Resultado final", cargos: ambos, dataInicio: null, dataFim: null, dataResultadoPrevista: null, status: "aguardando", publicacaoId: null })
  etapa({ tipo: "homologacao", nome: "Homologação", cargos: ambos, dataInicio: null, dataFim: null, dataResultadoPrevista: null, status: "aguardando", publicacaoId: null })
  etapa({ tipo: "nomeacao", nome: "Nomeações", cargos: ambos, dataInicio: null, dataFim: null, dataResultadoPrevista: null, status: "aguardando", publicacaoId: null })

  const candidatos: DemoCandidato[] = []
  const importacoes: DemoImportacao[] = []
  const inscricoesTeste: DemoDataset["inscricoesTeste"] = []
  const usados = new Set<string>()

  for (const cargo of cargos) {
    const prefixo = cargo.slug === "agente" ? "10" : "20"
    type Interno = DemoCandidato & { obj: number; disc: number; sit: Situacao }
    const lista: Interno[] = []
    for (let i = 0; i < porCargo; i++) {
      let nome = ""
      do {
        nome = `${pick(NOMES)} ${pick(SOBRENOMES)} ${pick(SOBRENOMES)}`
      } while (usados.has(nome))
      usados.add(nome)
      const r = rand()
      const modalidades: Modalidade[] = r < 0.05 ? ["ampla", "pcd"] : r < 0.25 ? ["ampla", "negros"] : ["ampla"]
      const habilidade = gaussian(rand)
      const obj = q25(clamp(Math.round((72 + habilidade * 11 + gaussian(rand) * 3) * 100), 3000, 11800))
      const disc = (clamp(Math.round((19 + habilidade * 3.2 + gaussian(rand) * 2.4) * 100), 500, 3000))
      // Inscrições sequenciais com saltos, embaralhadas em relação à nota.
      const inscricao = `${prefixo}${String(100000 + i * 7 + Math.floor(rand() * 7)).padStart(6, "0")}`
      lista.push({ id: `cand-${cargo.slug}-${String(i + 1).padStart(4, "0")}`, cargo: cargo.slug, inscricao, nome, modalidades, obj, disc, sit: "ativo" })
    }
    candidatos.push(...lista.map(({ obj: _o, disc: _d, sit: _s, ...c }) => c))

    const reg = (c: Interno, extra: Partial<RegistroBruto> = {}): RegistroBruto => ({
      inscricao: c.inscricao,
      nome: c.nome,
      modalidades: c.modalidades.join(";"),
      ...extra,
    })
    const imp = (p: DemoPublicacao, etapaTipo: TipoEtapa, tipoResultado: TipoResultado, registros: RegistroBruto[]) =>
      importacoes.push({ id: `imp-${p.id}-${cargo.slug}`, publicacaoId: p.id, cargo: cargo.slug, etapaTipo, tipoResultado, publicadaEm: `${p.data}T18:00:00Z`, registros })

    // 1. Objetiva provisória — todos os monitorados.
    imp(pObjProv, "objetiva", "provisorio", lista.map((c) => reg(c, { notaObjetiva: formatScore(c.obj), situacao: "ativo" })))

    // 2. Objetiva definitiva — recursos alteram ~6% das notas (anulações/correções fictícias).
    for (const c of lista) if (rand() < 0.06) c.obj = q25(clamp(c.obj + (rand() < 0.75 ? 100 : -100) * (1 + Math.floor(rand() * 2)), 3000, 11800))
    imp(pObjDef, "objetiva", "definitivo", lista.map((c) => reg(c, { notaObjetiva: formatScore(c.obj) })))

    // 3. Discursiva provisória — nota mínima fictícia 10,00: abaixo disso, eliminado.
    const discProv = new Map<string, number>()
    for (const c of lista) {
      const d = rand() < 0.07 ? Math.round(rand() * 950) : c.disc
      discProv.set(c.id, d)
    }
    imp(pDiscProv, "discursiva", "provisorio", lista.map((c) => {
      const d = discProv.get(c.id)!
      if (d < 1000) c.sit = "eliminado"
      return reg(c, { notaDiscursiva: formatScore(d), situacao: d < 1000 ? "eliminado" : "ativo" })
    }))

    // 4. Discursiva definitiva — parte dos eliminados é reintegrada após recurso.
    imp(pDiscDef, "discursiva", "definitivo", lista.map((c) => {
      let d = discProv.get(c.id)!
      if (c.sit === "eliminado" && rand() < 0.3) {
        d = 1000 + Math.round(rand() * 900)
        c.sit = "reintegrado"
      } else if (c.sit !== "eliminado" && rand() < 0.04) {
        d = clamp(d + 100 + Math.round(rand() * 150), 0, 3000)
      }
      c.disc = d
      return reg(c, { notaDiscursiva: formatScore(d), situacao: c.sit === "eliminado" ? "eliminado" : "ativo" })
    }))

    // 5. TAF provisório — apenas candidatos convocados (concorrendo). Alguns não aparecem na lista.
    const convocados = lista.filter((c) => c.sit !== "eliminado")
    const tafProv: RegistroBruto[] = []
    for (const c of convocados) {
      const r = rand()
      if (r < 0.006) continue // não localizado na publicação: NÃO é eliminado automaticamente
      let s: Situacao = "ativo"
      if (r < 0.09) s = "eliminado"
      else if (r < 0.115) s = "ausente"
      else if (r < 0.125) s = "desistente"
      if (s !== "ativo") c.sit = s
      tafProv.push(reg(c, { situacao: s }))
    }
    imp(pTafProv, "taf", "provisorio", tafProv)

    // 6. TAF definitivo — reintegrações após recurso.
    const tafDef: RegistroBruto[] = []
    for (const c of convocados) {
      let s: Situacao = c.sit === "reintegrado" ? "ativo" : c.sit
      if (c.sit === "eliminado" && rand() < 0.2) {
        c.sit = "reintegrado"
        s = "ativo"
      }
      tafDef.push(reg(c, { situacao: s }))
    }
    imp(pTafDef, "taf", "definitivo", tafDef)

    // 7. Digitação provisória (somente Escrivão).
    if (cargo.slug === "escrivao") {
      const dig: RegistroBruto[] = []
      for (const c of lista) {
        if (c.sit !== "ativo" && c.sit !== "reintegrado") continue
        const elim = rand() < 0.04
        if (elim) c.sit = "eliminado"
        dig.push(reg(c, { situacao: elim ? "eliminado" : "ativo" }))
      }
      imp(pDig, "digitacao", "provisorio", dig)
    }

    // Inscrições de teste com perfis variados.
    const ativos = lista.filter((c) => c.sit === "ativo").sort((a, b) => b.obj + b.disc - (a.obj + a.disc))
    const escolher = (perfil: string, c: Interno | undefined) => c && inscricoesTeste.push({ cargo: cargo.slug, inscricao: c.inscricao, perfil })
    escolher("Bem classificado (zona de vagas imediatas)", ativos[Math.floor(ativos.length * 0.05)])
    escolher("Próximo do limite do cadastro de reserva", ativos[Math.floor(ativos.length * 0.42)])
    escolher("Classificação intermediária", ativos[Math.floor(ativos.length * 0.7)])
    escolher("Reintegrado após recurso", lista.find((c) => c.sit === "reintegrado"))
    escolher("Eliminado confirmado", lista.find((c) => c.sit === "eliminado"))
  }

  return {
    ambiente: "demonstracao",
    aviso: "DADOS INTEIRAMENTE FICTÍCIOS — ambiente de demonstração. Não representam resultados oficiais.",
    concurso: {
      slug: "pcal-2026-demo",
      nome: "PCAL 2026 — Demonstração",
      orgao: "Órgão fictício (demonstração)",
      banca: "Banca fictícia (demonstração)",
    },
    cargos,
    etapas,
    publicacoes,
    candidatos,
    importacoes,
    inscricoesTeste,
  }
}
