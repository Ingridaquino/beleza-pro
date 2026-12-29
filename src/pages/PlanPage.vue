<script setup lang="ts">
import PlanSelector from '@/components/billing/PlanSelector.vue'
import { useProfileStore } from '@/stores/profileStore'

const emit = defineEmits<{ done: [] }>()
const store = useProfileStore()
</script>

<template>
  <div class="mx-auto max-w-5xl px-4 py-10 sm:px-6">
    <div class="text-center">
      <p class="text-sm font-semibold text-rose-600">Conta criada, {{ store.profile.displayName.split(' ')[0] }}! 🎉</p>
      <h1 class="mt-2 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">Escolha seu plano</h1>
      <p class="mx-auto mt-2 max-w-md text-sm text-gray-600">Comece grátis e mude quando quiser. Os planos pagos têm 14 dias de teste.</p>
    </div>
    <div class="mt-8">
      <PlanSelector @chosen="emit('done')" />
    </div>
    <p class="mt-6 text-center">
      <button type="button" class="text-sm font-semibold text-gray-700 underline underline-offset-4 hover:text-gray-900" @click="emit('done')">
        Continuar no plano Grátis por enquanto
      </button>
    </p>
  </div>
</template>
