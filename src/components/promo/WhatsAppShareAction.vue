<script setup lang="ts">
/**
 * WhatsAppShareAction — "1 toque" para o Status:
 *  1. Captura o nó 9:16 em PNG (html-to-image, pixelRatio 3 → 1080×1920).
 *  2. Copia a legenda para a área de transferência (o WhatsApp descarta `text` ao compartilhar arquivo em alguns Androids).
 *  3. Web Share API Level 2 com arquivo → usuária escolhe WhatsApp → "Meu status".
 *  4. Fallback (desktop / iOS antigo): download do PNG + legenda copiada.
 */
import { computed, ref } from 'vue'
import { toBlob } from 'html-to-image'
import { ShareIcon, ArrowDownTrayIcon, ClipboardDocumentIcon, CheckIcon } from '@heroicons/vue/24/outline'
import { safeFileName, sanitizeText } from '@/utils/sanitizer'

const props = defineProps<{ target: HTMLElement | null; caption: string; fileBaseName: string }>()

type State = 'idle' | 'rendering' | 'shared' | 'downloaded' | 'error'
const state = ref<State>('idle')
const message = ref<string | null>(null)
const copied = ref(false)

const safeCaption = computed(() => sanitizeText(props.caption, { maxLength: 700, multiline: true }))
const canShareFiles = computed(
  () => typeof navigator !== 'undefined' && 'canShare' in navigator && typeof navigator.canShare === 'function',
)

async function renderPng(): Promise<File> {
  if (!props.target) throw new Error('no-target')
  const blob = await toBlob(props.target, {
    pixelRatio: 3,
    cacheBust: false,
    skipFonts: true, // fontes do sistema; evita fetch/inline de @font-face
    backgroundColor: '#be123c',
  })
  if (!blob || blob.type !== 'image/png') throw new Error('render-failed')
  return new File([blob], safeFileName(props.fileBaseName, 'png'), { type: 'image/png', lastModified: Date.now() })
}

async function copyCaption(): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(safeCaption.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2500)
    return true
  } catch {
    return false
  }
}

function download(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

async function share() {
  state.value = 'rendering'
  message.value = null
  try {
    const file = await renderPng()
    await copyCaption()

    if (canShareFiles.value && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: safeCaption.value, title: props.fileBaseName })
        state.value = 'shared'
        message.value = 'No WhatsApp, escolha "Meu status". A legenda já está copiada — é só colar.'
        return
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') {
          state.value = 'idle'
          return
        }
        // NotAllowedError (gesto expirou durante a renderização) → cai no fallback
      }
    }
    download(file)
    state.value = 'downloaded'
    message.value = 'Imagem salva. Abra o WhatsApp → Status → selecione a imagem e cole a legenda.'
  } catch {
    state.value = 'error'
    message.value = 'Não foi possível gerar a imagem. Tente novamente.'
  }
}
</script>

<template>
  <div class="space-y-3">
    <button
      type="button"
      :disabled="state === 'rendering' || !target"
      class="flex w-full items-center justify-center gap-x-2 rounded-full bg-emerald-500 px-5 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-emerald-400 disabled:opacity-60"
      @click="share"
    >
      <ShareIcon v-if="state !== 'rendering'" class="size-5" aria-hidden="true" />
      <svg v-else class="size-5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-opacity=".25" stroke-width="4" />
        <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" stroke-width="4" />
      </svg>
      {{ state === 'rendering' ? 'Gerando imagem…' : 'Postar no Status do WhatsApp' }}
    </button>

    <div class="flex gap-x-2">
      <button
        type="button"
        class="inline-flex flex-1 items-center justify-center gap-x-1.5 rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-xs ring-1 ring-gray-300 ring-inset hover:bg-gray-50"
        @click="copyCaption"
      >
        <component :is="copied ? CheckIcon : ClipboardDocumentIcon" class="size-4" aria-hidden="true" />
        {{ copied ? 'Copiada!' : 'Copiar legenda' }}
      </button>
      <button
        type="button"
        :disabled="!target"
        class="inline-flex flex-1 items-center justify-center gap-x-1.5 rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-xs ring-1 ring-gray-300 ring-inset hover:bg-gray-50"
        @click="renderPng().then(download).catch(() => { state = 'error'; message = 'Falha ao gerar a imagem.' })"
      >
        <ArrowDownTrayIcon class="size-4" aria-hidden="true" /> Baixar PNG
      </button>
    </div>

    <p v-if="message" class="text-sm" :class="state === 'error' ? 'text-red-600' : 'text-gray-600'" role="status">{{ message }}</p>
  </div>
</template>
