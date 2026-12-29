<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { RadioGroup, RadioGroupLabel, RadioGroupDescription, RadioGroupOption } from '@headlessui/vue'
import { CheckCircleIcon } from '@heroicons/vue/20/solid'
import { useProfileStore } from '@/stores/profileStore'
import type { PromoFormInput, PromoType } from '@/types'
import { toLocalInputValue } from '@/utils/slots'

const emit = defineEmits<{ published: [] }>()
const store = useProfileStore()

const types: Array<{ id: PromoType; title: string; description: string; defaultTitle: string; hours: number }> = [
  { id: 'horario_livre', title: 'Horário Livre', description: 'Cancelaram? Preencha a vaga agora.', defaultTitle: 'Vaga hoje!', hours: 12 },
  { id: 'promo_24h', title: 'Promo 24h', description: 'Desconto relâmpago por 24 horas.', defaultTitle: '20% OFF só hoje', hours: 24 },
  { id: 'agenda_semana', title: 'Agenda da Semana', description: 'Divulgue os horários da semana.', defaultTitle: 'Agenda aberta!', hours: 72 },
]

const form = reactive<PromoFormInput>({
  type: 'promo_24h',
  title: '20% OFF só hoje',
  description: '',
  discountPercent: 20,
  serviceId: store.profile.services[1]?.id ?? null,
  slotLocal: null,
  durationHours: 24,
})
const errors = ref<Record<string, string>>({})
const saving = ref(false)
const success = ref(false)

const minSlot = computed(() => toLocalInputValue(new Date(Date.now() + 15 * 60_000)))

watch(
  () => form.type,
  (t) => {
    const def = types.find((x) => x.id === t)!
    form.durationHours = def.hours
    form.title = def.defaultTitle
    if (t !== 'horario_livre') form.slotLocal = null
    if (t === 'agenda_semana') form.discountPercent = null
  },
)

async function submit() {
  saving.value = true
  success.value = false
  const result = await store.publishPromo({ ...form })
  saving.value = false
  if (!result.ok) {
    errors.value = result.error
    return
  }
  errors.value = {}
  success.value = true
  emit('published')
}

const inputClass =
  'block w-full rounded-md bg-white px-3 py-2 text-base text-gray-900 outline-1 -outline-offset-1 outline-gray-300 placeholder:text-gray-400 focus:outline-2 focus:-outline-offset-2 focus:outline-rose-600 sm:text-sm/6'
</script>

<template>
  <!-- Tailwind UI · Forms / Form layouts + Radio groups (cards) -->
  <form novalidate class="space-y-6" @submit.prevent="submit">
    <RadioGroup v-model="form.type">
      <RadioGroupLabel class="text-sm/6 font-semibold text-gray-900">Tipo de oferta</RadioGroupLabel>
      <div class="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <RadioGroupOption v-for="t in types" :key="t.id" v-slot="{ checked, active }" :value="t.id" as="template">
          <div
            class="relative flex cursor-pointer rounded-lg border bg-white p-3 shadow-xs focus:outline-none"
            :class="[checked ? 'border-rose-600' : 'border-gray-300', active ? 'ring-2 ring-rose-600' : '']"
          >
            <div class="flex-1">
              <RadioGroupLabel as="span" class="block text-sm font-medium text-gray-900">{{ t.title }}</RadioGroupLabel>
              <RadioGroupDescription as="span" class="mt-1 block text-xs text-gray-500">{{ t.description }}</RadioGroupDescription>
            </div>
            <CheckCircleIcon class="size-5 text-rose-600" :class="checked ? '' : 'invisible'" aria-hidden="true" />
          </div>
        </RadioGroupOption>
      </div>
    </RadioGroup>

    <div>
      <label for="promo-title" class="block text-sm/6 font-medium text-gray-900">Título (aparece grande no Status)</label>
      <input id="promo-title" v-model="form.title" type="text" maxlength="48" :class="inputClass" class="mt-2" />
      <p v-if="errors.title" class="mt-1 text-sm text-red-600">{{ errors.title }}</p>
    </div>

    <div>
      <label for="promo-desc" class="block text-sm/6 font-medium text-gray-900">Detalhes</label>
      <textarea id="promo-desc" v-model="form.description" rows="2" maxlength="160" :class="inputClass" class="mt-2" placeholder="Ex.: Válido para pagamentos no Pix." />
      <p v-if="errors.description" class="mt-1 text-sm text-red-600">{{ errors.description }}</p>
    </div>

    <div class="grid grid-cols-2 gap-4">
      <div class="col-span-2 sm:col-span-1">
        <label for="promo-service" class="block text-sm/6 font-medium text-gray-900">Serviço</label>
        <select id="promo-service" v-model="form.serviceId" :class="inputClass" class="mt-2">
          <option :value="null">Todos os serviços</option>
          <option v-for="s in store.profile.services" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
      </div>
      <div v-if="form.type !== 'agenda_semana'" class="col-span-2 sm:col-span-1">
        <label for="promo-discount" class="block text-sm/6 font-medium text-gray-900">Desconto (%)</label>
        <input
          id="promo-discount"
          type="number"
          inputmode="numeric"
          min="0"
          max="90"
          :value="form.discountPercent ?? ''"
          :class="inputClass"
          class="mt-2"
          @input="form.discountPercent = ($event.target as HTMLInputElement).value === '' ? null : Math.trunc(Number(($event.target as HTMLInputElement).value))"
        />
        <p v-if="errors.discountPercent" class="mt-1 text-sm text-red-600">{{ errors.discountPercent }}</p>
      </div>
      <div v-if="form.type === 'horario_livre'" class="col-span-2">
        <label for="promo-slot" class="block text-sm/6 font-medium text-gray-900">Horário livre</label>
        <input id="promo-slot" v-model="form.slotLocal" type="datetime-local" :min="minSlot" :class="inputClass" class="mt-2" />
        <p v-if="errors.slotLocal" class="mt-1 text-sm text-red-600">{{ errors.slotLocal }}</p>
      </div>
      <div v-if="form.type === 'agenda_semana'" class="col-span-2 sm:col-span-1">
        <label for="promo-hours" class="block text-sm/6 font-medium text-gray-900">Duração (horas)</label>
        <input id="promo-hours" v-model.number="form.durationHours" type="number" min="1" max="168" :class="inputClass" class="mt-2" />
        <p v-if="errors.durationHours" class="mt-1 text-sm text-red-600">{{ errors.durationHours }}</p>
      </div>
    </div>

    <p v-if="errors._form" class="text-sm text-red-600" role="alert">{{ errors._form }}</p>

    <div class="flex items-center gap-x-3">
      <button
        type="submit"
        :disabled="saving"
        class="rounded-md bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-rose-500 disabled:opacity-60"
      >
        {{ saving ? 'Publicando…' : 'Publicar na página' }}
      </button>
      <button v-if="store.activePromo" type="button" class="text-sm font-semibold text-gray-700" @click="store.clearPromo()">Encerrar promo atual</button>
      <span v-if="success" class="text-sm text-emerald-700">Publicada! Agora gere o Status abaixo.</span>
    </div>
  </form>
</template>
