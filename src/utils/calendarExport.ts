/**
 * calendarExport.ts — Geração segura de .ics (RFC 5545) e link "Adicionar ao Google Agenda".
 *
 * Riscos tratados:
 *  - ICS injection: um nome de cliente com "\r\nATTACH:http://..." criaria uma nova propriedade.
 *    → Todo TEXT é sanitizado e escapado (\\ ; , \n) e CR/LF crus nunca chegam à saída.
 *  - URL injection no Google Calendar: parâmetros via URLSearchParams (encode completo),
 *    host fixo, nada concatenado.
 *  - Linhas > 75 octetos: dobradas conforme a RFC, respeitando UTF-8 (não corta emoji ao meio).
 */
import type { CalendarEventInput } from '@/types'
import { safeFileName, sanitizeText } from '@/utils/sanitizer'

const PRODID = '-//BelezaPro//Agenda//PT-BR'
const UID_DOMAIN = import.meta.env.VITE_PUBLIC_APP_DOMAIN ?? 'belezapro.app'

/** Escapa um valor TEXT (RFC 5545 §3.3.11). */
export function escapeIcsText(value: string, maxLength = 500): string {
  return sanitizeText(value, { maxLength, multiline: true })
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n')
}

/** Data em UTC no formato básico: 20261214T143000Z */
export function toIcsUtc(date: Date): string {
  if (Number.isNaN(date.getTime())) throw new Error('Data inválida')
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/** Dobra linhas em 75 octetos (UTF-8), continuação com CRLF + espaço. */
export function foldIcsLine(line: string): string {
  const enc = new TextEncoder()
  const parts: string[] = []
  let current = ''
  let currentBytes = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    const limit = parts.length === 0 ? 75 : 74 // linhas de continuação têm 1 espaço
    if (currentBytes + b > limit) {
      parts.push(current)
      current = ''
      currentBytes = 0
    }
    current += ch
    currentBytes += b
  }
  parts.push(current)
  return parts.join('\r\n ')
}

function assertValidRange(start: Date, end: Date) {
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new Error('Data inválida')
  if (end <= start) throw new Error('Fim deve ser após o início')
  if (end.getTime() - start.getTime() > 24 * 60 * 60 * 1000) throw new Error('Evento longo demais')
}

/** Gera o conteúdo .ics de um único evento. */
export function buildIcs(event: CalendarEventInput): string {
  assertValidRange(event.start, event.end)
  const uidBase = (event.uid ?? crypto.randomUUID()).replace(/[^a-zA-Z0-9-]/g, '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uidBase}@${UID_DOMAIN}`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(event.start)}`,
    `DTEND:${toIcsUtc(event.end)}`,
    `SUMMARY:${escapeIcsText(event.title, 120)}`,
    event.description ? `DESCRIPTION:${escapeIcsText(event.description, 1000)}` : null,
    event.location ? `LOCATION:${escapeIcsText(event.location, 200)}` : null,
    'STATUS:TENTATIVE',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Lembrete',
    'TRIGGER:-PT2H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter((l): l is string => l !== null)

  return lines.map(foldIcsLine).join('\r\n') + '\r\n'
}

/** Dispara o download do .ics (Blob + object URL revogado logo em seguida). */
export function downloadIcs(event: CalendarEventInput, baseName = 'agendamento'): void {
  const blob = new Blob([buildIcs(event)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = safeFileName(baseName, 'ics')
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Link "Adicionar ao Google Agenda" — host fixo, parâmetros codificados. */
export function buildGoogleCalendarUrl(event: CalendarEventInput): string {
  assertValidRange(event.start, event.end)
  const url = new URL('https://calendar.google.com/calendar/render')
  url.searchParams.set('action', 'TEMPLATE')
  url.searchParams.set('text', sanitizeText(event.title, { maxLength: 120 }))
  url.searchParams.set('dates', `${toIcsUtc(event.start)}/${toIcsUtc(event.end)}`)
  if (event.description) url.searchParams.set('details', sanitizeText(event.description, { maxLength: 1000, multiline: true }))
  if (event.location) url.searchParams.set('location', sanitizeText(event.location, { maxLength: 200 }))
  // Garantia final contra qualquer manipulação de host
  if (url.origin !== 'https://calendar.google.com') throw new Error('Origem inesperada')
  return url.href
}
