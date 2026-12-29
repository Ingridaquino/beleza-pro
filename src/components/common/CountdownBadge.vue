<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ClockIcon } from '@heroicons/vue/20/solid'

const props = withDefaults(defineProps<{ expiresAt: string; variant?: 'light' | 'dark' }>(), { variant: 'light' })
const emit = defineEmits<{ expired: [] }>()

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined

const remainingMs = computed(() => Math.max(0, Date.parse(props.expiresAt) - now.value))
const label = computed(() => {
  const total = Math.floor(remainingMs.value / 1000)
  const d = Math.floor(total / 86_400)
  const h = Math.floor((total % 86_400) / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m` : `${pad(h)}:${pad(m)}:${pad(s)}`
})

onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now()
    if (remainingMs.value === 0) {
      clearInterval(timer)
      emit('expired')
    }
  }, 1000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <span
    class="inline-flex items-center gap-x-1 rounded-full px-2 py-1 text-xs font-semibold tabular-nums ring-1 ring-inset"
    :class="variant === 'dark' ? 'bg-white/15 text-white ring-white/30' : 'bg-rose-50 text-rose-700 ring-rose-600/20'"
    role="timer"
    :aria-label="`Termina em ${label}`"
  >
    <ClockIcon class="size-3.5" aria-hidden="true" />
    {{ remainingMs > 0 ? label : 'Encerrada' }}
  </span>
</template>
