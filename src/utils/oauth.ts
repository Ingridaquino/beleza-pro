/**
 * oauth.ts — Estrutura do OAuth 2.0 + PKCE para Google Calendar API.
 *
 * Fluxo recomendado (Authorization Code + PKCE, troca de código NO SERVIDOR):
 *  1. Front gera `state` + `code_verifier`, guarda em sessionStorage, redireciona ao Google.
 *  2. Google redireciona ao callback com `code` + `state`.
 *  3. Front confere `state` (anti-CSRF) e envia `code` + `code_verifier` à Edge Function.
 *  4. Edge Function troca por tokens usando o client_secret e guarda o REFRESH TOKEN
 *     criptografado (pgsodium/Vault). O navegador NUNCA recebe refresh token.
 *
 * Escopos mínimos (least privilege):
 *  - calendar.freebusy → ler apenas ocupado/livre, sem títulos de eventos pessoais
 *  - calendar.events.owned → criar eventos de agendamentos na agenda da profissional
 */

export const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.freebusy',
  'https://www.googleapis.com/auth/calendar.events.owned',
] as const

const SS_STATE = 'oauth:google:state'
const SS_VERIFIER = 'oauth:google:verifier'

function base64Url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function randomToken(bytes = 32): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)))
}

export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64Url(new Uint8Array(digest))
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID && import.meta.env.VITE_GOOGLE_REDIRECT_URI)
}

export async function buildGoogleAuthUrl(): Promise<string> {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  const redirectUri = import.meta.env.VITE_GOOGLE_REDIRECT_URI
  if (!clientId || !redirectUri) throw new Error('OAuth Google não configurado')

  const state = randomToken()
  const verifier = randomToken(48)
  sessionStorage.setItem(SS_STATE, state)
  sessionStorage.setItem(SS_VERIFIER, verifier)

  const url = new URL(GOOGLE_AUTH_ENDPOINT)
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', GOOGLE_CALENDAR_SCOPES.join(' '))
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', await pkceChallenge(verifier))
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent')
  url.searchParams.set('include_granted_scopes', 'true')
  return url.href
}

/** Chamado na rota de callback. Retorna o que deve ser enviado à Edge Function. */
export function consumeOAuthCallback(search: string): { code: string; verifier: string } | null {
  const params = new URLSearchParams(search)
  const code = params.get('code')
  const state = params.get('state')
  const expected = sessionStorage.getItem(SS_STATE)
  const verifier = sessionStorage.getItem(SS_VERIFIER)
  sessionStorage.removeItem(SS_STATE)
  sessionStorage.removeItem(SS_VERIFIER)
  if (!code || !state || !expected || !verifier || state !== expected) return null
  return { code, verifier }
}
