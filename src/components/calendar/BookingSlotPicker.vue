<script setup lang="ts">
/**
 * BookingSlotPicker — fluxo público do cliente final:
 * serviço → dia → horário → dados → confirmação (+ .ics, Google Agenda e WhatsApp).
 * Defesas: honeypot `website`, tempo mínimo de preenchimento, rate limit, Zod, revalidação do slot.
 */
import { computed, reactive, ref, watch } from 'vue'
import { Listbox, ListboxButton, ListboxOptions, ListboxOption } from '@headlessui/vue'
import { ChevronUpDownIcon, CheckIcon, CalendarDaysIcon, ArrowDownTrayIcon, ChatBubbleLeftRightIcon } from '@heroicons/vue/20/solid'
import { useProfileStore } from '@/stores/profileStore'
import type { Booking, DaySchedule, SlotView } from '@/types'
import { nextDays } from '@/utils/slots'
import { buildGoogleCalendarUrl, downloadIcs } from '@/utils/calendarExport'
import { buildWhatsAppUrl, formatBRL } from '@/utils/whatsapp'
import { formatDuration, WEEKDAY_SHORT } from '@/utils/theme'
import { formatPhoneBR } from '@/utils/sanitizer'

const props = defineProps<{ initialServiceId: string | null }>()
const emit = defineEmits<{ close: [] }>()

const store = useProfileStore()
const services = computed(() => store.profile.services)

const serviceId = ref<string>(props.initialServiceId ?? services.value[0]?.id ?? '')
const service = computed(() => store.serviceById(serviceId.value))

const days = nextDays(21)
/** Agenda de cada dia para o serviço escolhido (duração muda quais horários cabem). */
const schedules = computed<DaySchedule[]>(() => days.map((d) => store.scheduleFor(d, serviceId.value)))
const firstAvailable = () => Math.max(0, schedules.value.findIndex((s) => s.status === 'available'))
const dayIndex = ref(firstAvailable())
const selected = computed(() => schedules.value[dayIndex.value]!)
const slots = computed<SlotView[]>(() => selected.value.slots)

const selectedSlot = ref<SlotView | null>(null)
watch([serviceId, dayIndex], () => (selectedSlot.value = null))
// Se trocar de serviço e o dia escolhido deixar de ter vaga, pula para o próximo disponível
watch(serviceId, () => {
  if (selected.value.status !== 'available') dayIndex.value = firstAvailable()
})

function selectDay(i: number) {
  if (schedules.value[i]?.status === 'available') dayIndex.value = i
}
function selectSlot(slot: SlotView) {
  if (slot.state === 'free') selectedSlot.value = slot
}

const DAY_STYLE: Record<DaySchedule['status'], string> = {
  available: 'bg-white text-gray-900 ring-gray-200 hover:ring-rose-300',
  closed: 'bg-gray-50 text-gray-400 ring-gray-100 cursor-not-allowed',
  blocked: 'bg-gray-50 text-gray-400 ring-gray-100 cursor-not-allowed bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(0_0_0/0.04)_6px_8px)]',
  full: 'bg-red-50/60 text-red-300 ring-red-100 cursor-not-allowed',
  ended: 'bg-gray-50 text-gray-400 ring-gray-100 cursor-not-allowed',
}
const SLOT_LABEL: Record<SlotView['state'], string> = { free: 'Livre', booked: 'Ocupado', past: 'Indisponível' }
const SLOT_STYLE: Record<SlotView['state'], string> = {
  free: 'bg-white text-gray-900 ring-gray-300 hover:bg-rose-50 hover:ring-rose-300',
  booked: 'bg-red-50 text-red-300 ring-red-100 cursor-not-allowed',
  past: 'bg-gray-50 text-gray-300 ring-gray-100 cursor-not-allowed',
}
const monthFmt = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
const fullDayFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
const contactUrl = computed(() =>
  buildWhatsAppUrl(store.profile.whatsapp, `Olá, ${store.profile.displayName}! Gostaria de agendar um horário.`),
)

const form = reactive({ clientName: '', clientPhone: '', notes: '', website: '' })
const formOpenedAt = Date.now()
const errors = ref<Record<string, string>>({})
const submitting = ref(false)
const confirmed = ref<Booking | null>(null)

const dayFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit' })
const longFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' })

async function submit() {
  if (!selectedSlot.value || !service.value) {
    errors.value = { start: 'Escolha um horário.' }
    return
  }
  submitting.value = true
  const r = await store.createBooking({
    serviceId: service.value.id,
    start: selectedSlot.value.start.toISOString(),
    clientName: form.clientName,
    clientPhone: form.clientPhone,
    notes: form.notes,
    website: form.website,
    formOpenedAt,
  })
  submitting.value = false
  if (!r.ok) {
    errors.value = r.error
    if (r.error.start) selectedSlot.value = null
    return
  }
  errors.value = {}
  confirmed.value = r.value
}

const calendarEvent = computed(() => {
  const b = confirmed.value
  if (!b) return null
  const location = [store.profile.neighborhood, store.profile.city].filter(Boolean).join(', ')
  return {
    uid: b.id,
    title: `${b.serviceName} com ${store.profile.displayName}`,
    description: `Agendamento solicitado pelo app. Contato: ${formatPhoneBR(store.profile.whatsapp)}`,
    location,
    start: new Date(b.start),
    end: new Date(b.end),
  }
})
const googleUrl = computed(() => (calendarEvent.value ? buildGoogleCalendarUrl(calendarEvent.value) : null))
const whatsappConfirmUrl = computed(() => {
  const b = confirmed.value
  if (!b) return null
  return buildWhatsAppUrl(
    store.profile.whatsapp,
    `Olá, ${store.profile.displayName}! Acabei de solicitar ${b.serviceName} para ${longFmt.format(new Date(b.start))}. Meu nome é ${b.clientName}.`,
  )
})

const inputClass =
  'mt-1 block w-full rounded-md bg-white px-3 py-2 text-base text-gray-900 outline-1 -outline-offset-1 outline-gray-300 placeholder:text-gray-400 focus:outline-2 focus:-outline-offset-2 focus:outline-rose-600 sm:text-sm/6'
</script>

