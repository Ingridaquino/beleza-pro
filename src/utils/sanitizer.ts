/**
 * sanitizer.ts — Normalização e validação defensiva de strings.
 *
 * Princípio: o Vue já escapa HTML em interpolações `{{ }}` (e `v-html` é proibido no projeto).
 * Aqui tratamos o que o escape de HTML NÃO cobre:
 *  - caracteres de controle e de formatação invisíveis (zero-width, BIDI override "Trojan Source"),
 *  - strings gigantes (DoS de render/storage),
 *  - URLs com esquemas perigosos ou hosts fora da allowlist (open redirect / SSRF),
 *  - telefones e slugs fora do formato esperado.
 */

// C0/C1 control chars, exceto \t \n (tratados à parte)
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g
// Zero-width, BIDI embeddings/overrides/isolates, BOM, soft hyphen
const INVISIBLE_FORMAT_CHARS = /[­​-‏‪-‮⁠-⁤⁦-⁩﻿]/g

export interface SanitizeTextOptions {
  maxLength?: number
  /** Permite quebras de linha (bio, observações). Default: false. */
  multiline?: boolean
}

/** Limpa texto livre digitado pela usuária ou cliente final. */
export function sanitizeText(input: unknown, opts: SanitizeTextOptions = {}): string {
  const { maxLength = 500, multiline = false } = opts
  if (typeof input !== 'string') return ''

  let s = input.normalize('NFC').replace(CONTROL_CHARS, '').replace(INVISIBLE_FORMAT_CHARS, '')

  if (multiline) {
    s = s
      .replace(/\r\n?/g, '\n')
      .replace(/\t/g, ' ')
      .replace(/[ ]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
  } else {
    s = s.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ')
  }

  s = s.trim()
  // Corta por code points (não quebra emojis/surrogates ao meio)
  const chars = Array.from(s)
  return chars.length > maxLength ? chars.slice(0, maxLength).join('').trim() : s
}

/* ------------------------------------------------------------------ */
/* Slugs                                                               */
/* ------------------------------------------------------------------ */

export const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/
/** Inclui as rotas do app (#entrar, #cadastro, #planos, #painel, #inicio) e nomes reservados pela hospedagem. */
const RESERVED_SLUGS = new Set([
  'admin', 'api', 'app', 'login', 'auth', 'painel', 'dashboard', 'static', 'assets', 'www',
  'entrar', 'cadastro', 'planos', 'inicio', 'settings', 'sidebar', 'customize', 'upgrade', 'downloads',
])

export function slugify(input: string): string {
  return sanitizeText(input, { maxLength: 80 })
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acentos
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
}

export function isValidSlug(slug: string): boolean {
  return SLUG_REGEX.test(slug) && !slug.includes('--') && !RESERVED_SLUGS.has(slug)
}

/* ------------------------------------------------------------------ */
/* Telefone (E.164)                                                    */
/* ------------------------------------------------------------------ */

/** E.164 sem o "+": 8 a 15 dígitos, primeiro dígito ≠ 0. */
export const E164_DIGITS_REGEX = /^[1-9]\d{7,14}$/

/**
 * Normaliza telefone para E.164 (apenas dígitos, sem "+").
 * Números BR com 10/11 dígitos (DDD + número) recebem o DDI 55.
 * Retorna `null` se não for possível chegar a um E.164 válido.
 */
export function normalizePhoneE164(input: unknown, defaultCountry = '55'): string | null {
  if (typeof input !== 'string') return null
  if (input.length > 32) return null
  let digits = input.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2) // prefixo internacional
  if (defaultCountry === '55' && (digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) {
    digits = `55${digits}`
  }
  return E164_DIGITS_REGEX.test(digits) ? digits : null
}

export function formatPhoneBR(e164: string): string {
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(e164)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : `+${e164}`
}

/* ------------------------------------------------------------------ */
/* URLs                                                                */
/* ------------------------------------------------------------------ */

const DANGEROUS_SCHEMES = new Set(['javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'about:', 'ftp:'])

/** Faz parse seguro de URL; `null` se inválida. */
export function safeParseUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string') return null
  const cleaned = raw.replace(CONTROL_CHARS, '').replace(INVISIBLE_FORMAT_CHARS, '').trim()
  if (!cleaned || cleaned.length > 2048) return null
  try {
    return new URL(cleaned)
  } catch {
    return null
  }
}

function isIpLiteral(hostname: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.startsWith('[') || hostname.includes(':')
}

/** Aceita somente https:// público, sem credenciais embutidas, sem IP literal, porta padrão. */
export function isSafeHttpsUrl(raw: unknown): raw is string {
  const url = safeParseUrl(raw)
  if (!url) return false
  if (DANGEROUS_SCHEMES.has(url.protocol)) return false
  if (url.protocol !== 'https:') return false
  if (url.username || url.password) return false
  if (url.port && url.port !== '443') return false
  if (isIpLiteral(url.hostname)) return false
  if (url.hostname === 'localhost' || url.hostname.endsWith('.local') || url.hostname.endsWith('.internal')) return false
  return true
}

/**
 * Allowlist de provedores de iCal. Match EXATO de host (ou sufixo explícito),
 * nunca `includes()` — senão `calendar.google.com.evil.io` passaria.
 */
const TRUSTED_ICAL_HOSTS_EXACT = new Set([
  'calendar.google.com',
  'outlook.live.com',
  'outlook.office365.com',
  'outlook.office.com',
])
const TRUSTED_ICAL_HOST_SUFFIXES = ['.icloud.com'] // ex.: p52-caldav.icloud.com

export function isTrustedIcalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, '')
  if (TRUSTED_ICAL_HOSTS_EXACT.has(h) || h === 'icloud.com') return true
  return TRUSTED_ICAL_HOST_SUFFIXES.some((suffix) => h.endsWith(suffix) && /^[a-z0-9-]+$/.test(h.slice(0, -suffix.length)))
}

