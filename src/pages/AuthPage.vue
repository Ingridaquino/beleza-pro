<script setup lang="ts">
/**
 * AuthPage — Cadastro e login (padrão Tailwind UI · "Sign-in and Registration / Simple").
 * Validação ao vivo com os mesmos schemas Zod do serviço; honeypot; senha com indicador de força.
 */
import { computed, reactive, ref, watch } from 'vue'
import { EyeIcon, EyeSlashIcon, CheckCircleIcon, XCircleIcon } from '@heroicons/vue/20/solid'
import { useAuthStore } from '@/stores/authStore'
import { goPro } from '@/router'
import { PROFESSION_LABEL, type Profession } from '@/types'
import { isValidSlug, slugify } from '@/utils/sanitizer'

const props = withDefaults(defineProps<{ initialMode?: 'signup' | 'login' }>(), { initialMode: 'signup' })
const emit = defineEmits<{ registered: []; loggedIn: [] }>()

const auth = useAuthStore()
const mode = ref<'signup' | 'login'>(props.initialMode)
const showPassword = ref(false)
const submitting = ref(false)
const errors = ref<Record<string, string>>({})

const form = reactive({
  displayName: '',
  email: '',
  password: '',
  profession: 'manicure' as Profession,
  whatsapp: '',
  city: '',
  slug: '',
  acceptTerms: false,
  website: '', // honeypot
})

// Endereço da página sugerido a partir do nome, até a pessoa editar manualmente
const slugTouched = ref(false)
watch(
  () => form.displayName,
  (name) => {
    if (!slugTouched.value) form.slug = slugify(name)
  },
)
// Some o erro do campo assim que a pessoa corrige
watch(
  () => ({ ...form }),
  (now, before) => {
    for (const k of Object.keys(now) as Array<keyof typeof form>) if (now[k] !== before[k]) delete errors.value[k]
  },
)

const slugState = computed<'empty' | 'invalid' | 'taken' | 'ok'>(() => {
  if (!form.slug) return 'empty'
  if (!isValidSlug(form.slug)) return 'invalid'
  return auth.isSlugTaken(form.slug) ? 'taken' : 'ok'
})

const passwordChecks = computed(() => [
  { ok: form.password.length >= 10, label: 'Pelo menos 10 caracteres' },
  { ok: /[a-zA-Z]/.test(form.password) && /\d/.test(form.password), label: 'Letras e números' },
  { ok: form.password.length >= 14 || /[^a-zA-Z0-9]/.test(form.password), label: 'Um símbolo ou 14+ caracteres' },
])
const strength = computed(() => passwordChecks.value.filter((c) => c.ok).length)
const strengthLabel = computed(() => ['Fraca', 'Fraca', 'Média', 'Forte'][strength.value])
const strengthColor = computed(() => ['bg-red-500', 'bg-red-500', 'bg-amber-500', 'bg-emerald-500'][strength.value])

async function submit() {
  submitting.value = true
  errors.value = {}
  const result =
    mode.value === 'signup'
      ? await auth.register({ ...form })
      : await auth.login({ email: form.email, password: form.password })
  submitting.value = false
  if (!result.ok) {
    errors.value = result.error
    return
  }
  form.password = '' // não manter a senha em memória reativa
  if (mode.value === 'signup') emit('registered')
  else emit('loggedIn')
}

function switchMode(next: 'signup' | 'login') {
  // Troca a rota (#entrar ↔ #cadastro) para o endereço refletir a tela
  goPro(next === 'login' ? 'login' : 'signup')
  mode.value = next
  errors.value = {}
}

const inputClass =
  'block w-full rounded-md bg-white px-3 py-2 text-base text-gray-900 outline-1 -outline-offset-1 outline-gray-300 placeholder:text-gray-400 focus:outline-2 focus:-outline-offset-2 focus:outline-rose-600 sm:text-sm/6'
const errClass = 'mt-1 text-sm text-red-600'
</script>

