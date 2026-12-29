<script setup lang="ts">
/**
 * CalendarSyncSettings — card de configurações (Tailwind UI · Application UI / Settings).
 * Opção A (MVP): link iCal SECRETO do Google Agenda / Outlook / iCloud (somente leitura).
 * Opção B: OAuth Google Calendar API (PKCE; troca de código e tokens só no servidor).
 *
 * Por que o fetch do iCal NÃO acontece aqui: calendar.google.com não envia CORS e o link é uma credencial.
 * O backend (Edge Function) busca o .ics, revalida host/redirect/tamanho e devolve só intervalos ocupados.
 */
import { computed, ref } from 'vue'
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/vue'
import { ChevronDownIcon, LinkIcon, ShieldExclamationIcon, EyeIcon, EyeSlashIcon, CheckBadgeIcon } from '@heroicons/vue/20/solid'
import { useProfileStore } from '@/stores/profileStore'
import { maskSecretUrl } from '@/utils/sanitizer'
import { buildGoogleAuthUrl, isGoogleOAuthConfigured } from '@/utils/oauth'

const store = useProfileStore()
const sync = computed(() => store.profile.calendarSync)

const urlInput = ref('')
const reveal = ref(false)
const error = ref<string | null>(null)
const saving = ref(false)
const oauthReady = isGoogleOAuthConfigured()

const providerLabel = { none: '—', google: 'Google Agenda', outlook: 'Outlook', icloud: 'iCloud' } as const

async function save() {
  error.value = null
  saving.value = true
  const r = await store.connectIcal(urlInput.value)
  saving.value = false
  if (!r.ok) {
    error.value = r.error.icalUrl ?? r.error._form ?? 'Link inválido.'
    return
  }
  urlInput.value = '' // não manter o segredo no DOM
  reveal.value = false
}

async function startOAuth() {
  if (!oauthReady) return
  const url = await buildGoogleAuthUrl()
  // Destino fixo e conhecido — não é open redirect
  if (new URL(url).origin === 'https://accounts.google.com') window.location.assign(url)
}
</script>

<template>
  <div class="space-y-6">
    <!-- iCal -->
    <div class="rounded-xl bg-white p-4 shadow-xs ring-1 ring-gray-900/5 sm:p-6">
      <div class="flex items-start gap-x-3">
        <LinkIcon class="mt-0.5 size-5 shrink-0 text-rose-600" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <h3 class="text-sm font-semibold text-gray-900">Bloquear horários da minha agenda pessoal</h3>
          <p class="mt-1 text-sm text-gray-600">
            Cole o link iCal secreto. Seus compromissos pessoais viram horários ocupados — clientes não veem os títulos.
          </p>
        </div>
      </div>

      <div v-if="sync.icalUrl" class="mt-4 flex items-center justify-between gap-x-3 rounded-lg bg-emerald-50 p-3">
        <div class="min-w-0">
          <p class="flex items-center gap-x-1 text-sm font-medium text-emerald-800">
            <CheckBadgeIcon class="size-4" aria-hidden="true" /> Conectado · {{ providerLabel[sync.provider] }}
          </p>
          <p class="truncate font-mono text-xs text-emerald-700">{{ maskSecretUrl(sync.icalUrl) }}</p>
        </div>
        <button type="button" class="shrink-0 text-sm font-semibold text-red-600 hover:text-red-500" @click="store.disconnectIcal()">Remover</button>
      </div>

      <div v-else-if="!store.limits.calendarSync" class="mt-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-600">
        Disponível a partir do plano <strong>Essencial</strong>. Veja a aba "Plano".
      </div>

      <form v-else class="mt-4" novalidate @submit.prevent="save">
        <label for="ical-url" class="block text-sm/6 font-medium text-gray-900">Endereço secreto no formato iCal</label>
        <div class="mt-2 flex gap-x-2">
          <div class="relative flex-1">
            <input
              id="ical-url"
              v-model="urlInput"
              :type="reveal ? 'url' : 'password'"
              autocomplete="off"
              spellcheck="false"
              inputmode="url"
              maxlength="2048"
              placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
              class="block w-full rounded-md bg-white py-2 pr-10 pl-3 text-sm text-gray-900 outline-1 -outline-offset-1 outline-gray-300 placeholder:text-gray-400 focus:outline-2 focus:outline-rose-600"
              :aria-invalid="error ? 'true' : 'false'"
              aria-describedby="ical-help"
            />
            <button type="button" class="absolute inset-y-0 right-0 px-3 text-gray-400 hover:text-gray-600" @click="reveal = !reveal">
              <span class="sr-only">{{ reveal ? 'Ocultar' : 'Mostrar' }} link</span>
              <component :is="reveal ? EyeSlashIcon : EyeIcon" class="size-4" aria-hidden="true" />
            </button>
          </div>
          <button type="submit" :disabled="saving || !urlInput" class="rounded-md bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50">
            Conectar
          </button>
        </div>
        <p v-if="error" class="mt-2 text-sm text-red-600" role="alert">{{ error }}</p>
        <p id="ical-help" class="mt-2 flex items-start gap-x-1 text-xs text-gray-500">
          <ShieldExclamationIcon class="size-4 shrink-0 text-amber-500" aria-hidden="true" />
          Esse link funciona como uma senha. Aceitamos apenas Google, Outlook e iCloud via https.
        </p>
      </form>

      <Disclosure v-slot="{ open }" as="div" class="mt-4 border-t border-gray-100 pt-3">
        <DisclosureButton class="flex w-full items-center justify-between text-sm font-medium text-gray-700">
          Como encontrar o link no Google Agenda
          <ChevronDownIcon class="size-5 text-gray-400 transition" :class="open ? 'rotate-180' : ''" aria-hidden="true" />
        </DisclosureButton>
        <DisclosurePanel as="ol" class="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-600">
          <li>No computador, abra calendar.google.com → ⚙️ Configurações.</li>
          <li>Em "Configurações das minhas agendas", clique na sua agenda.</li>
          <li>Role até "Integrar agenda" e copie o "Endereço secreto no formato iCal".</li>
          <li>Se um dia vazar, clique em "Redefinir" lá para invalidar o link antigo.</li>
        </DisclosurePanel>
      </Disclosure>
    </div>

    <!-- OAuth -->
    <div class="rounded-xl bg-white p-4 shadow-xs ring-1 ring-gray-900/5 sm:p-6">
      <h3 class="text-sm font-semibold text-gray-900">Sincronização completa com Google Agenda</h3>
      <p class="mt-1 text-sm text-gray-600">Lê apenas livre/ocupado e cria eventos dos agendamentos na sua agenda.</p>
      <button
        type="button"
        :disabled="!oauthReady || sync.oauthConnected || !store.limits.googleOAuth"
        class="mt-4 inline-flex items-center gap-x-2 rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-xs ring-1 ring-gray-300 ring-inset hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        @click="startOAuth"
      >
        {{ sync.oauthConnected ? 'Conectado ao Google' : 'Conectar com Google' }}
      </button>
      <p v-if="!store.limits.googleOAuth" class="mt-2 text-xs text-gray-500">Exclusivo do plano Pro.</p>
      <p v-else-if="!oauthReady" class="mt-2 text-xs text-gray-500">Em breve — requer backend para troca segura de tokens.</p>
    </div>
  </div>
</template>
