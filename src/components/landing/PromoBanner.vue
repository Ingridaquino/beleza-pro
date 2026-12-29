<script setup lang="ts">
import { ref } from 'vue'
import { XMarkIcon, BoltIcon } from '@heroicons/vue/20/solid'
import CountdownBadge from '@/components/common/CountdownBadge.vue'
import type { Promo } from '@/types'
import { PROMO_TYPE_LABEL } from '@/types'

defineProps<{ promo: Promo }>()
const emit = defineEmits<{ book: [serviceId: string | null] }>()
const dismissed = ref(false)
</script>

<template>
  <!-- Tailwind UI · Marketing / Banners (sticky top) -->
  <div
    v-if="!dismissed"
    class="relative isolate flex items-center gap-x-3 overflow-hidden bg-gradient-to-r from-rose-600 to-fuchsia-600 px-4 py-2.5 text-white sm:px-6"
  >
    <BoltIcon class="size-5 shrink-0 text-amber-300" aria-hidden="true" />
    <div class="min-w-0 flex-1">
      <p class="truncate text-sm/6">
        <strong class="font-semibold">{{ PROMO_TYPE_LABEL[promo.type] }}:</strong>
        {{ promo.title }}
      </p>
      <div class="mt-0.5 flex items-center gap-x-2">
        <CountdownBadge :expires-at="promo.expiresAt" variant="dark" @expired="dismissed = true" />
        <button type="button" class="text-xs font-semibold underline underline-offset-2" @click="emit('book', promo.serviceId)">
          Quero esse horário →
        </button>
      </div>
    </div>
    <button type="button" class="-m-2 p-2" @click="dismissed = true">
      <span class="sr-only">Fechar</span>
      <XMarkIcon class="size-5" aria-hidden="true" />
    </button>
  </div>
</template>
