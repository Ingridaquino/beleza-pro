<script setup lang="ts">
/**
 * TimeChipsEditor — lista de horários de início ("chips"), com:
 *  - adicionar/remover horário individual;
 *  - gerador automático (de X até Y a cada N min, pulando almoço);
 *  - atalhos prontos.
 */
import { ref } from 'vue'
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/vue'
import { XMarkIcon, PlusIcon, SparklesIcon } from '@heroicons/vue/20/solid'
import { generateTimes, sortTimes } from '@/utils/availability'

const props = defineProps<{ modelValue: string[]; idPrefix: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

const newTime = ref('')
const gen = ref({ from: '09:00', to: '17:00', step: 60, skipLunch: true, lunchStart: '12:00', lunchEnd: '13:00' })
const error = ref<string | null>(null)

const PRESETS: Array<{ label: string; times: string[] }> = [
  { label: 'Manhã + tarde (1h)', times: ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00', '17:00'] },
  { label: 'Só manhã', times: ['08:00', '09:00', '10:00', '11:00'] },
  { label: 'Só tarde/noite', times: ['14:00', '15:00', '16:00', '17:00', '18:00', '19:00'] },
  { label: 'A cada 30 min', times: generateTimes('09:00', '17:30', 30, { start: '12:00', end: '13:00' }) },
]

function set(list: string[]) {
  emit('update:modelValue', sortTimes(list))
}

function add() {
  error.value = null
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(newTime.value)) {
    error.value = 'Escolha um horário válido.'
    return
  }
  if (props.modelValue.includes(newTime.value)) {
    error.value = 'Esse horário já está na lista.'
    return
  }
  if (props.modelValue.length >= 48) {
    error.value = 'Máximo de 48 horários.'
    return
  }
  set([...props.modelValue, newTime.value])
  newTime.value = ''
}

function remove(t: string) {
  set(props.modelValue.filter((x) => x !== t))
}

function generate() {
  const g = gen.value
  if (g.from >= g.to) {
    error.value = 'O fim precisa ser depois do início.'
    return
  }
  error.value = null
  set(generateTimes(g.from, g.to, g.step, g.skipLunch ? { start: g.lunchStart, end: g.lunchEnd } : null))
}

const smallInput =
  'rounded-md bg-white px-2 py-1.5 text-sm text-gray-900 tabular-nums outline-1 -outline-offset-1 outline-gray-300 focus:outline-2 focus:outline-rose-600'
</script>

<template>
  <div>
    <ul v-if="modelValue.length" class="flex flex-wrap gap-1.5" aria-label="Horários de atendimento">
      <li
        v-for="t in modelValue"
        :key="t"
        class="inline-flex items-center gap-x-0.5 rounded-full bg-rose-50 py-1 pr-1 pl-2.5 text-sm font-semibold text-rose-700 tabular-nums ring-1 ring-rose-200 ring-inset"
      >
        {{ t }}
        <button type="button" class="rounded-full p-0.5 text-rose-400 hover:bg-rose-100 hover:text-rose-700" @click="remove(t)">
          <span class="sr-only">Remover {{ t }}</span>
          <XMarkIcon class="size-3.5" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <p v-else class="text-sm text-gray-500">Nenhum horário. Adicione abaixo ou gere automaticamente.</p>

    <div class="mt-3 flex items-center gap-2">
      <label :for="`${idPrefix}-new`" class="sr-only">Novo horário</label>
      <input :id="`${idPrefix}-new`" v-model="newTime" type="time" step="300" :class="smallInput" @keydown.enter.prevent="add" />
      <button type="button" class="inline-flex items-center gap-x-1 rounded-md bg-white px-2.5 py-1.5 text-sm font-semibold text-gray-900 ring-1 ring-gray-300 ring-inset hover:bg-gray-50" @click="add">
        <PlusIcon class="size-4" aria-hidden="true" /> Adicionar
      </button>
      <button v-if="modelValue.length" type="button" class="ml-auto text-xs font-semibold text-gray-500 hover:text-red-600" @click="set([])">Limpar</button>
    </div>
    <p v-if="error" class="mt-1 text-xs text-red-600" role="alert">{{ error }}</p>

    <Disclosure v-slot="{ open }" as="div" class="mt-3">
      <DisclosureButton class="inline-flex items-center gap-x-1 text-sm font-semibold text-rose-600 hover:text-rose-500">
        <SparklesIcon class="size-4" aria-hidden="true" /> {{ open ? 'Fechar gerador' : 'Gerar horários automaticamente' }}
      </DisclosureButton>
      <DisclosurePanel class="mt-2 space-y-3 rounded-lg bg-gray-50 p-3">
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="p in PRESETS"
            :key="p.label"
            type="button"
            class="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-gray-700 ring-1 ring-gray-200 hover:ring-rose-300"
            @click="set(p.times)"
          >
            {{ p.label }}
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-2 text-sm text-gray-700">
          <span>De</span>
          <input v-model="gen.from" type="time" step="300" :class="smallInput" aria-label="Primeiro horário" />
          <span>até</span>
          <input v-model="gen.to" type="time" step="300" :class="smallInput" aria-label="Último horário" />
          <span>a cada</span>
          <select v-model.number="gen.step" :class="smallInput" aria-label="Intervalo">
            <option :value="15">15 min</option>
            <option :value="30">30 min</option>
            <option :value="45">45 min</option>
            <option :value="60">1 h</option>
            <option :value="90">1h30</option>
            <option :value="120">2 h</option>
          </select>
        </div>
        <label class="flex flex-wrap items-center gap-2 text-sm text-gray-700">
          <input v-model="gen.skipLunch" type="checkbox" class="size-4 accent-rose-600" />
          Pular almoço
          <template v-if="gen.skipLunch">
            <input v-model="gen.lunchStart" type="time" step="300" :class="smallInput" aria-label="Início do almoço" />
            –
            <input v-model="gen.lunchEnd" type="time" step="300" :class="smallInput" aria-label="Fim do almoço" />
          </template>
        </label>
        <button type="button" class="rounded-md bg-gray-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-gray-700" @click="generate">
          Gerar (substitui a lista)
        </button>
      </DisclosurePanel>
    </Disclosure>
  </div>
</template>
