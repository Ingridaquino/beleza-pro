/**
 * whatsapp.ts — Montagem segura de links wa.me.
 * - Telefone validado em E.164 (somente dígitos) → impossível injetar path/host.
 * - Mensagem sanitizada e codificada via URLSearchParams (encodeURIComponent).
 * - Origem conferida no final (defesa contra open redirect).
 */
import { E164_DIGITS_REGEX, normalizePhoneE164, sanitizeText } from '@/utils/sanitizer'

const WA_ORIGIN = 'https://wa.me'

export function buildWhatsAppUrl(phone: string, message?: string): string | null {
  const digits = normalizePhoneE164(phone)
  if (!digits || !E164_DIGITS_REGEX.test(digits)) return null

  const url = new URL(`${WA_ORIGIN}/${digits}`)
  if (message) {
    const text = sanitizeText(message, { maxLength: 1000, multiline: true })
    if (text) url.searchParams.set('text', text)
  }
  if (url.origin !== WA_ORIGIN || url.pathname !== `/${digits}`) return null
  return url.href
}

export function formatBRL(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}
