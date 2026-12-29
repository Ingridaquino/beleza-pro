<script setup lang="ts">
/** Limite de atendimentos por dia. `null` = sem limite. Ao atingir, a data fica travada ("Lotado"). */
import { computed } from 'vue'
import { Switch, SwitchGroup, SwitchLabel } from '@headlessui/vue'
import { MinusIcon, PlusIcon, LockClosedIcon } from '@heroicons/vue/20/solid'

const props = withDefaults(
  defineProps<{ modelValue: number | null; timesCount: number; idPrefix: string; /** Recurso fora do plano atual */ locked?: boolean }>(),
  { locked: false },
)
const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>()

const enabled = computed({
  get: () => props.modelValue !== null,
  set: (on: boolean) => {
    if (on && props.locked) return // sem o recurso: só pode desligar
    emit('update:modelValue', on ? Math.max(1, Math.min(7, props.timesCount || 7)) : null)
  },
})

function setValue(n: number) {
  if (!Number.isFinite(n) || props.locked) return
  emit('update:modelValue', Math.max(1, Math.min(50, Math.trunc(n))))
}
</script>

<template>
  <div>
    <SwitchGroup as="div" class="flex items-center justify-between gap-x-3">
      <SwitchLabel as="span" class="flex items-center gap-x-1.5 text-sm font-medium text-gray-900" passive>
        Limitar atendimentos por dia
        <span v-if="locked" class="inline-flex items-center gap-x-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200">
          <LockClosedIcon class="size-3" aria-hidden="true" /> Essencial
        </span>
      </SwitchLabel>
      <Switch
        v-model="enabled"
        :disabled="locked && modelValue === null"
        class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
        :class="enabled ? 'bg-rose-600' : 'bg-gray-200'"
      >
        <span aria-hidden="true" class="pointer-events-none inline-block size-5 rounded-full bg-white shadow transition" :class="enabled ? 'translate-x-5' : 'translate-x-0'" />
      </Switch>
    </SwitchGroup>

    <div v-if="modelValue !== null" class="mt-2 flex items-center gap-x-3">
      <div class="flex items-center rounded-md ring-1 ring-gray-300">
        <button type="button" class="p-2 text-gray-600 hover:bg-gray-50 disabled:opacity-30" :disabled="locked || modelValue <= 1" @click="setValue(modelValue - 1)">
          <span class="sr-only">Diminuir</span><MinusIcon class="size-4" aria-hidden="true" />
        </button>
        <label :for="`${idPrefix}-max`" class="sr-only">Máximo de atendimentos por dia</label>
        <input
          :id="`${idPrefix}-max`"
          type="number"
          inputmode="numeric"
          min="1"
          max="50"
          :value="modelValue"
          :disabled="locked"
          class="w-12 disabled:bg-gray-50 border-x border-gray-300 py-1.5 text-center text-sm font-semibold tabular-nums focus:outline-none"
          @change="setValue(Number(($event.target as HTMLInputElement).value))"
        />
        <button type="button" class="p-2 text-gray-600 hover:bg-gray-50 disabled:opacity-30" :disabled="locked || modelValue >= 50" @click="setValue(modelValue + 1)">
          <span class="sr-only">Aumentar</span><PlusIcon class="size-4" aria-hidden="true" />
        </button>
      </div>
      <p class="text-xs text-gray-600">
        Ao chegar em <strong>{{ modelValue }}</strong> atendimento{{ modelValue > 1 ? 's' : '' }}, o dia trava como "Lotado".
        <span v-if="timesCount && modelValue >= timesCount" class="block text-amber-700">Você tem {{ timesCount }} horários — o limite só faz efeito se for menor que isso.</span>
      </p>
    </div>
    <p v-if="locked && modelValue !== null" class="mt-1 text-xs text-amber-700">
      Limite mantido do plano anterior e continua valendo. Para alterar, faça upgrade — ou desligue.
    </p>
    <p v-else-if="locked" class="mt-1 text-xs text-gray-500">Trave a data ao atingir X atendimentos. Disponível a partir do plano Essencial.</p>
    <p v-else-if="modelValue === null" class="mt-1 text-xs text-gray-500">Sem limite: todos os horários livres podem ser agendados.</p>
  </div>
</template>
