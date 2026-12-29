<script setup lang="ts">
/**
 * SpecificDaysEditor — exceções por data:
 *  - "Horários diferentes": horários e limite próprios só naquela data (ex.: véspera de feriado).
 *  - "Sem atendimento": folga/feriado/curso — a data aparece travada para a cliente.
 * Ao escolher a data, o formulário já vem preenchido com o padrão daquele dia da semana.
 */
import { computed, ref, watch } from 'vue'
import { RadioGroup, RadioGroupOption, RadioGroupLabel } from '@headlessui/vue'
import { PencilSquareIcon, TrashIcon, NoSymbolIcon, ClockIcon, LockClosedIcon } from '@heroicons/vue/20/solid'
import { useProfileStore } from '@/stores/profileStore'
import { resolveDayRule, summarizeTimes } from '@/utils/availability'
import { toDateKey } from '@/utils/slots'
import TimeChipsEditor from './TimeChipsEditor.vue'
import DailyLimitInput from './DailyLimitInput.vue'

const store = useProfileStore()
const today = toDateKey(new Date())

const date = ref('')
/** "Horários diferentes" é do plano pago; "Sem atendimento" é sempre grátis. */
const customLocked = computed(() => !store.limits.dayOverrides)
const mode = ref<'custom' | 'closed'>('custom')
const times = ref<string[]>([])
const maxBookings = ref<number | null>(null)
const note = ref('')
const reason = ref('')
const errors = ref<Record<string, string>>({})
const info = ref<string | null>(null)

const parseKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1)
}
const fmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
const label = (key: string) => fmt.format(parseKey(key))

/** Preenche o formulário com o que vale hoje para a data escolhida. */
watch(date, (key) => {
  errors.value = {}
  info.value = null
  if (!key) return
  const p = store.profile
  const override = p.dayOverrides.find((o) => o.date === key)
  const blocked = p.blockedDates.find((b) => b.date === key)
  if (blocked) {
    mode.value = 'closed'
    reason.value = blocked.reason
    return
  }
  const rule = override ?? resolveDayRule(key, parseKey(key).getDay(), p.availability, [], [])
  mode.value = customLocked.value ? 'closed' : 'custom'
  times.value = [...rule.times]
  maxBookings.value = rule.maxBookings
  note.value = override?.note ?? ''
})

// Trocou de "Sem atendimento" para "Horários diferentes" sem horários? Sugere o padrão do dia da semana.
watch(mode, (m) => {
  if (m === 'custom' && date.value && !times.value.length) {
    const rule = resolveDayRule(date.value, parseKey(date.value).getDay(), store.profile.availability, [], [])
    times.value = [...rule.times]
    maxBookings.value = rule.maxBookings
  }
})

const bookedOnDate = computed(() =>
  date.value ? store.bookings.filter((b) => b.status !== 'cancelled' && toDateKey(new Date(b.start)) === date.value).length : 0,
)

type Entry = { date: string; kind: 'custom' | 'closed'; summary: string }
const entries = computed<Entry[]>(() =>
  [
    ...store.profile.dayOverrides.map<Entry>((o) => ({
      date: o.date,
      kind: 'custom',
      summary: `${summarizeTimes(o.times)}${o.maxBookings !== null ? ` · máx ${o.maxBookings}/dia` : ''}${o.note ? ` · ${o.note}` : ''}`,
    })),
    ...store.profile.blockedDates.map<Entry>((b) => ({ date: b.date, kind: 'closed', summary: b.reason || 'Sem atendimento' })),
  ]
    .filter((e) => e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date)),
)

async function save() {
  errors.value = {}
  info.value = null
  if (!date.value) {
    errors.value = { date: 'Escolha a data.' }
    return
  }
  const r =
    mode.value === 'custom'
      ? await store.saveDayOverride({ date: date.value, times: times.value, maxBookings: maxBookings.value, note: note.value })
      : await store.addBlockedDate({ date: date.value, reason: reason.value })
  if (!r.ok) {
    if (r.error._warning) {
      info.value = r.error._warning
      reset()
      return
    }
    errors.value = r.error
    return
  }
  info.value = `${label(date.value)} salvo.`
  reset()
}

function reset() {
  date.value = ''
  times.value = []
  maxBookings.value = null
  note.value = ''
  reason.value = ''
}

function edit(e: Entry) {
  date.value = e.date
  window.scrollTo({ top: (document.getElementById('sd-form')?.offsetTop ?? 0) - 80, behavior: 'smooth' })
}

async function remove(e: Entry) {
  if (e.kind === 'custom') await store.removeDayOverride(e.date)
  else await store.removeBlockedDate(e.date)
}

const inputClass =
  'block w-full rounded-md bg-white px-2.5 py-1.5 text-sm text-gray-900 outline-1 -outline-offset-1 outline-gray-300 focus:outline-2 focus:outline-rose-600'
</script>

