/**
 * Planos e limites (entitlements).
 *
 * ⚠️ Os limites abaixo servem para a UI (mostrar, bloquear botão, sugerir upgrade).
 * Quem garante de verdade é o servidor: RLS/triggers no Supabase leem o plano da tabela
 * `subscriptions` (escrita apenas pelo webhook do gateway). Mudar este arquivo no navegador
 * não libera nada em produção.
 *
 * Preços são SUGESTÃO para cobrir custos (Supabase, domínio, e-mail transacional, taxas do gateway).
 * Ajuste conforme sua planilha.
 */
import type { BillingCycle, PlanId } from '@/types'

export interface PlanLimits {
  maxServices: number
  maxPortfolio: number
  /** Promoções publicadas a cada 7 dias. */
  promosPerWeek: number
  /** Agendamentos recebidos por mês (calendário). */
  bookingsPerMonth: number
  calendarSync: boolean
  /** Marca "Feito com Beleza Pro" na arte do Status. */
  statusWatermark: boolean
  /** Limite de atendimentos por dia ("atendo no máximo 7 por dia"). */
  dailyLimit: boolean
  /** Horários/limite diferentes em uma data específica. ("Sem atendimento" é sempre grátis.) */
  dayOverrides: boolean
  /** Sincronização Google Agenda via OAuth (lê livre/ocupado e cria eventos). */
  googleOAuth: boolean
}

/**
 * O que é GRÁTIS em todos os planos (nunca bloquear — evita agendamento errado para a cliente final):
 *  - lista de horários da semana, modelo e "replicar nos dias";
 *  - marcar data como "Sem atendimento" (folga/feriado);
 *  - dias e horários ocupados/fechados aparecendo travados.
 *
 * Ao voltar para o Grátis, configurações pagas JÁ SALVAS continuam sendo respeitadas na agenda
 * (para não gerar agendamento acima do limite ou fora do horário combinado), mas não podem ser
 * criadas nem editadas — só desligadas/removidas.
 */

export interface Plan {
  id: PlanId
  name: string
  tagline: string
  priceCents: Record<BillingCycle, number>
  trialDays: number
  highlighted: boolean
  features: string[]
  limits: PlanLimits
}

export const PLANS: Record<PlanId, Plan> = {
  gratis: {
    id: 'gratis',
    name: 'Grátis',
    tagline: 'Para começar a divulgar',
    priceCents: { mensal: 0, anual: 0 },
    trialDays: 0,
    highlighted: false,
    features: [
      'Página pública com link próprio',
      'Seus horários da semana + replicar nos dias',
      'Folgas e feriados (sem atendimento)',
      'Até 5 serviços e 6 fotos',
      '2 promoções por semana',
      '30 agendamentos por mês',
    ],
    limits: {
      maxServices: 5, maxPortfolio: 6, promosPerWeek: 2, bookingsPerMonth: 30,
      calendarSync: false, statusWatermark: true, dailyLimit: false, dayOverrides: false, googleOAuth: false,
    },
  },
  essencial: {
    id: 'essencial',
    name: 'Essencial',
    tagline: 'Para quem atende todo dia',
    priceCents: { mensal: 2490, anual: 24900 },
    trialDays: 14,
    highlighted: true,
    features: [
      'Tudo do Grátis',
      'Limite de atendimentos por dia (trava a data ao lotar)',
      'Horários e limite diferentes em datas específicas',
      'Promoções e agendamentos ilimitados',
      'Status sem marca d\'água',
      'Bloqueio pela agenda pessoal (iCal)',
      'Até 20 serviços e 30 fotos',
    ],
    limits: {
      maxServices: 20, maxPortfolio: 30, promosPerWeek: Infinity, bookingsPerMonth: Infinity,
      calendarSync: true, statusWatermark: false, dailyLimit: true, dayOverrides: true, googleOAuth: false,
    },
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    tagline: 'Para salões e equipes pequenas',
    priceCents: { mensal: 4990, anual: 49900 },
    trialDays: 14,
    highlighted: false,
    features: ['Tudo do Essencial', 'Serviços ilimitados', 'Sincronização Google Agenda (OAuth)', 'Lembretes automáticos (em breve)', 'Suporte prioritário'],
    limits: {
      maxServices: 50, maxPortfolio: 30, promosPerWeek: Infinity, bookingsPerMonth: Infinity,
      calendarSync: true, statusWatermark: false, dailyLimit: true, dayOverrides: true, googleOAuth: true,
    },
  },
}

export const PLAN_ORDER: PlanId[] = ['gratis', 'essencial', 'pro']

/** Quanto o plano anual economiza em relação a 12 mensalidades. */
export function yearlySavingsPercent(plan: Plan): number {
  const full = plan.priceCents.mensal * 12
  return full > 0 ? Math.round((1 - plan.priceCents.anual / full) * 100) : 0
}
