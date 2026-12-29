<script setup lang="ts">
/**
 * SecureImageUploader — dropzone (padrão Tailwind UI "Forms / file upload") com:
 * magic bytes, limite de 5 MB, bloqueio de decompression bomb, remoção de EXIF/GPS via canvas,
 * redimensionamento e preview. Emite SOMENTE a dataURL já higienizada.
 */
import { computed, ref } from 'vue'
import { PhotoIcon, TrashIcon, ShieldCheckIcon } from '@heroicons/vue/24/outline'
import { ExclamationCircleIcon } from '@heroicons/vue/20/solid'
import { processImageSecurely, type ProcessImageOptions } from '@/utils/imageSecurity'

const props = withDefaults(
  defineProps<{
    modelValue: string | null
    label: string
    hint?: string
    maxDimension?: number
    aspectRatio?: number
    /** 'square' para avatar, 'wide' para capa, 'portrait' para portfólio */
    shape?: 'square' | 'wide' | 'portrait'
  }>(),
  { hint: 'JPG, PNG ou WEBP até 5 MB', maxDimension: 1600, shape: 'wide' },
)
const emit = defineEmits<{ 'update:modelValue': [value: string | null]; processed: [info: { bytes: number; width: number; height: number }] }>()

const inputId = `uploader-${crypto.randomUUID()}`
const fileInput = ref<HTMLInputElement | null>(null)
const busy = ref(false)
const error = ref<string | null>(null)
const dragging = ref(false)
const lastInfo = ref<string | null>(null)

const previewClass = computed(
  () =>
    ({
      square: 'aspect-square w-32 rounded-full',
      wide: 'aspect-[16/7] w-full rounded-lg',
      portrait: 'aspect-[4/5] w-40 rounded-lg',
    })[props.shape],
)

async function handleFiles(files: FileList | null | undefined) {
  error.value = null
  const file = files?.[0]
  if (!file) return
  if (files && files.length > 1) {
    error.value = 'Envie uma imagem por vez.'
    return
  }
  busy.value = true
  try {
    const opts: ProcessImageOptions = { maxDimension: props.maxDimension }
    if (props.aspectRatio) opts.aspectRatio = props.aspectRatio
    const result = await processImageSecurely(file, opts)
    if (!result.ok) {
      error.value = result.error
      return
    }
    const { dataUrl, bytes, width, height } = result.value
    lastInfo.value = `${width}×${height}px · ${(bytes / 1024).toFixed(0)} KB · metadados removidos`
    emit('update:modelValue', dataUrl)
    emit('processed', { bytes, width, height })
  } finally {
    busy.value = false
    if (fileInput.value) fileInput.value.value = '' // permite reenviar o mesmo arquivo
  }
}

function onDrop(e: DragEvent) {
  dragging.value = false
  void handleFiles(e.dataTransfer?.files)
}

function clear() {
  emit('update:modelValue', null)
  lastInfo.value = null
  error.value = null
}
</script>

<template>
  <div>
    <span class="block text-sm/6 font-medium text-gray-900">{{ label }}</span>

    <div v-if="modelValue" class="mt-2 flex items-center gap-x-4">
      <img :src="modelValue" :alt="`Prévia: ${label}`" class="object-cover ring-1 ring-gray-900/10" :class="previewClass" />
      <div class="flex flex-col gap-2">
        <label
          :for="inputId"
          class="cursor-pointer rounded-md bg-white px-2.5 py-1.5 text-sm font-semibold text-gray-900 shadow-xs ring-1 ring-gray-300 ring-inset hover:bg-gray-50"
        >
          Trocar
        </label>
        <button
          type="button"
          class="inline-flex items-center gap-x-1 rounded-md px-2.5 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50"
          @click="clear"
        >
          <TrashIcon class="size-4" aria-hidden="true" /> Remover
        </button>
      </div>
    </div>

    <div
      v-else
      class="mt-2 flex justify-center rounded-lg border border-dashed px-6 py-8 transition"
      :class="dragging ? 'border-rose-500 bg-rose-50' : 'border-gray-900/25'"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <div class="text-center">
        <PhotoIcon class="mx-auto size-12 text-gray-300" aria-hidden="true" />
        <div class="mt-4 flex justify-center text-sm/6 text-gray-600">
          <label
            :for="inputId"
            class="relative cursor-pointer rounded-md bg-white font-semibold text-rose-600 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-rose-600 hover:text-rose-500"
          >
            <span>{{ busy ? 'Processando…' : 'Escolher foto' }}</span>
          </label>
          <p class="pl-1">ou arraste aqui</p>
        </div>
        <p class="text-xs/5 text-gray-600">{{ hint }}</p>
      </div>
    </div>

    <input
      :id="inputId"
      ref="fileInput"
      type="file"
      class="sr-only"
      accept="image/jpeg,image/png,image/webp"
      :disabled="busy"
      @change="handleFiles(($event.target as HTMLInputElement).files)"
    />

    <p v-if="error" class="mt-2 flex items-center gap-x-1 text-sm text-red-600" role="alert">
      <ExclamationCircleIcon class="size-4 shrink-0" aria-hidden="true" /> {{ error }}
    </p>
    <p v-else-if="lastInfo" class="mt-2 flex items-center gap-x-1 text-xs text-emerald-700">
      <ShieldCheckIcon class="size-4 shrink-0" aria-hidden="true" /> {{ lastInfo }}
    </p>
  </div>
</template>
