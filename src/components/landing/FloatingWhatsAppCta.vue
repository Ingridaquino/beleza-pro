<script setup lang="ts">
import { computed } from 'vue'
import { ChatBubbleLeftRightIcon, CalendarDaysIcon } from '@heroicons/vue/24/solid'
import { buildWhatsAppUrl } from '@/utils/whatsapp'

const props = defineProps<{ phone: string; professionalName: string }>()
const emit = defineEmits<{ book: [] }>()

const waUrl = computed(() =>
  buildWhatsAppUrl(props.phone, `Olá, ${props.professionalName}! Vi sua página e gostaria de tirar uma dúvida.`),
)
</script>

<template>
  <div class="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 px-4 pt-3 backdrop-blur sm:hidden">
    <div class="flex gap-x-3">
      <button
        type="button"
        class="flex flex-1 items-center justify-center gap-x-2 rounded-full bg-rose-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-rose-500"
        @click="emit('book')"
      >
        <CalendarDaysIcon class="size-5" aria-hidden="true" /> Agendar
      </button>
      <a
        v-if="waUrl"
        :href="waUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="flex items-center justify-center gap-x-2 rounded-full bg-emerald-500 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-400"
      >
        <ChatBubbleLeftRightIcon class="size-5" aria-hidden="true" /> WhatsApp
      </a>
    </div>
  </div>
</template>
