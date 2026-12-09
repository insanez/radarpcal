import type { RegistroBruto } from "@radar/shared"

export interface ArquivoLido {
  formato: "json" | "csv"
  nome: string
  registros: RegistroBruto[]
  /** Metadados do JSON gerado pela ferramenta Python (radar-importacao-v1). */
  meta: { cargo?: string; etapa?: string | null; tipoResultado?: string | null; edital?: string | number | null; avisos?: string[] } | null
}

const COLUNAS: Record<string, keyof RegistroBruto> = {
  inscricao: "inscricao",
  numero_inscricao: "inscricao",
  nome: "nome",
  nome_candidato: "nome",
  modalidades: "modalidades",
  modalidade: "modalidades",
  nota_objetiva: "notaObjetiva",
  notaobjetiva: "notaObjetiva",
  objetiva: "notaObjetiva",
  nota_discursiva: "notaDiscursiva",
  notadiscursiva: "notaDiscursiva",
  discursiva: "notaDiscursiva",
  situacao: "situacao",
  classificacao_oficial: "classificacaoOficial",
  classificacaooficial: "classificacaoOficial",
  classificacao: "classificacaoOficial",
  classificacao_oficial_pcd: "classificacaoOficialPcd",
  sub_judice: "subJudice",
  subjudice: "subJudice",
}

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")

/** CSV simples com suporte a aspas; detecta ";" ou "," como separador. */
export function lerCsv(texto: string): string[][] {
  const primeira = texto.split(/\r?\n/, 1)[0] ?? ""
  const sep = (primeira.match(/;/g)?.length ?? 0) > (primeira.match(/,/g)?.length ?? 0) ? ";" : ","
  const linhas: string[][] = []
  let campo = ""
  let linha: string[] = []
  let aspas = false
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]!
    if (aspas) {
      if (ch === '"' && texto[i + 1] === '"') {
        campo += '"'
        i++
      } else if (ch === '"') aspas = false
      else campo += ch
    } else if (ch === '"') aspas = true
    else if (ch === sep) {
      linha.push(campo)
      campo = ""
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && texto[i + 1] === "\n") i++
      linha.push(campo)
      if (linha.some((c) => c.trim() !== "")) linhas.push(linha)
      linha = []
      campo = ""
    } else campo += ch
  }
  linha.push(campo)
  if (linha.some((c) => c.trim() !== "")) linhas.push(linha)
  return linhas
}

export async function lerArquivo(file: File): Promise<ArquivoLido> {
  if (file.size > 10 * 1024 * 1024) throw new Error("Arquivo maior que 10 MB.")
  const texto = (await file.text()).replace(/^﻿/, "")
  const nome = file.name
  if (/\.json$/i.test(nome) || texto.trimStart().startsWith("{") || texto.trimStart().startsWith("[")) {
    let dados: unknown
    try {
      dados = JSON.parse(texto)
    } catch {
      throw new Error("JSON inválido.")
    }
    if (Array.isArray(dados)) return { formato: "json", nome, registros: dados as RegistroBruto[], meta: null }
    const o = dados as { formato?: string; registros?: RegistroBruto[]; cargo?: string; etapa?: string; tipoResultado?: string; avisos?: string[]; origem?: { edital?: string | number } }
    if (!Array.isArray(o.registros)) throw new Error('O JSON deve ter a lista "registros" (formato radar-importacao-v1).')
    return {
      formato: "json",
      nome,
      registros: o.registros,
      meta: { cargo: o.cargo, etapa: o.etapa, tipoResultado: o.tipoResultado, edital: o.origem?.edital ?? null, avisos: o.avisos ?? [] },
    }
  }
  if (/\.pdf$/i.test(nome)) throw new Error("PDF")
  const linhas = lerCsv(texto)
  if (linhas.length < 2) throw new Error("CSV sem registros.")
  const cab = linhas[0]!.map((h) => COLUNAS[normalizar(h)] ?? null)
  if (!cab.includes("inscricao")) throw new Error('O CSV precisa da coluna "inscricao".')
  const registros = linhas.slice(1).map((l, i) => {
    const r: Record<string, unknown> = { linha: i + 2 }
    cab.forEach((k, j) => {
      const v = (l[j] ?? "").trim()
      // Célula vazia = sem informação (não apaga dados existentes).
      if (k && v !== "") r[k] = v
    })
    return r as unknown as RegistroBruto
  })
  return { formato: "csv", nome, registros, meta: null }
}
