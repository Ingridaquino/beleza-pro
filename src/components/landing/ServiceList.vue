<script setup lang="ts">
import type { Promo, Service } from '@/types'
import { formatBRL } from '@/utils/whatsapp'
import { formatDuration } from '@/utils/theme'
import { ClockIcon } from '@heroicons/vue/20/solid'

defineProps<{ services: Service[]; promo: Promo | null }>()
const emit = defineEmits<{ book: [serviceId: string] }>()
</script>

<template>
  <!-- Tailwind UI · Lists / Stacked lists -->
  <section aria-labelledby="services-title" class="mx-auto max-w-2xl px-4 sm:px-6">
    <h2 id="services-title" class="text-lg font-semibold text-gray-900">Serviços</h2>
    <ul role="list" class="mt-3 divide-y divide-gray-100 overflow-hidden rounded-xl bg-white shadow-xs ring-1 ring-gray-900/5">
      <li v-for="service in services" :key="service.id" class="flex items-center justify-between gap-x-4 px-4 py-4">
        <div class="min-w-0">
          <p class="text-sm/6 font-semibold text-gray-900">{{ service.name }}</p>
          <p v-if="service.description" class="mt-0.5 line-clamp-2 text-xs/5 text-gray-500">{{ service.description }}</p>
          <div class="mt-1 flex items-center gap-x-2 text-xs/5 text-gray-500">
            <span class="inline-flex items-center gap-x-1"><ClockIcon class="size-3.5" aria-hidden="true" />{{ formatDuration(service.durationMin) }}</span>
            <svg viewBox="0 0 2 2" class="size-0.5 fill-current" aria-hidden="true"><circle cx="1" cy="1" r="1" /></svg>
            <template v-if="promo?.serviceId === service.id && promo.promoPriceCents !== null">
              <span class="text-gray-400 line-through">{{ formatBRL(service.priceCents) }}</span>
              <span class="font-semibold text-rose-600">{{ formatBRL(promo.promoPriceCents) }}</span>
            </template>
            <span v-else class="font-medium text-gray-700">{{ service.priceFrom ? 'a partir de ' : '' }}{{ formatBRL(service.priceCents) }}</span>
          </div>
        </div>
        <button
          type="button"
          class="shrink-0 rounded-full bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-rose-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
          @click="emit('book', service.id)"
        >
          Agendar
          <span class="sr-only">{{ service.name }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>