<template>
  <!-- Confirmação -->
  <div v-if="confirmed && calendarEvent" class="text-center">
    <div class="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-100">
      <CheckIcon class="size-6 text-emerald-600" aria-hidden="true" />
    </div>
    <h3 class="mt-3 text-base font-semibold text-gray-900">Pedido enviado!</h3>
    <p class="mt-1 text-sm text-gray-600 first-letter:uppercase">
      {{ confirmed.serviceName }} · {{ longFmt.format(new Date(confirmed.start)) }}
    </p>
    <p class="mt-1 text-xs text-gray-500">{{ store.profile.displayName }} vai confirmar pelo WhatsApp.</p>

    <div class="mt-5 grid gap-2">
      <a
        v-if="whatsappConfirmUrl"
        :href="whatsappConfirmUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center justify-center gap-x-2 rounded-md bg-emerald-500 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-400"
      >
        <ChatBubbleLeftRightIcon class="size-4" aria-hidden="true" /> Avisar no WhatsApp
      </a>
      <a
        v-if="googleUrl"
        :href="googleUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center justify-center gap-x-2 rounded-md bg-white px-3 py-2.5 text-sm font-semibold text-gray-900 ring-1 ring-gray-300 ring-inset hover:bg-gray-50"
      >
        <CalendarDaysIcon class="size-4" aria-hidden="true" /> Adicionar ao Google Agenda
      </a>
      <button
        type="button"
        class="inline-flex items-center justify-center gap-x-2 rounded-md bg-white px-3 py-2.5 text-sm font-semibold text-gray-900 ring-1 ring-gray-300 ring-inset hover:bg-gray-50"
        @click="downloadIcs(calendarEvent, `agendamento-${store.profile.slug}`)"
      >
        <ArrowDownTrayIcon class="size-4" aria-hidden="true" /> Baixar .ics (iPhone/Outlook)
      </button>
      <button type="button" class="mt-1 text-sm font-semibold text-gray-600" @click="emit('close')">Fechar</button>
    </div>
  </div>

  <!-- Formulário -->
  <div v-else-if="store.bookingQuotaReached" class="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
    A agenda online de {{ store.profile.displayName }} está cheia este mês.
    <a v-if="contactUrl" :href="contactUrl" target="_blank" rel="noopener noreferrer" class="font-semibold underline">Fale direto pelo WhatsApp</a>.
  </div>

  <form v-else novalidate class="space-y-5" @submit.prevent="submit">
    <Listbox v-model="serviceId" as="div">
      <span class="block text-sm/6 font-medium text-gray-900">Serviço</span>
      <div class="relative mt-1">
        <ListboxButton
          class="grid w-full cursor-default grid-cols-1 rounded-md bg-white py-2 pr-2 pl-3 text-left text-gray-900 outline-1 -outline-offset-1 outline-gray-300 focus:outline-2 focus:outline-rose-600 sm:text-sm/6"
        >
          <span class="col-start-1 row-start-1 truncate pr-6">
            {{ service?.name }} <span class="text-gray-500">· {{ service ? formatDuration(service.durationMin) : '' }}</span>
          </span>
          <ChevronUpDownIcon class="col-start-1 row-start-1 size-5 self-center justify-self-end text-gray-500" aria-hidden="true" />
        </ListboxButton>
        <ListboxOptions
          class="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-md bg-white py-1 text-base shadow-lg ring-1 ring-black/5 focus:outline-none sm:text-sm"
        >
          <ListboxOption v-for="s in services" :key="s.id" v-slot="{ active, selected }" :value="s.id" as="template">
            <li class="relative cursor-default py-2 pr-9 pl-3 select-none" :class="active ? 'bg-rose-600 text-white' : 'text-gray-900'">
              <span class="block truncate" :class="selected ? 'font-semibold' : ''">{{ s.name }}</span>
              <span class="text-xs" :class="active ? 'text-rose-100' : 'text-gray-500'">
                {{ formatDuration(s.durationMin) }} · {{ formatBRL(s.priceCents) }}
              </span>
              <CheckIcon v-if="selected" class="absolute inset-y-0 right-3 my-auto size-5" aria-hidden="true" />
            </li>
          </ListboxOption>
        </ListboxOptions>
      </div>
    </Listbox>

    <fieldset>
      <legend class="text-sm/6 font-medium text-gray-900">Dia</legend>
      <div class="mt-1 -mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2">
        <button
          v-for="(sch, i) in schedules"
          :key="sch.date.toISOString()"
          type="button"
          class="flex w-16 shrink-0 snap-start flex-col items-center rounded-lg py-2 text-xs ring-1 ring-inset"
          :class="i === dayIndex && sch.status === 'available' ? 'bg-rose-600 text-white ring-rose-600' : DAY_STYLE[sch.status]"
          :disabled="sch.status !== 'available'"
          :aria-pressed="i === dayIndex"
          :aria-label="`${fullDayFmt.format(sch.date)}: ${sch.status === 'available' ? sch.reason : sch.reason + ', indisponível'}`"
          :title="sch.status === 'available' ? undefined : `Indisponível: ${sch.reason}`"
          @click="selectDay(i)"
        >
          <span class="font-medium">{{ WEEKDAY_SHORT[sch.date.getDay()] }}</span>
          <span class="text-lg leading-tight font-bold" :class="sch.status !== 'available' ? 'line-through decoration-2' : ''">{{ dayFmt.format(sch.date) }}</span>
          <span class="text-[10px] uppercase">{{ monthFmt.format(sch.date).replace('.', '') }}</span>
          <span
            class="mt-1 max-w-full truncate px-1 text-[10px] leading-tight font-semibold"
            :class="i === dayIndex && sch.status === 'available' ? 'text-rose-100' : sch.status === 'available' ? 'text-emerald-600' : sch.status === 'full' ? 'text-red-500' : 'text-gray-500'"
          >
            {{ sch.reason }}
          </span>
        </button>
      </div>
    </fieldset>

    <fieldset>
      <legend class="text-sm/6 font-medium text-gray-900 first-letter:uppercase">Horário · {{ fullDayFmt.format(selected.date) }}</legend>

      <!-- Legenda: deixa explícito o que não pode ser escolhido -->
      <ul class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-600" aria-label="Legenda">
        <li class="flex items-center gap-x-1"><span class="size-3 rounded-sm bg-white ring-1 ring-gray-300" /> Livre</li>
        <li class="flex items-center gap-x-1"><span class="size-3 rounded-sm bg-red-50 ring-1 ring-red-200" /> Ocupado</li>
        <li class="flex items-center gap-x-1"><span class="size-3 rounded-sm bg-gray-100 ring-1 ring-gray-200" /> Indisponível</li>
      </ul>
      <p v-if="selected.status === 'available' && selected.maxBookings !== null" class="mt-2 rounded-md bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">
        Este dia aceita até {{ selected.maxBookings }} atendimentos · restam <strong>{{ selected.freeCount }}</strong>
      </p>

      <div v-if="selected.status === 'available'" class="mt-2 grid grid-cols-4 gap-2">
        <button
          v-for="slot in slots"
          :key="slot.start.toISOString()"
          type="button"
          class="flex flex-col items-center rounded-md py-1.5 text-sm font-semibold tabular-nums ring-1 ring-inset"
          :class="selectedSlot?.start.getTime() === slot.start.getTime() ? 'bg-gray-900 text-white ring-gray-900' : SLOT_STYLE[slot.state]"
          :disabled="slot.state !== 'free'"
          :aria-pressed="selectedSlot?.start.getTime() === slot.start.getTime()"
          :aria-label="`${slot.label} — ${SLOT_LABEL[slot.state]}`"
          @click="selectSlot(slot)"
        >
          <span :class="slot.state === 'booked' || slot.state === 'past' ? 'line-through' : ''">{{ slot.label }}</span>
          <span class="text-[9px] font-medium tracking-wide uppercase" :class="slot.state === 'free' ? 'sr-only' : ''">
            {{ SLOT_LABEL[slot.state] }}
          </span>
        </button>
      </div>
      <p v-else class="mt-2 rounded-md bg-gray-50 p-3 text-sm text-gray-600">
        <template v-if="schedules.some((x) => x.status === 'available')">Este dia não está disponível.</template>
        <template v-else>Nenhum dia com horário livre nas próximas 3 semanas.</template>
        <a v-if="contactUrl" :href="contactUrl" target="_blank" rel="noopener noreferrer" class="font-semibold text-emerald-700 underline">Chame no WhatsApp</a>
      </p>
      <p v-if="errors.start" class="mt-1 text-sm text-red-600">{{ errors.start }}</p>
    </fieldset>

    <div v-if="selectedSlot" class="space-y-4">
      <div>
        <label for="bk-name" class="block text-sm/6 font-medium text-gray-900">Seu nome</label>
        <input id="bk-name" v-model="form.clientName" type="text" autocomplete="name" maxlength="60" :class="inputClass" />
        <p v-if="errors.clientName" class="mt-1 text-sm text-red-600">{{ errors.clientName }}</p>
      </div>
      <div>
        <label for="bk-phone" class="block text-sm/6 font-medium text-gray-900">WhatsApp</label>
        <input id="bk-phone" v-model="form.clientPhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="(11) 91234-5678" :class="inputClass" />
        <p v-if="errors.clientPhone" class="mt-1 text-sm text-red-600">{{ errors.clientPhone }}</p>
      </div>
      <div>
        <label for="bk-notes" class="block text-sm/6 font-medium text-gray-900">Observações <span class="font-normal text-gray-500">(opcional)</span></label>
        <textarea id="bk-notes" v-model="form.notes" rows="2" maxlength="300" :class="inputClass" />
      </div>

      <!-- HONEYPOT: fora da tela, fora da ordem de tab, ignorado por leitores de tela e autofill -->
      <div class="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
        <label for="bk-website">Website</label>
        <input id="bk-website" v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off" />
      </div>

      <p v-if="errors._form" class="rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errors._form }}</p>

      <button
        type="submit"
        :disabled="submitting"
        class="w-full rounded-full bg-rose-600 px-4 py-3 text-sm font-semibold text-white shadow-xs hover:bg-rose-500 disabled:opacity-60"
      >
        {{ submitting ? 'Enviando…' : `Solicitar ${selectedSlot.label}` }}
      </button>
    </div>
  </form>
</template>
