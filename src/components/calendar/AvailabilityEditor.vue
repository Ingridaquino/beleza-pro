<script setup lang="ts">
/**
 * AvailabilityEditor — semana padrão.
 * 1. "Meu modelo": horários que a profissional gosta de atender + limite por dia.
 * 2. "Replicar": aplica o modelo aos dias da semana escolhidos (1 toque).
 * 3. Cada dia pode ser ajustado individualmente (horários e limite próprios).
 * Nada é salvo até clicar em "Salvar semana" (validação Zod no store).
 */
import { computed, ref } from 'vue'
import { Disclosure, DisclosureButton, DisclosurePanel, Switch } from '@headlessui/vue'
import { ChevronDownIcon, DocumentDuplicateIcon } from '@heroicons/vue/20/solid'
import { useProfileStore } from '@/stores/profileStore'
import type { DayAvailability } from '@/types'
import { WEEKDAY_LABEL, WEEKDAY_SHORT } from '@/utils/theme'
import { summarizeTimes } from '@/utils/availability'
import TimeChipsEditor from './TimeChipsEditor.vue'
import DailyLimitInput from './DailyLimitInput.vue'

const store = useProfileStore()
const days = ref<DayAvailability[]>(store.profile.availability.map((d) => ({ ...d, times: [...d.times] })))

// Modelo inicial = primeiro dia ativo (ou um padrão razoável)
const firstActive = days.value.find((d) => d.enabled && d.times.length)
const template = ref<{ times: string[]; maxBookings: number | null }>({
  times: firstActive ? [...firstActive.times] : ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00', '17:00'],
  maxBookings: firstActive?.maxBookings ?? null,
})
const targetDays = ref<number[]>(days.value.filter((d) => d.enabled).map((d) => d.weekday))

const errors = ref<Record<string, string>>({})
const feedback = ref<string | null>(null)
const saved = ref(false)
const dirty = ref(false)

const targetLabel = computed(() =>
  [...targetDays.value]
    .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) // segunda primeiro
    .map((i) => WEEKDAY_SHORT[i])
    .join(', '),
)

function toggleTarget(i: number) {
  targetDays.value = targetDays.value.includes(i) ? targetDays.value.filter((x) => x !== i) : [...targetDays.value, i]
}

function selectPreset(kind: 'weekdays' | 'tueSat' | 'all' | 'none') {
  targetDays.value = { weekdays: [1, 2, 3, 4, 5], tueSat: [2, 3, 4, 5, 6], all: [0, 1, 2, 3, 4, 5, 6], none: [] }[kind]
}

function applyTemplate() {
  if (!template.value.times.length) {
    feedback.value = 'Adicione horários ao modelo antes de replicar.'
    return
  }
  if (!targetDays.value.length) {
    feedback.value = 'Escolha pelo menos um dia.'
    return
  }
  days.value = days.value.map((d) =>
    targetDays.value.includes(d.weekday)
      ? { ...d, enabled: true, times: [...template.value.times], maxBookings: store.limits.dailyLimit ? template.value.maxBookings : d.maxBookings }
      : d,
  )
  dirty.value = true
  saved.value = false
  feedback.value = `Modelo aplicado em ${targetLabel.value}. Confira abaixo e salve.`
}

function copyTemplateTo(d: DayAvailability) {
  d.times = [...template.value.times]
  if (store.limits.dailyLimit) d.maxBookings = template.value.maxBookings
  d.enabled = true
  touch()
}

function touch() {
  dirty.value = true
  saved.value = false
}

async function save() {
  feedback.value = null
  const r = await store.saveAvailability(days.value)
  if (!r.ok) {
    errors.value = r.error
    return
  }
  errors.value = {}
  dirty.value = false
  saved.value = true
}

const dayError = (i: number) => errors.value[`${i}.times`] ?? errors.value[`${i}.maxBookings`]
// Exibe de segunda a domingo
const ordered = computed(() => [1, 2, 3, 4, 5, 6, 0].map((i) => days.value[i]!))
</script>