<template>
  <div class="flex min-h-[calc(100dvh-3rem)] flex-col justify-center px-4 py-10 sm:px-6">
    <div class="sm:mx-auto sm:w-full sm:max-w-md">
      <div class="mx-auto flex size-12 items-center justify-center rounded-2xl bg-rose-600 text-xl font-black text-white">B</div>
      <h1 class="mt-6 text-center text-2xl font-bold tracking-tight text-gray-900">
        {{ mode === 'signup' ? 'Crie sua página grátis' : 'Entre na sua conta' }}
      </h1>
      <p class="mt-2 text-center text-sm text-gray-600">
        {{ mode === 'signup' ? 'Já tem conta?' : 'Ainda não tem conta?' }}
        <button type="button" class="font-semibold text-rose-600 hover:text-rose-500" @click="switchMode(mode === 'signup' ? 'login' : 'signup')">
          {{ mode === 'signup' ? 'Entrar' : 'Cadastre-se grátis' }}
        </button>
      </p>
    </div>

    <div class="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
      <div class="bg-white px-5 py-8 shadow-sm ring-1 ring-gray-900/5 sm:rounded-xl sm:px-8">
        <form class="space-y-5" novalidate @submit.prevent="submit">
          <template v-if="mode === 'signup'">
            <div>
              <label for="su-name" class="block text-sm/6 font-medium text-gray-900">Seu nome profissional</label>
              <input id="su-name" v-model="form.displayName" type="text" autocomplete="name" maxlength="60" :class="inputClass" class="mt-1" placeholder="Ex.: Camila Rocha" />
              <p v-if="errors.displayName" :class="errClass">{{ errors.displayName }}</p>
            </div>

            <div>
              <label for="su-prof" class="block text-sm/6 font-medium text-gray-900">Área de atuação</label>
              <select id="su-prof" v-model="form.profession" :class="inputClass" class="mt-1">
                <option v-for="(label, key) in PROFESSION_LABEL" :key="key" :value="key">{{ label }}</option>
              </select>
              <p class="mt-1 text-xs text-gray-500">Já criamos alguns serviços de exemplo para você editar.</p>
            </div>
          </template>

          <div>
            <label for="su-email" class="block text-sm/6 font-medium text-gray-900">E-mail</label>
            <input id="su-email" v-model="form.email" type="email" autocomplete="email" inputmode="email" maxlength="254" :class="inputClass" class="mt-1" />
            <p v-if="errors.email" :class="errClass">{{ errors.email }}</p>
          </div>

          <div>
            <label for="su-pass" class="block text-sm/6 font-medium text-gray-900">Senha</label>
            <div class="relative mt-1">
              <input
                id="su-pass"
                v-model="form.password"
                :type="showPassword ? 'text' : 'password'"
                :autocomplete="mode === 'signup' ? 'new-password' : 'current-password'"
                maxlength="128"
                :class="inputClass"
                class="pr-10"
                aria-describedby="pass-help"
              />
              <button type="button" class="absolute inset-y-0 right-0 px-3 text-gray-400 hover:text-gray-600" @click="showPassword = !showPassword">
                <span class="sr-only">{{ showPassword ? 'Ocultar' : 'Mostrar' }} senha</span>
                <component :is="showPassword ? EyeSlashIcon : EyeIcon" class="size-5" aria-hidden="true" />
              </button>
            </div>
            <p v-if="errors.password" :class="errClass">{{ errors.password }}</p>
            <div v-if="mode === 'signup' && form.password" id="pass-help" class="mt-2">
              <div class="flex gap-1" aria-hidden="true">
                <span v-for="i in 3" :key="i" class="h-1 flex-1 rounded-full" :class="i <= strength ? strengthColor : 'bg-gray-200'" />
              </div>
              <p class="mt-1 text-xs font-medium text-gray-700">Força: {{ strengthLabel }}</p>
              <ul class="mt-1 space-y-0.5">
                <li v-for="c in passwordChecks" :key="c.label" class="flex items-center gap-x-1 text-xs" :class="c.ok ? 'text-emerald-700' : 'text-gray-500'">
                  <component :is="c.ok ? CheckCircleIcon : XCircleIcon" class="size-3.5" aria-hidden="true" /> {{ c.label }}
                </li>
              </ul>
            </div>
          </div>

          <template v-if="mode === 'signup'">
            <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label for="su-wa" class="block text-sm/6 font-medium text-gray-900">WhatsApp</label>
                <input id="su-wa" v-model="form.whatsapp" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="(11) 91234-5678" :class="inputClass" class="mt-1" />
                <p v-if="errors.whatsapp" :class="errClass">{{ errors.whatsapp }}</p>
              </div>
              <div>
                <label for="su-city" class="block text-sm/6 font-medium text-gray-900">Cidade</label>
                <input id="su-city" v-model="form.city" type="text" autocomplete="address-level2" maxlength="60" :class="inputClass" class="mt-1" />
                <p v-if="errors.city" :class="errClass">{{ errors.city }}</p>
              </div>
            </div>

            <div>
              <label for="su-slug" class="block text-sm/6 font-medium text-gray-900">Endereço da sua página</label>
              <div class="mt-1 flex rounded-md bg-white outline-1 -outline-offset-1 outline-gray-300 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-rose-600">
                <span class="flex shrink-0 items-center pl-3 text-sm text-gray-500 select-none">belezapro.app/</span>
                <input
                  id="su-slug"
                  v-model="form.slug"
                  type="text"
                  maxlength="48"
                  autocapitalize="off"
                  spellcheck="false"
                  class="block min-w-0 grow bg-transparent py-2 pr-3 pl-0.5 text-base text-gray-900 focus:outline-none sm:text-sm/6"
                  @input="slugTouched = true; form.slug = form.slug.toLowerCase()"
                />
              </div>
              <p v-if="errors.slug" :class="errClass">{{ errors.slug }}</p>
              <p v-else-if="slugState === 'taken'" :class="errClass">Esse endereço já está em uso.</p>
              <p v-else-if="slugState === 'invalid'" class="mt-1 text-xs text-gray-500">Use 3 a 48 letras minúsculas, números e hífens.</p>
              <p v-else-if="slugState === 'ok'" class="mt-1 text-xs text-emerald-700">Disponível ✓</p>
            </div>

            <!-- HONEYPOT -->
            <div class="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
              <label for="su-website">Website</label>
              <input id="su-website" v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off" />
            </div>

            <div class="flex gap-x-3">
              <input id="su-terms" v-model="form.acceptTerms" type="checkbox" class="mt-0.5 size-4 shrink-0 rounded border-gray-300 accent-rose-600" />
              <label for="su-terms" class="text-sm text-gray-600">
                Li e aceito os <span class="font-semibold text-gray-900">Termos de Uso</span> e a
                <span class="font-semibold text-gray-900">Política de Privacidade</span> (LGPD).
              </label>
            </div>
            <p v-if="errors.acceptTerms" :class="errClass">{{ errors.acceptTerms }}</p>
          </template>

          <p v-if="errors._form" class="rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errors._form }}</p>

          <button
            type="submit"
            :disabled="submitting"
            class="flex w-full justify-center rounded-md bg-rose-600 px-3 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-rose-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 disabled:opacity-60"
          >
            {{ submitting ? 'Aguarde…' : mode === 'signup' ? 'Criar conta e escolher plano' : 'Entrar' }}
          </button>
        </form>
      </div>
      <p class="mt-4 text-center text-xs text-gray-500">Modo demonstração: a conta fica salva só neste navegador.</p>
    </div>
  </div>
</template>