export type IcalUrlResult = { ok: true; url: string; provider: 'google' | 'outlook' | 'icloud' } | { ok: false; reason: string }

/**
 * Valida e normaliza um link iCal secreto.
 * - `webcal://` é convertido para `https://` (é só um alias de protocolo).
 * - Bloqueia javascript:, data:, file:, http:, IPs, credenciais, portas e hosts fora da allowlist.
 * IMPORTANTE: revalide no servidor (Edge Function) antes de fazer o fetch — ver docs/HARDENING.md.
 */
export function validateIcalUrl(raw: unknown): IcalUrlResult {
  if (typeof raw !== 'string') return { ok: false, reason: 'Link inválido.' }
  const trimmed = raw.trim()
  const normalized = /^webcal:\/\//i.test(trimmed) ? trimmed.replace(/^webcal:\/\//i, 'https://') : trimmed

  const url = safeParseUrl(normalized)
  if (!url) return { ok: false, reason: 'Não parece um link válido.' }
  if (DANGEROUS_SCHEMES.has(url.protocol)) return { ok: false, reason: 'Esquema de link bloqueado por segurança.' }
  if (!isSafeHttpsUrl(url.href)) return { ok: false, reason: 'Use um link https:// público, sem usuário/senha ou porta.' }
  if (!isTrustedIcalHost(url.hostname)) {
    return { ok: false, reason: 'Só aceitamos links do Google Agenda, Outlook ou iCloud.' }
  }
  url.hash = ''
  const host = url.hostname.toLowerCase()
  const provider = host === 'calendar.google.com' ? 'google' : host.endsWith('icloud.com') ? 'icloud' : 'outlook'
  if (provider === 'google' && !/\/calendar\/ical\/.+\.ics$/.test(url.pathname)) {
    return { ok: false, reason: 'Use o "Endereço secreto no formato iCal" (termina em .ics).' }
  }
  return { ok: true, url: url.href, provider }
}

/** Mascara um link secreto para exibição (nunca mostre o token inteiro na tela). */
export function maskSecretUrl(href: string): string {
  const url = safeParseUrl(href)
  if (!url) return '••••'
  const path = url.pathname
  const tail = path.slice(-8)
  return `${url.hostname}/••••••••${tail}`
}

/** Handle do Instagram (sem @). */
export const INSTAGRAM_HANDLE_REGEX = /^(?!.*\.\.)(?!\.)[A-Za-z0-9._]{1,30}(?<!\.)$/

export function buildInstagramUrl(handle: string): string | null {
  const h = handle.replace(/^@/, '')
  return INSTAGRAM_HANDLE_REGEX.test(h) ? `https://www.instagram.com/${encodeURIComponent(h)}/` : null
}

/** Nome de arquivo seguro para downloads (.ics / .png). */
export function safeFileName(base: string, ext: string): string {
  const name = slugify(base) || 'arquivo'
  return `${name}.${ext.replace(/[^a-z0-9]/gi, '')}`
}
