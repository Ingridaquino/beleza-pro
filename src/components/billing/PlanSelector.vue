<script setup lang="ts">
/**
 * PlanSelector — tabela de preços (padrão Tailwind UI · Marketing / Pricing "three tiers with toggle").
 * O botão nunca coleta cartão: chama o billingService, que redireciona ao checkout hospedado.
 */
import { computed, ref } from 'vue'
import { RadioGroup, RadioGroupOption, RadioGroupLabel } from '@headlessui/vue'
import { CheckIcon } from '@heroicons/vue/20/solid'
import { PLANS, PLAN_ORDER, yearlySavingsPercent } from '@/config/plans'
import { useProfileStore } from '@/stores/profileStore'
import { startCheckout } from '@/services/billingService'
import type { BillingCycle, PlanId } from '@/types'
import { formatBRL } from '@/utils/whatsapp'

const props = withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
const emit = defineEmits<{ chosen: [plan: PlanId] }>()

const store = useProfileStore()
const cycle = ref<BillingCycle>(store.subscription.cycle)
const loading = ref<PlanId | null>(null)
const error = ref<string | null>(null)

const plans = computed(() => PLAN_ORDER.map((id) => PLANS[id]))
const maxSavings = computed(() => Math.max(...plans.value.map(yearlySavingsPercent)))

function priceLabel(id: PlanId) {
  const cents = PLANS[id].priceCents[cycle.value]
  if (cents === 0) return { main: 'R$ 0', sub: 'para sempre' }
  return cycle.value === 'mensal'
    ? { main: formatBRL(cents), sub: '/mês' }
    : { main: formatBRL(Math.round(cents / 12)), sub: `/mês · ${formatBRL(cents)} por ano` }
}

function isCurrent(id: PlanId) {
  return store.planId === id && (id === 'gratis' || store.subscription.cycle === cycle.value)
}

async function choose(id: PlanId) {
  error.value = null
  loading.value = id
  const r = await startCheckout(id, cycle.value, store.subscription)
  loading.value = null
  if (r.mode === 'error') {
    error.value = r.message
    return
  }
  if (r.mode === 'redirect') {
    window.location.assign(r.url) // origem já validada na allowlist do billingService
    return
  }
  await store.applySubscription(r.subscription)
  emit('chosen', id)
}
</script>

<template>
  <div>
    <!-- Mensal / Anual -->
    <div class="flex justify-center">
      <RadioGroup v-model="cycle" class="grid grid-cols-2 gap-x-1 rounded-full p-1 text-center text-xs/5 font-semibold ring-1 ring-gray-200 ring-inset">
        <RadioGroupLabel class="sr-only">Forma de cobrança</RadioGroupLabel>
        <RadioGroupOption v-for="opt in (['mensal', 'anual'] as const)" :key="opt" v-slot="{ checked }" :value="opt" as="template">
          <div class="cursor-pointer rounded-full px-3 py-1" :class="checked ? 'bg-rose-600 text-white' : 'text-gray-600'">
            {{ opt === 'mensal' ? 'Mensal' : `Anual (−${maxSavings}%)` }}
          </div>
        </RadioGroupOption>
      </RadioGroup>
    </div>

    <div class="mt-6 grid grid-cols-1 gap-4" :class="props.compact ? '' : 'lg:grid-cols-3'">
      <div
        v-for="p in plans"
        :key="p.id"
        class="relative rounded-2xl bg-white p-6 ring-1"
        :class="p.highlighted ? 'ring-2 ring-rose-600' : 'ring-gray-200'"
      >
        <div class="flex items-center justify-between gap-x-3">
          <h3 class="text-lg font-semibold" :class="p.highlighted ? 'text-rose-600' : 'text-gray-900'">{{ p.name }}</h3>
          <span v-if="p.highlighted" class="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-600">Mais escolhido</span>
          <span v-if="isCurrent(p.id)" class="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">Seu plano</span>
        </div>
        <p class="mt-1 text-sm text-gray-600">{{ p.tagline }}</p>
        <p class="mt-4 flex items-baseline gap-x-1">
          <span class="text-3xl font-bold tracking-tight text-gray-900">{{ priceLabel(p.id).main }}</span>
          <span class="text-sm font-semibold text-gray-600">{{ priceLabel(p.id).sub }}</span>
        </p>
        <p v-if="p.trialDays" class="mt-1 text-xs font-medium text-emerald-700">{{ p.trialDays }} dias grátis para testar · cancele quando quiser</p>

        <button
          type="button"
          :disabled="isCurrent(p.id) || loading !== null"
          class="mt-5 block w-full rounded-md px-3 py-2 text-center text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
          :class="p.highlighted ? 'bg-rose-600 text-white shadow-xs hover:bg-rose-500' : 'text-rose-600 ring-1 ring-rose-200 ring-inset hover:ring-rose-300'"
          @click="choose(p.id)"
        >
          {{ loading === p.id ? 'Aguarde…' : isCurrent(p.id) ? 'Plano atual' : p.id === 'gratis' ? 'Continuar no Grátis' : `Testar ${p.trialDays} dias grátis` }}
        </button>

        <ul role="list" class="mt-5 space-y-2 text-sm text-gray-600">
          <li v-for="f in p.features" :key="f" class="flex gap-x-2">
            <CheckIcon class="h-5 w-4 flex-none text-rose-600" aria-hidden="true" /> {{ f }}
          </li>
        </ul>
      </div>
    </div>

    <p v-if="error" class="mt-4 text-center text-sm text-red-600" role="alert">{{ error }}</p>
    <p class="mt-4 text-center text-xs text-gray-500">
      Pagamento por cartão ou Pix em ambiente seguro do provedor de pagamento. Não armazenamos dados do cartão.
    </p>
  </div>
</template>
