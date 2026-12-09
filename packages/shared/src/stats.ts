/** Estatísticas descritivas sobre notas em centésimos (inteiros). */

export interface ResumoNotas {
  n: number
  maior: number | null
  menor: number | null
  media: number | null // centésimos (arredondado)
  mediana: number | null
  desvioPadrao: number | null
  percentis: Record<"p10" | "p25" | "p50" | "p75" | "p90", number | null>
}

/** Percentil por interpolação linear (método "R-7"). Entrada já ordenada crescente. */
export function percentil(ordenado: number[], p: number): number | null {
  if (ordenado.length === 0) return null
  if (ordenado.length === 1) return ordenado[0]!
  const h = (ordenado.length - 1) * (p / 100)
  const lo = Math.floor(h)
  const hi = Math.ceil(h)
  const a = ordenado[lo]!
  const b = ordenado[hi]!
  return Math.round(a + (b - a) * (h - lo))
}

export function resumir(notas: number[]): ResumoNotas {
  const v = [...notas].sort((a, b) => a - b)
  const n = v.length
  if (n === 0) {
    return {
      n,
      maior: null,
      menor: null,
      media: null,
      mediana: null,
      desvioPadrao: null,
      percentis: { p10: null, p25: null, p50: null, p75: null, p90: null },
    }
  }
  const soma = v.reduce((s, x) => s + x, 0)
  const media = soma / n
  const variancia = v.reduce((s, x) => s + (x - media) ** 2, 0) / n
  return {
    n,
    maior: v[n - 1]!,
    menor: v[0]!,
    media: Math.round(media),
    mediana: percentil(v, 50),
    desvioPadrao: Math.round(Math.sqrt(variancia)),
    percentis: {
      p10: percentil(v, 10),
      p25: percentil(v, 25),
      p50: percentil(v, 50),
      p75: percentil(v, 75),
      p90: percentil(v, 90),
    },
  }
}

export interface FaixaHistograma {
  inicio: number // centésimos, inclusivo
  fim: number // centésimos, exclusivo (o último é inclusivo)
  quantidade: number
}

/** Histograma com faixas de largura fixa (em centésimos). */
export function histograma(notas: number[], largura: number): FaixaHistograma[] {
  if (notas.length === 0 || largura <= 0) return []
  const min = Math.min(...notas)
  const max = Math.max(...notas)
  const inicio = Math.floor(min / largura) * largura
  const faixas: FaixaHistograma[] = []
  for (let x = inicio; x <= max; x += largura) faixas.push({ inicio: x, fim: x + largura, quantidade: 0 })
  for (const nota of notas) {
    const i = Math.min(faixas.length - 1, Math.floor((nota - inicio) / largura))
    faixas[i]!.quantidade++
  }
  return faixas
}

/** Percentual com denominador explícito — evita percentuais sem contexto. */
export interface Percentual {
  numerador: number
  denominador: number
  valor: number | null // 0–100
}
export function pct(numerador: number, denominador: number): Percentual {
  return { numerador, denominador, valor: denominador > 0 ? (numerador / denominador) * 100 : null }
}
