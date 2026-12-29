/**
 * rateLimiter.ts — Cooldown client-side para formulários públicos.
 *
 * ⚠️ Client-side é UX + atrito para bots simples. Qualquer atacante pode limpar o storage.
 * O limite REAL precisa existir no servidor (Edge Function / RPC com contagem por IP + telefone).
 */

interface Bucket {
  hits: number[] // timestamps (ms)
}

const memory = new Map<string, Bucket>()

function read(key: string): Bucket {
  try {
    const raw = sessionStorage.getItem(`rl:${key}`)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Bucket).hits)) {
        const hits = (parsed as Bucket).hits.filter((n) => typeof n === 'number' && Number.isFinite(n)).slice(-50)
        return { hits }
      }
    }
  } catch {
    /* storage indisponível (modo privado) → usa memória */
  }
  return memory.get(key) ?? { hits: [] }
}

function write(key: string, bucket: Bucket) {
  memory.set(key, bucket)
  try {
    sessionStorage.setItem(`rl:${key}`, JSON.stringify(bucket))
  } catch {
    /* ignore */
  }
}

export interface RateLimitRule {
  /** Máximo de ações na janela. */
  max: number
  windowMs: number
  /** Intervalo mínimo entre duas ações. */
  cooldownMs: number
}

export const BOOKING_RATE_LIMIT: RateLimitRule = { max: 3, windowMs: 60 * 60 * 1000, cooldownMs: 60 * 1000 }

export type RateLimitCheck = { allowed: true } | { allowed: false; retryInSec: number }

export function checkRateLimit(key: string, rule: RateLimitRule, now = Date.now()): RateLimitCheck {
  const bucket = read(key)
  const recent = bucket.hits.filter((t) => now - t < rule.windowMs)
  const last = recent[recent.length - 1]
  if (last !== undefined && now - last < rule.cooldownMs) {
    return { allowed: false, retryInSec: Math.ceil((rule.cooldownMs - (now - last)) / 1000) }
  }
  if (recent.length >= rule.max) {
    const oldest = recent[0]!
    return { allowed: false, retryInSec: Math.ceil((rule.windowMs - (now - oldest)) / 1000) }
  }
  return { allowed: true }
}

export function recordHit(key: string, rule: RateLimitRule, now = Date.now()) {
  const bucket = read(key)
  bucket.hits = [...bucket.hits.filter((t) => now - t < rule.windowMs), now]
  write(key, bucket)
}

/** Formulário enviado rápido demais após abrir → provável bot. */
export const MIN_HUMAN_FILL_MS = 3000