<template>
  <div>
    <form id="sd-form" class="space-y-4" novalidate @submit.prevent="save">
      <div>
        <label for="sd-date" class="block text-sm font-medium text-gray-900">Data</label>
        <input id="sd-date" v-model="date" type="date" :min="today" :class="inputClass" class="mt-1 max-w-48" />
        <p v-if="errors.date" class="mt-1 text-sm text-red-600">{{ errors.date }}</p>
        <p v-if="date && bookedOnDate" class="mt-1 text-xs text-amber-700">Já há {{ bookedOnDate }} agendamento(s) nesta data.</p>
      </div>

      <template v-if="date">
        <RadioGroup v-model="mode" class="grid grid-cols-2 gap-2">
          <RadioGroupLabel class="sr-only">Tipo de ajuste</RadioGroupLabel>
          <RadioGroupOption v-slot="{ checked }" value="custom" :disabled="customLocked" as="template">
            <div
              class="flex items-center gap-x-2 rounded-lg p-3 text-sm font-medium ring-1"
              :class="customLocked ? 'cursor-not-allowed bg-gray-50 text-gray-400 ring-gray-200' : checked ? 'cursor-pointer bg-rose-50 text-rose-700 ring-rose-600' : 'cursor-pointer bg-white text-gray-700 ring-gray-200'"
            >
              <component :is="customLocked ? LockClosedIcon : ClockIcon" class="size-4" aria-hidden="true" />
              <span>Horários diferentes<span v-if="customLocked" class="block text-[11px] font-normal">Plano Essencial</span></span>
            </div>
          </RadioGroupOption>
          <RadioGroupOption v-slot="{ checked }" value="closed" as="template">
            <div class="flex cursor-pointer items-center gap-x-2 rounded-lg p-3 text-sm font-medium ring-1" :class="checked ? 'bg-gray-900 text-white ring-gray-900' : 'bg-white text-gray-700 ring-gray-200'">
              <NoSymbolIcon class="size-4" aria-hidden="true" /> Sem atendimento
            </div>
          </RadioGroupOption>
        </RadioGroup>

        <div v-if="mode === 'custom'" class="space-y-4 rounded-lg bg-gray-50 p-3">
          <p class="text-xs text-gray-600 first-letter:uppercase">
            Horários só para <strong>{{ label(date) }}</strong> (começa com o padrão desse dia da semana).
          </p>
          <TimeChipsEditor v-model="times" id-prefix="sd" />
          <p v-if="errors.times" class="text-sm text-red-600">{{ errors.times }}</p>
          <DailyLimitInput v-model="maxBookings" :times-count="times.length" id-prefix="sd" :locked="!store.limits.dailyLimit" />
          <div>
            <label for="sd-note" class="block text-xs font-medium text-gray-700">Observação (opcional, só para você)</label>
            <input id="sd-note" v-model="note" type="text" maxlength="40" placeholder="Ex.: véspera de Natal" :class="inputClass" class="mt-1" />
          </div>
        </div>

        <div v-else class="rounded-lg bg-gray-50 p-3">
          <label for="sd-reason" class="block text-xs font-medium text-gray-700">Motivo (aparece para a cliente)</label>
          <input id="sd-reason" v-model="reason" type="text" maxlength="40" list="sd-reasons" placeholder="Folga" :class="inputClass" class="mt-1" />
          <datalist id="sd-reasons">
            <option v-for="q in ['Folga', 'Feriado', 'Curso', 'Viagem']" :key="q" :value="q" />
          </datalist>
        </div>

        <div class="flex items-center gap-x-3">
          <button type="submit" class="rounded-md bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-500">Salvar data</button>
          <button type="button" class="text-sm font-semibold text-gray-600" @click="reset">Cancelar</button>
        </div>
      </template>
      <p v-if="errors._form" class="text-sm text-red-600">{{ errors._form }}</p>
    </form>

    <p v-if="customLocked && store.profile.dayOverrides.length" class="mt-3 text-xs text-amber-700">
      Os ajustes de data criados no plano anterior continuam valendo até passarem. Para editar, faça upgrade.
    </p>
    <p v-if="info" class="mt-3 rounded-md bg-amber-50 p-2 text-sm text-amber-800 first-letter:uppercase" role="status">{{ info }}</p>

    <ul v-if="entries.length" role="list" class="mt-4 divide-y divide-gray-100 rounded-lg ring-1 ring-gray-200">
      <li v-for="e in entries" :key="e.date" class="flex items-center justify-between gap-x-3 px-3 py-2.5">
        <div class="min-w-0">
          <p class="flex items-center gap-x-1.5 text-sm font-medium text-gray-900">
            <component :is="e.kind === 'closed' ? NoSymbolIcon : ClockIcon" class="size-4 shrink-0" :class="e.kind === 'closed' ? 'text-gray-400' : 'text-rose-500'" aria-hidden="true" />
            <span class="truncate first-letter:uppercase">{{ label(e.date) }}</span>
          </p>
          <p class="truncate pl-5.5 text-xs text-gray-500">{{ e.summary }}</p>
        </div>
        <div class="flex shrink-0 gap-x-1">
          <button
            v-if="!(e.kind === 'custom' && customLocked)"
            type="button"
            class="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            @click="edit(e)"
          >
            <span class="sr-only">Editar {{ label(e.date) }}</span><PencilSquareIcon class="size-4" aria-hidden="true" />
          </button>
          <button type="button" class="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600" @click="remove(e)">
            <span class="sr-only">Remover ajuste de {{ label(e.date) }}</span><TrashIcon class="size-4" aria-hidden="true" />
          </button>
        </div>
      </li>
    </ul>
    <p v-else class="mt-4 text-sm text-gray-500">Nenhuma data específica. Todos os dias seguem a semana padrão.</p>
  </div>
</template>
