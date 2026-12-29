/**
 * Roteamento por hash (#nome), sem dependências.
 *
 * Duas visões, que nunca se misturam:
 *  - CLIENTE      → #<endereço-da-profissional>  (ex.: #camila-rocha-nails)
 *                   Só a página pública e a agenda. Sem menu do app, sem login.
 *  - PROFISSIONAL → #entrar · #cadastro · #planos · #painel
 *                   Área com conta. #planos e #painel exigem sessão.
 *  - #inicio (ou vazio) → tela inicial com as duas entradas (no produto final: site de vendas).
 *
 * Em produção, troque por vue-router: `/:slug` (cliente) e `/painel/*` (profissional, com guard).
 */
import { onBeforeUnmount, readonly, ref } from 'vue'
import { SLUG_REGEX } from '@/utils/sanitizer'

export type ProRouteName = 'login' | 'signup' | 'plans' | 'dashboard'
export type Route =
  | { view: 'home' }
  | { view: 'pro'; name: ProRouteName }
  | { view: 'client'; slug: string }
  | { view: 'notFound' }

const PRO_ROUTES: Record<string, ProRouteName> = { entrar: 'login', cadastro: 'signup', planos: 'plans', painel: 'dashboard' }
const PRO_HASH: Record<ProRouteName, string> = { login: 'entrar', signup: 'cadastro', plans: 'planos', dashboard: 'painel' }

export function parseHash(hash: string): Route {
  // Só aceita #nome simples: letras minúsculas, dígitos e hífens (nada de #/path ou #a=b)
  const name = hash.replace(/^#/, '').trim().toLowerCase()
  if (!name || name === 'inicio') return { view: 'home' }
  const pro = PRO_ROUTES[name]
  if (pro) return { view: 'pro', name: pro }
  if (SLUG_REGEX.test(name) && !name.includes('--')) return { view: 'client', slug: name }
  return { view: 'notFound' }
}

function setHash(name: string) {
  if (location.hash === `#${name}`) window.dispatchEvent(new HashChangeEvent('hashchange'))
  else location.hash = name
  window.scrollTo({ top: 0 })
}

export const goHome = () => setHash('inicio')
export const goPro = (name: ProRouteName) => setHash(PRO_HASH[name])
export const goClient = (slug: string) => setHash(slug)

/** Rota atual, reativa. */
export function useRoute() {
  const route = ref<Route>(parseHash(location.hash))
  const onChange = () => (route.value = parseHash(location.hash))
  window.addEventListener('hashchange', onChange)
  onBeforeUnmount(() => window.removeEventListener('hashchange', onChange))
  return readonly(route)
}
