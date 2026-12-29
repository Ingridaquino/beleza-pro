<script setup lang="ts">
/**
 * PromoStoryCanvas — arte 9:16 (360×640 CSS px → exportada a 1080×1920 com pixelRatio 3).
 * Regras para captura confiável com html-to-image:
 *  - Sem imagens/fontes externas (só dataURLs locais) → sem CORS "tainted canvas" e compatível com a CSP.
 *  - Tamanho fixo em px, sem dependência de viewport.
 *  - Sem animações/transições no subtree.
 */
import { computed, ref } from 'vue'
import type { Profile, Promo, Service } from '@/types'
import { PROMO_TYPE_LABEL } from '@/types'
import { formatBRL } from '@/utils/whatsapp'
import { formatDuration, WEEKDAY_SHORT } from '@/utils/theme'

const props = withDefaults(defineProps<{ profile: Profile; promo: Promo; watermark?: boolean }>(), { watermark: false })

const root = ref<HTMLElement | null>(null)
defineExpose({ root })

const service = computed<Service | null>(() => props.profile.services.find((s) => s.id === props.promo.serviceId) ?? null)

const dateFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' })
const untilFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })

const headline = computed(() => {
  if (props.promo.type === 'horario_livre' && props.promo.slotStart) return dateFmt.format(new Date(props.promo.slotStart))
  return `Válido até ${untilFmt.format(new Date(props.promo.expiresAt))}`
})

const weekDays = computed(() => props.profile.availability.filter((d) => d.enabled && d.times.length))
</script>

<template>
  <div
    ref="root"
    class="relative flex h-[640px] w-[360px] shrink-0 flex-col overflow-hidden bg-gradient-to-b from-rose-600 via-fuchsia-600 to-violet-700 p-7 text-white"
  >
    <!-- Decoração -->
    <div class="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-white/10" />
    <div class="pointer-events-none absolute -bottom-32 -left-20 size-80 rounded-full bg-amber-300/20" />

    <div class="relative flex items-center gap-x-3">
      <div class="size-12 overflow-hidden rounded-full bg-white/20 ring-2 ring-white/70">
        <img v-if="profile.avatar" :src="profile.avatar" alt="" class="size-full object-cover" />
      </div>
      <div>
        <p class="text-[15px] leading-tight font-bold">{{ profile.displayName }}</p>
        <p class="text-[12px] text-white/80">{{ profile.profession }} · {{ profile.neighborhood || profile.city }}</p>
      </div>
    </div>

    <div class="relative mt-10">
      <span class="inline-block rounded-full bg-amber-300 px-3 py-1 text-[12px] font-extrabold tracking-wide text-gray-900 uppercase">
        ⚡ {{ PROMO_TYPE_LABEL[promo.type] }}
      </span>
      <h2 class="mt-4 text-[40px] leading-[1.05] font-black tracking-tight break-words">{{ promo.title }}</h2>
      <p v-if="promo.description" class="mt-3 text-[15px] leading-snug text-white/90">{{ promo.description }}</p>
    </div>

    <!-- Bloco central por tipo -->
    <div class="relative mt-6 rounded-2xl bg-white/15 p-4 ring-1 ring-white/25">
      <template v-if="promo.type === 'agenda_semana'">
        <p class="text-[13px] font-semibold text-white/80">Horários de atendimento</p>
        <ul class="mt-2 space-y-1 text-[14px]">
          <li v-for="d in weekDays" :key="d.weekday" class="flex justify-between">
            <span class="font-semibold">{{ WEEKDAY_SHORT[d.weekday] }}</span>
            <span class="tabular-nums">{{ d.times[0] }} – {{ d.times[d.times.length - 1] }}</span>
          </li>
        </ul>
      </template>
      <template v-else>
        <p class="text-[13px] font-semibold text-white/80">{{ service?.name ?? 'Todos os serviços' }}</p>
        <div v-if="service" class="mt-1 flex items-baseline gap-x-2">
          <span v-if="promo.promoPriceCents !== null" class="text-[16px] text-white/60 line-through">{{ formatBRL(service.priceCents) }}</span>
          <span class="text-[30px] font-black">{{ formatBRL(promo.promoPriceCents ?? service.priceCents) }}</span>
        </div>
        <p v-else-if="promo.discountPercent" class="mt-1 text-[30px] font-black">{{ promo.discountPercent }}% OFF</p>
        <p v-if="service" class="mt-1 text-[12px] text-white/70">Duração: {{ formatDuration(service.durationMin) }}</p>
      </template>
      <p class="mt-3 text-[13px] font-semibold text-amber-200 first-letter:uppercase">{{ headline }}</p>
    </div>

    <div class="relative mt-auto">
      <div class="rounded-2xl bg-white px-4 py-3 text-center text-gray-900">
        <p class="text-[15px] font-extrabold">Responda este Status para agendar 💬</p>
        <p class="mt-0.5 text-[11px] text-gray-500">ou acesse o link da minha página</p>
      </div>
      <p v-if="profile.instagram" class="mt-3 text-center text-[12px] text-white/80">@{{ profile.instagram }}</p>
      <!-- Plano Grátis: marca discreta (removida nos planos pagos) -->
      <p v-if="watermark" class="mt-2 text-center text-[10px] font-medium tracking-wide text-white/60">Feito com Beleza Pro · belezapro.app</p>
    </div>
  </div>
</template>
