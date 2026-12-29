<script setup lang="ts">
import { computed } from 'vue'
import { useProfileStore } from '@/stores/profileStore'
import { CheckCircleIcon, LockClosedIcon } from '@heroicons/vue/20/solid'

const store = useProfileStore()
const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long' })

const statusText = computed(() => {
  const s = store.subscription
  if (store.planId === 'gratis') return s.plan !== 'gratis' ? 'Seu teste ou assinatura terminou — você está no Grátis.' : 'Plano gratuito.'
  if (s.status === 'trialing' && s.trialEndsAt) return `Teste grátis até ${dateFmt.format(new Date(s.trialEndsAt))}.`
  if (s.currentPeriodEnd) return `Renova em ${dateFmt.format(new Date(s.currentPeriodEnd))} (${s.cycle}).`
  return 'Assinatura ativa.'
})

const features = computed(() => {
  const l = store.limits
  return [
    { label: 'Horários da semana e replicar nos dias', on: true },
    { label: 'Folgas e feriados (sem atendimento)', on: true },
    { label: 'Limite de atendimentos por dia', on: l.dailyLimit },
    { label: 'Horários diferentes em datas específicas', on: l.dayOverrides },
    { label: "Status sem marca d'água", on: !l.statusWatermark },
    { label: 'Bloqueio pela agenda pessoal (iCal)', on: l.calendarSync },
    { label: 'Google Agenda (OAuth)', on: l.googleOAuth },
  ]
})

const meters = computed(() => {
  const l = store.limits
  const u = store.usage
  return [
    { label: 'Serviços', used: u.services, max: l.maxServices },
    { label: 'Fotos no portfólio', used: u.portfolio, max: l.maxPortfolio },
    { label: 'Promoções nesta semana', used: u.promosThisWeek, max: l.promosPerWeek },
    { label: 'Agendamentos neste mês', used: u.bookingsThisMonth, max: l.bookingsPerMonth },
  ]
})
</script>

<template>
  <div class="rounded-xl bg-white p-4 shadow-xs ring-1 ring-gray-900/5 sm:p-6">
    <div class="flex items-center justify-between">
      <h2 class="text-base font-semibold text-gray-900">Plano {{ store.plan.name }}</h2>
      <span
        class="rounded-full px-2.5 py-1 text-xs font-semibold"
        :class="store.subscription.status === 'trialing' && store.planId !== 'gratis' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-700'"
      >
        {{ store.subscription.status === 'trialing' && store.planId !== 'gratis' ? 'Em teste' : 'Ativo' }}
      </span>
    </div>
    <p class="mt-1 text-sm text-gray-600">{{ statusText }}</p>

    <dl class="mt-4 space-y-3">
      <div v-for="m in meters" :key="m.label">
        <div class="flex justify-between text-sm">
          <dt class="text-gray-600">{{ m.label }}</dt>
          <dd class="font-medium text-gray-900 tabular-nums">{{ m.used }} / {{ Number.isFinite(m.max) ? m.max : '∞' }}</dd>
        </div>
        <div v-if="Number.isFinite(m.max)" class="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
          <div
            class="h-full rounded-full"
            :class="m.used >= m.max ? 'bg-red-500' : m.used / m.max > 0.7 ? 'bg-amber-500' : 'bg-rose-600'"
            :style="{ width: `${Math.min(100, (m.used / m.max) * 100)}%` }"
          />
        </div>
      </div>
    </dl>

    <ul class="mt-5 space-y-1.5 border-t border-gray-100 pt-4">
      <li v-for="f in features" :key="f.label" class="flex items-center gap-x-2 text-sm" :class="f.on ? 'text-gray-800' : 'text-gray-400'">
        <component :is="f.on ? CheckCircleIcon : LockClosedIcon" class="size-4 shrink-0" :class="f.on ? 'text-emerald-600' : 'text-gray-300'" aria-hidden="true" />
        {{ f.label }}
      </li>
    </ul>
  </div>
</template>
