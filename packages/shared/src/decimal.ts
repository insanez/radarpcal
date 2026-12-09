/**
 * Notas são armazenadas como inteiros em centésimos (ex.: 78,45 → 7845).
 * Isso garante representação decimal exata, sem erros de ponto flutuante,
 * tanto no banco (INTEGER no D1) quanto nos cálculos de classificação.
 */
export const SCORE_SCALE = 100

/** Converte "78,45", "78.45", "78" ou 78.45 em centésimos. Retorna null quando inválido. */
export function parseScore(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null
  let s = typeof input === "number" ? input.toString() : input.trim()
  if (s === "" || s === "-" || /^(n\/?a|—)$/i.test(s)) return null
  // Aceita vírgula decimal brasileira; remove separador de milhar quando os dois aparecem.
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "")
  s = s.replace(",", ".")
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s)
  if (!m) return null
  const [, sign, int, frac = ""] = m
  if (frac.length > 2 && /[1-9]/.test(frac.slice(2))) return null // mais casas que o suportado
  const cents = Number(int) * SCORE_SCALE + Number((frac + "00").slice(0, 2))
  if (!Number.isSafeInteger(cents)) return null
  return sign === "-" ? -cents : cents
}

/** Formata centésimos no padrão brasileiro: 7845 → "78,45". */
export function formatScore(cents: number | null | undefined, empty = "—"): string {
  if (cents === null || cents === undefined) return empty
  const neg = cents < 0
  const abs = Math.abs(cents)
  const int = Math.floor(abs / SCORE_SCALE)
  const frac = (abs % SCORE_SCALE).toString().padStart(2, "0")
  return `${neg ? "-" : ""}${int.toLocaleString("pt-BR")},${frac}`
}

/** Converte centésimos para número (apenas para gráficos — nunca para cálculos de classificação). */
export function scoreToNumber(cents: number): number {
  return cents / SCORE_SCALE
}
