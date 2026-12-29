/**
 * slots.ts — Agenda do cliente final.
 *
 * Os horários exibidos são exatamente os que a profissional escolheu (padrão da semana ou ajuste da data).
 * Nada é escondido: cada dia tem status explícito (aberto, fechado, folga, lotado, encerrado) e cada
 * horário aparece como livre, ocupado ou indisponível.
 *
 * Limite diário: ao atingir `maxBookings` atendimentos no dia, a data inteira fica "Lotado".
 * MVP: assume que cliente e profissional estão no mesmo fuso (America/Sao_Paulo).
 */
import type { BlockedDate, BusyInterval, DayAvailability, DayOverride, DaySchedule, SlotView, TimeSlot } from '@/types'
import { resolveDayRule } from './availability'

function atTime(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(day)
  d.setHours(h ?? 0, m ?? 0, 0, 0)
  return d
}

const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) => aStart < bEnd && bStart < aEnd

/** Chave local YYYY-MM-DD (não usa toISOString, que converteria para UTC e mudaria o dia). */
export function toDateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export interface ScheduleParams {
  day: Date
  durationMin: number
  availability: DayAvailability[]
  dayOverrides: DayOverride[]
  blockedDates: BlockedDate[]
  busy: BusyInterval[]
  leadTimeMin: number
  now?: Date
}

export function computeDaySchedule(params: ScheduleParams): DaySchedule {
  const { day, durationMin, availability, dayOverrides, blockedDates, busy, leadTimeMin, now = new Date() } = params
  const key = toDateKey(day)
  const rule = resolveDayRule(key, day.getDay(), availability, dayOverrides, blockedDates)

  const bookedToday = busy.filter((b) => b.source === 'booking' && toDateKey(new Date(b.start)) === key)
  const base = {
    date: day,
    freeCount: 0,
    bookedCount: bookedToday.length,
    maxBookings: rule.maxBookings,
    isOverride: rule.isOverride,
    slots: [] as SlotView[],
  }

  if (rule.blockedReason) return { ...base, status: 'blocked', reason: rule.blockedReason }
  if (!rule.enabled || !rule.times.length || durationMin <= 0) return { ...base, status: 'closed', reason: 'Fechado' }

  const earliest = now.getTime() + leadTimeMin * 60_000
  const intervals: Array<[number, number]> = busy.map((b) => [Date.parse(b.start), Date.parse(b.end)])
  const limitReached = rule.maxBookings !== null && bookedToday.length >= rule.maxBookings

  const slots: SlotView[] = rule.times.map((hhmm) => {
    const start = atTime(day, hhmm)
    const end = new Date(start.getTime() + durationMin * 60_000)
    let state: SlotView['state'] = 'free'
    if (intervals.some(([bs, be]) => overlaps(start.getTime(), end.getTime(), bs, be))) state = 'booked'
    else if (start.getTime() < earliest || limitReached) state = 'past'
    return { start, end, label: hhmm, state }
  })

  // Limite diário atingido → data travada, mesmo que ainda existam horários vagos
  if (limitReached) {
    return { ...base, slots, status: 'full', reason: `Lotado ${bookedToday.length}/${rule.maxBookings}` }
  }

  const freeCount = slots.filter((s) => s.state === 'free').length
  if (freeCount > 0) {
    // Com limite, a vaga real é o menor entre horários livres e atendimentos restantes
    const remaining = rule.maxBookings !== null ? Math.min(freeCount, rule.maxBookings - bookedToday.length) : freeCount
    return { ...base, slots, freeCount: remaining, status: 'available', reason: `${remaining} vaga${remaining > 1 ? 's' : ''}` }
  }
  const hasBooked = slots.some((s) => s.state === 'booked')
  return { ...base, slots, status: hasBooked ? 'full' : 'ended', reason: hasBooked ? 'Lotado' : 'Encerrado' }
}

/** Somente os horários livres — usado para revalidar o pedido no momento do envio. */
export function computeAvailableSlots(params: ScheduleParams): TimeSlot[] {
  const sch = computeDaySchedule(params)
  if (sch.status !== 'available') return []
  return sch.slots.filter((s) => s.state === 'free').map(({ start, end, label }) => ({ start, end, label }))
}

export function nextDays(count: number, from = new Date()): Date[] {
  const base = new Date(from)
  base.setHours(0, 0, 0, 0)
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(base)
    d.setDate(base.getDate() + i)
    return d
  })
}

export function toLocalInputValue(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
