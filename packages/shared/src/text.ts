/** Remove acentos, normaliza espaços e caixa — usado em buscas por nome e índices. */
export function normalizarNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
}

/** Inscrições são tratadas apenas como dígitos. */
export function normalizarInscricao(inscricao: string): string {
  return inscricao.replace(/\D/g, "")
}

/**
 * Mascara a inscrição para exibição/logs: mantém apenas os 3 últimos dígitos.
 * Nunca exibir números completos de inscrição de terceiros.
 */
export function mascararInscricao(inscricao: string): string {
  const d = normalizarInscricao(inscricao)
  if (d.length <= 3) return "•".repeat(d.length)
  return "•".repeat(Math.max(3, d.length - 3)) + d.slice(-3)
}

/** Formata inteiros no padrão brasileiro. */
export function formatInt(n: number | null | undefined, empty = "—"): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return empty
  return Math.round(n).toLocaleString("pt-BR")
}

export function formatPct(n: number | null | undefined, casas = 1, empty = "—"): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return empty
  return `${n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`
}
