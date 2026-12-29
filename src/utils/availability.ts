/**
 * availability.ts — Regras de horários: lista de horários preferidos, limite por dia,
 * ajustes por data específica e migração do modelo antigo (expediente contínuo).
 */
import type { BlockedDate, DayAvailability, DayOverride, LegacyDayAvailability } from '@/types'

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}
const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

/**
 * Gera horários de `from` até `to` a cada `stepMin`, pulando a pausa opcional.
 * `inclusive` (padrão): "de 09:00 até 18:00" inclui 18:00 como último horário.
 */
export function generateTimes(
  from: string,
  to: string,
  stepMin: number,
  pause?: { start: string; end: string } | null,
  inclusive = true,
): string[] {
  const out: string[] = []
  const step = Math.max(5, Math.min(240, Math.trunc(stepMin)))
  const end = toMin(to)
  for (let t = toMin(from); (inclusive ? t <= end : t < end) && out.length < 48; t += step) {
    if (pause && t >= toMin(pause.start) && t < toMin(pause.end)) continue
    out.push(toHHMM(t))
  }
  return out
}

export const sortTimes = (list: string[]) => [...new Set(list)].sort()

/** Converte o formato antigo (09:00–19:00, pausa 12–13) em lista de horários. */
export function migrateLegacyDay(d: LegacyDayAvailability, stepMin: number): DayAvailability {
  // O último início possível é 1 passo antes do fim do expediente
  const times = generateTimes(d.start, d.end, stepMin, d.breakStart && d.breakEnd ? { start: d.breakStart, end: d.breakEnd } : null, false)
  return { weekday: d.weekday, enabled: d.enabled && times.length > 0, times, maxBookings: null }
}

export interface ResolvedDayRule {
  enabled: boolean
  times: string[]
  maxBookings: number | null
  isOverride: boolean
  blockedReason: string | null
}

/** Prioridade: data bloqueada > ajuste da data > padrão do dia da semana. */
export function resolveDayRule(
  dateKey: string,
  weekday: number,
  availability: DayAvailability[],
  overrides: DayOverride[],
  blocked: BlockedDate[],
): ResolvedDayRule {
  const b = blocked.find((x) => x.date === dateKey)
  if (b) return { enabled: false, times: [], maxBookings: null, isOverride: false, blockedReason: b.reason || 'Sem atendimento' }
  const o = overrides.find((x) => x.date === dateKey)
  if (o) return { enabled: true, times: o.times, maxBookings: o.maxBookings, isOverride: true, blockedReason: null }
  const w = availability[weekday]
  return { enabled: Boolean(w?.enabled), times: w?.times ?? [], maxBookings: w?.maxBookings ?? null, isOverride: false, blockedReason: null }
}

/** Resumo curto de uma lista de horários: "09:00–17:00 · 7 horários". */
export function summarizeTimes(times: string[]): string {
  if (!times.length) return 'Sem horários'
  const first = times[0]!
  const last = times[times.length - 1]!
  return times.length === 1 ? first : `${first}–${last} · ${times.length} horários`
}
