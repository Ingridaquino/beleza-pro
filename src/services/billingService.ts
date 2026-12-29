/**
 * billingService.ts — Assinatura dos planos.
 *
 * PRODUÇÃO (fluxo recomendado — o app NUNCA toca em dados de cartão):
 *  1. Front chama a Edge Function `create-checkout` com { plan, cycle } + JWT da usuária.
 *  2. A função cria a sessão no gateway (Stripe Checkout com cartão/Pix, ou Mercado Pago)
 *     usando o preço do SERVIDOR (o front não envia valor) e devolve a URL hospedada.
 *  3. Front redireciona — só para origens da allowlist abaixo (anti open redirect).
 *  4. O gateway chama o webhook `billing-webhook`, que confere a ASSINATURA do evento
 *     e atualiza a tabela `subscriptions`. Só então o plano muda.
 *
 * DEMO: sem backend, simulamos o período de teste grátis localmente.
 */
import { PLANS } from '@/config/plans'
import type { BillingCycle, PlanId, Subscription } from '@/types'

const CHECKOUT_ORIGINS = new Set(['https://checkout.stripe.com', 'https://www.mercadopago.com.br'])
const CHECKOUT_ENDPOINT = import.meta.env.VITE_CHECKOUT_ENDPOINT // ex.: https://<ref>.supabase.co/functions/v1/create-checkout

export const isBillingBackendConfigured = () => Boolean(CHECKOUT_ENDPOINT)

export function freeSubscription(): Subscription {
  return { plan: 'gratis', cycle: 'mensal', status: 'active', trialEndsAt: null, currentPeriodEnd: null, promoHistory: [] }
}

/** Plano que vale AGORA: assinatura vencida, cancelada ou em atraso cai para o Grátis. */
export function effectivePlan(sub: Subscription, now = Date.now()): PlanId {
  if (sub.plan === 'gratis') return 'gratis'
  if (sub.status === 'trialing') return sub.trialEndsAt && Date.parse(sub.trialEndsAt) > now ? sub.plan : 'gratis'
  if (sub.status === 'active') return !sub.currentPeriodEnd || Date.parse(sub.currentPeriodEnd) > now ? sub.plan : 'gratis'
  return 'gratis'
}

export type CheckoutResult =
  | { mode: 'redirect'; url: string }
  | { mode: 'demo'; subscription: Subscription }
  | { mode: 'error'; message: string }

export async function startCheckout(plan: PlanId, cycle: BillingCycle, current: Subscription, accessToken?: string): Promise<CheckoutResult> {
  if (plan === 'gratis') return { mode: 'demo', subscription: { ...freeSubscription(), promoHistory: current.promoHistory } }

  if (CHECKOUT_ENDPOINT) {
    try {
      const res = await fetch(CHECKOUT_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
        body: JSON.stringify({ plan, cycle }), // sem preço: o servidor decide
        credentials: 'omit',
      })
      if (!res.ok) return { mode: 'error', message: 'Não foi possível iniciar o pagamento.' }
      const body: unknown = await res.json()
      const url = typeof body === 'object' && body && 'url' in body ? String((body as { url: unknown }).url) : ''
      const origin = (() => {
        try {
          return new URL(url).origin
        } catch {
          return ''
        }
      })()
      if (!CHECKOUT_ORIGINS.has(origin)) return { mode: 'error', message: 'Resposta de pagamento inválida.' }
      return { mode: 'redirect', url }
    } catch {
      return { mode: 'error', message: 'Sem conexão com o pagamento.' }
    }
  }

  // Demo: teste grátis local (em produção isso vem do webhook)
  const trialEnd = new Date(Date.now() + PLANS[plan].trialDays * 86_400_000)
  return {
    mode: 'demo',
    subscription: {
      plan,
      cycle,
      status: 'trialing',
      trialEndsAt: trialEnd.toISOString(),
      currentPeriodEnd: trialEnd.toISOString(),
      promoHistory: current.promoHistory,
    },
  }
}