<template>
  <div class="space-y-6">
    <!-- 1. Modelo -->
    <div class="rounded-lg bg-rose-50/50 p-4 ring-1 ring-rose-100">
      <h3 class="text-sm font-semibold text-gray-900">Meus horários de atendimento</h3>
      <p class="mt-0.5 text-xs text-gray-600">Monte uma vez os horários que você gosta de atender e replique nos dias.</p>

      <div class="mt-3">
        <TimeChipsEditor v-model="template.times" id-prefix="tpl" />
      </div>
      <div class="mt-4 border-t border-rose-100 pt-4">
        <DailyLimitInput v-model="template.maxBookings" :times-count="template.times.length" id-prefix="tpl" :locked="!store.limits.dailyLimit" />
      </div>

      <!-- 2. Replicar -->
      <div class="mt-4 border-t border-rose-100 pt-4">
        <p class="text-sm font-medium text-gray-900">Replicar nos dias</p>
        <div class="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Dias que vão receber o modelo">
          <button
            v-for="i in [1, 2, 3, 4, 5, 6, 0]"
            :key="i"
            type="button"
            class="w-11 rounded-md py-1.5 text-xs font-semibold ring-1 ring-inset"
            :class="targetDays.includes(i) ? 'bg-rose-600 text-white ring-rose-600' : 'bg-white text-gray-700 ring-gray-300'"
            :aria-pressed="targetDays.includes(i)"
            @click="toggleTarget(i)"
          >
            {{ WEEKDAY_SHORT[i] }}
          </button>
        </div>
        <div class="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-rose-600">
          <button type="button" @click="selectPreset('weekdays')">Seg a Sex</button>
          <button type="button" @click="selectPreset('tueSat')">Ter a Sáb</button>
          <button type="button" @click="selectPreset('all')">Todos</button>
          <button type="button" class="text-gray-500" @click="selectPreset('none')">Nenhum</button>
        </div>
        <button
          type="button"
          class="mt-3 inline-flex items-center gap-x-1.5 rounded-md bg-gray-900 px-3 py-2 text-sm font-semibold text-white hover:bg-gray-700"
          @click="applyTemplate"
        >
          <DocumentDuplicateIcon class="size-4" aria-hidden="true" /> Aplicar modelo
        </button>
        <p v-if="feedback" class="mt-2 text-sm text-gray-700" role="status">{{ feedback }}</p>
      </div>
    </div>

    <!-- 3. Semana (ajuste individual) -->
    <div>
      <h3 class="text-sm font-semibold text-gray-900">Semana</h3>
      <p class="mt-0.5 text-xs text-gray-600">Toque em um dia para editar os horários e o limite só dele.</p>
      <ul role="list" class="mt-2 divide-y divide-gray-100 rounded-lg ring-1 ring-gray-200">
        <li v-for="d in ordered" :key="d.weekday">
          <Disclosure v-slot="{ open }">
            <div class="flex items-center gap-x-3 px-3 py-3">
              <Switch
                v-model="d.enabled"
                class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                :class="d.enabled ? 'bg-rose-600' : 'bg-gray-200'"
                @update:model-value="touch"
              >
                <span class="sr-only">Atender {{ WEEKDAY_LABEL[d.weekday] }}</span>
                <span aria-hidden="true" class="pointer-events-none inline-block size-5 rounded-full bg-white shadow transition" :class="d.enabled ? 'translate-x-5' : 'translate-x-0'" />
              </Switch>
              <DisclosureButton class="flex min-w-0 flex-1 items-center justify-between text-left" :disabled="!d.enabled">
                <div class="min-w-0">
                  <p class="text-sm font-medium" :class="d.enabled ? 'text-gray-900' : 'text-gray-400'">{{ WEEKDAY_LABEL[d.weekday] }}</p>
                  <p class="truncate text-xs" :class="d.enabled ? 'text-gray-500' : 'text-gray-400'">
                    <template v-if="d.enabled">
                      {{ summarizeTimes(d.times) }}<template v-if="d.maxBookings !== null"> · máx {{ d.maxBookings }}/dia</template>
                    </template>
                    <template v-else>Sem atendimento</template>
                  </p>
                </div>
                <ChevronDownIcon v-if="d.enabled" class="size-5 shrink-0 text-gray-400 transition" :class="open ? 'rotate-180' : ''" aria-hidden="true" />
              </DisclosureButton>
            </div>
            <p v-if="dayError(d.weekday)" class="px-3 pb-2 text-xs text-red-600">{{ dayError(d.weekday) }}</p>
            <DisclosurePanel v-if="d.enabled" class="space-y-4 bg-gray-50 px-3 pt-1 pb-4">
              <TimeChipsEditor v-model="d.times" :id-prefix="`wd${d.weekday}`" @update:model-value="touch" />
              <DailyLimitInput v-model="d.maxBookings" :times-count="d.times.length" :id-prefix="`wd${d.weekday}`" :locked="!store.limits.dailyLimit" @update:model-value="touch" />
              <button type="button" class="text-xs font-semibold text-rose-600" @click="copyTemplateTo(d)">Usar o modelo neste dia</button>
            </DisclosurePanel>
          </Disclosure>
        </li>
      </ul>
    </div>

    <div class="flex items-center gap-x-3">
      <button type="button" class="rounded-md bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-rose-500" @click="save">
        Salvar semana
      </button>
      <span v-if="saved" class="text-sm text-emerald-700">Salvo!</span>
      <span v-else-if="dirty" class="text-sm text-amber-700">Alterações não salvas</span>
      <span v-if="errors._form" class="text-sm text-red-600">{{ errors._form }}</span>
    </div>
  </div>
</template>
