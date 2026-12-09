export { formatScore, formatInt, formatPct, mascararInscricao } from "@radar/shared"

const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" })
const dateLongFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" })
const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Maceio" })

/** Datas sem hora (AAAA-MM-DD) são tratadas como datas civis, sem fuso. */
export function formatDate(iso: string | null | undefined, long = false): string {
  if (!iso) return "A definir"
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso)
  if (Number.isNaN(d.getTime())) return "A definir"
  return (long ? dateLongFmt : dateFmt).format(d)
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "—" : dateTimeFmt.format(d)
}

export function formatSigned(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—"
  if (n === 0) return "0"
  return `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("pt-BR")}`
}
