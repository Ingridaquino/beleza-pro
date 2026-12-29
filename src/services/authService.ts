/**
 * authService.ts — Cadastro e login.
 *
 * MODO DEMO (sem backend): usuários ficam no navegador com senha derivada por
 * PBKDF2-SHA256 (600 mil iterações, salt aleatório de 16 bytes — recomendação OWASP 2023+).
 * Isso existe só para o MVP rodar offline. EM PRODUÇÃO use Supabase Auth
 * (`supabase.auth.signUp` / `signInWithPassword`): a senha nunca é guardada no cliente,
 * há confirmação de e-mail, proteção contra senhas vazadas e rate limit no servidor.
 *
 * Defesas implementadas mesmo no demo:
 *  - Mensagens genéricas (não revela se o e-mail existe → anti enumeração de contas).
 *  - Hash calculado mesmo quando o usuário não existe (tempo de resposta parecido).
 *  - Comparação em tempo constante.
 *  - Rate limit de tentativas de login por e-mail.
 *  - Sessão com expiração; dados validados por Zod ao ler.
 */
import { LoginSchema, SessionSchema, SignUpSchema, StoredUserSchema, fieldErrors } from '@/schemas'
import type { Result, SignUp, StoredUser } from '@/types'
import { checkRateLimit, recordHit, type RateLimitRule } from '@/utils/rateLimiter'

const USERS_KEY = 'belezapro:v1:users'
const SESSION_KEY = 'belezapro:v1:session'
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
const PBKDF2_ITERATIONS = 600_000
const LOGIN_RATE_LIMIT: RateLimitRule = { max: 5, windowMs: 15 * 60 * 1000, cooldownMs: 1000 }
const GENERIC_LOGIN_ERROR = 'E-mail ou senha incorretos.'

type FormResult<T> = Result<T, Record<string, string>>

/* ----------------------------- crypto ----------------------------- */

const toB64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}
const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256)
  return toB64(bits)
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/* ----------------------------- storage ---------------------------- */

function readUsers(): StoredUser[] {
  try {
    const raw = localStorage.getItem(USERS_KEY)
    if (!raw) return []
    const parsed = StoredUserSchema.array().max(50).safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

function writeUsers(users: StoredUser[]) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users))
}

/** Endereço público → id da conta (somente contas deste navegador no modo demo). */
export function findUserIdBySlug(slug: string): string | null {
  return readUsers().find((u) => u.slug === slug)?.id ?? null
}

export function isSlugTaken(slug: string, reserved: string[] = []): boolean {
  return reserved.includes(slug) || readUsers().some((u) => u.slug === slug)
}

/* ----------------------------- sessão ----------------------------- */

export function getSession(): { userId: string } | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const s = SessionSchema.safeParse(JSON.parse(raw))
    if (!s.success || s.data.expiresAt < Date.now()) {
      localStorage.removeItem(SESSION_KEY)
      return null
    }
    // A sessão só vale se o usuário ainda existir
    return readUsers().some((u) => u.id === s.data.userId) ? { userId: s.data.userId } : null
  } catch {
    return null
  }
}

function startSession(userId: string) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ userId, expiresAt: Date.now() + SESSION_TTL_MS }))
}

export function signOut() {
  localStorage.removeItem(SESSION_KEY)
}

/* ----------------------------- fluxos ----------------------------- */

export async function signUp(input: unknown, reservedSlugs: string[] = []): Promise<FormResult<{ user: StoredUser; data: SignUp }>> {
  const parsed = SignUpSchema.safeParse(input)
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error)
    if ('website' in errors) return { ok: false, error: { _form: 'Não foi possível criar a conta. Tente novamente.' } }
    return { ok: false, error: errors }
  }
  const data = parsed.data
  const users = readUsers()

  if (isSlugTaken(data.slug, reservedSlugs)) return { ok: false, error: { slug: 'Esse endereço já está em uso. Tente outro.' } }
  if (users.some((u) => u.email === data.email)) {
    // Genérico de propósito: não confirma que o e-mail tem conta
    return { ok: false, error: { _form: 'Não foi possível criar a conta com esses dados. Se você já tem conta, entre.' } }
  }

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const user = StoredUserSchema.parse({
    id: crypto.randomUUID(),
    email: data.email,
    passwordHash: await derive(data.password, salt, PBKDF2_ITERATIONS),
    salt: toB64(salt),
    iterations: PBKDF2_ITERATIONS,
    slug: data.slug,
    createdAt: new Date().toISOString(),
  })
  try {
    writeUsers([...users, user])
  } catch {
    return { ok: false, error: { _form: 'Sem espaço no navegador para criar a conta.' } }
  }
  startSession(user.id)
  return { ok: true, value: { user, data } }
}

export async function signIn(input: unknown): Promise<FormResult<StoredUser>> {
  const parsed = LoginSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: fieldErrors(parsed.error) }
  const { email, password } = parsed.data

  const rlKey = `login:${email}`
  const rl = checkRateLimit(rlKey, LOGIN_RATE_LIMIT)
  if (!rl.allowed) {
    return { ok: false, error: { _form: `Muitas tentativas. Tente de novo em ${Math.ceil(rl.retryInSec / 60)} min.` } }
  }
  recordHit(rlKey, LOGIN_RATE_LIMIT)

  const user = readUsers().find((u) => u.email === email)
  // Deriva mesmo sem usuário, para não vazar por tempo de resposta
  const salt = user ? fromB64(user.salt) : crypto.getRandomValues(new Uint8Array(16))
  const hash = await derive(password, salt, user?.iterations ?? PBKDF2_ITERATIONS)

  if (!user || !constantTimeEqual(hash, user.passwordHash)) return { ok: false, error: { _form: GENERIC_LOGIN_ERROR } }
  startSession(user.id)
  return { ok: true, value: user }
}
