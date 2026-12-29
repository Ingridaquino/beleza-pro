<script setup lang="ts">
/**
 * Duas visões separadas (ver src/router.ts):
 *  - CLIENTE: página pública da profissional + agenda. Nada de menu do app ou de conta.
 *  - PROFISSIONAL: entrar / cadastro / planos / painel, com cabeçalho próprio.
 * Cada rota decide qual perfil carregar — a cliente vê a conta do link, a profissional vê a própria.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowLeftIcon, EyeIcon } from '@heroicons/vue/20/solid'
import { useProfileStore } from '@/stores/profileStore'
import { useAuthStore } from '@/stores/authStore'
import { goHome, goPro, useRoute } from '@/router'
import HomePage from '@/pages/HomePage.vue'
import PublicLandingPage from '@/pages/PublicLandingPage.vue'
import DashboardPage from '@/pages/DashboardPage.vue'
import AuthPage from '@/pages/AuthPage.vue'
import PlanPage from '@/pages/PlanPage.vue'

const store = useProfileStore()
const auth = useAuthStore()
const route = useRoute()
const ready = ref(false)
const clientNotFound = ref(false)

/** A profissional logada está vendo a própria página como cliente? */
const isOwnPreview = computed(() => route.value.view === 'client' && auth.isLoggedIn && store.ownerId === auth.userId)

async function resolve() {
  const r = route.value
  clientNotFound.value = false

  if (r.view === 'client') {
    const owner = auth.ownerIdForSlug(r.slug)
    if (!owner) {
      clientNotFound.value = true
      return
    }
    await store.loadOwner(owner)
    return
  }

  if (r.view === 'pro') {
    // Guard: planos e painel exigem conta
    if ((r.name === 'dashboard' || r.name === 'plans') && !auth.isLoggedIn) return goPro('login')
    // Já logada não precisa ver entrar/cadastro
    if ((r.name === 'login' || r.name === 'signup') && auth.isLoggedIn) return goPro('dashboard')
    if (auth.userId) await store.loadOwner(auth.userId)
  }
}

onMounted(async () => {
  auth.restore()
  await resolve()
  ready.value = true
})
watch(route, resolve)
onBeforeUnmount(() => store.dispose())

function afterLogout() {
  goHome()
}
</script>

<template>
  <div v-if="ready">
    <!-- ============================ INÍCIO ============================ -->
    <HomePage v-if="route.view === 'home'" />

    <!-- ============================ CLIENTE ============================ -->
    <template v-else-if="route.view === 'client'">
      <div v-if="clientNotFound" class="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <p class="text-sm font-semibold text-rose-600">Página não encontrada</p>
        <h1 class="mt-2 text-2xl font-bold text-gray-900">Esse endereço não existe</h1>
        <p class="mt-2 text-sm text-gray-600">Confira o link que a profissional enviou.</p>
      </div>

      <template v-else>
        <!-- Só a dona da página vê esta barra -->
        <div v-if="isOwnPreview" class="sticky top-0 z-40 flex items-center justify-between gap-x-3 bg-gray-900 px-4 py-2 text-xs text-white">
          <span class="flex items-center gap-x-1.5"><EyeIcon class="size-4 text-amber-300" aria-hidden="true" /> Você está vendo sua página como a cliente vê</span>
          <button type="button" class="shrink-0 rounded-md bg-white/10 px-2.5 py-1 font-semibold hover:bg-white/20" @click="goPro('dashboard')">Voltar ao painel</button>
        </div>
        <div v-else-if="store.isDemo" class="bg-gray-900 px-4 py-1.5 text-center text-xs text-gray-200">Página de exemplo</div>

        <PublicLandingPage :key="store.ownerId" />

        <footer class="mx-auto max-w-2xl px-4 pt-2 pb-32 text-center text-xs text-gray-400 sm:pb-10">
          Agendamento online por <span class="font-semibold text-gray-500">Beleza Pro</span>
        </footer>
      </template>
    </template>

    <!-- ========================== PROFISSIONAL ========================== -->
    <template v-else-if="route.view === 'pro'">
      <header class="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-gray-200 bg-white/90 px-4 backdrop-blur">
        <button type="button" class="text-sm font-bold text-rose-600" @click="auth.isLoggedIn ? goPro('dashboard') : goHome()">Beleza Pro</button>
        <span v-if="auth.isLoggedIn" class="text-xs font-medium text-gray-500">Área da profissional</span>
        <button v-else-if="!auth.isLoggedIn" type="button" class="inline-flex items-center gap-x-1 text-xs font-semibold text-gray-600 hover:text-gray-900" @click="goHome()">
          <ArrowLeftIcon class="size-4" aria-hidden="true" /> Início
        </button>
      </header>

      <AuthPage
        v-if="route.name === 'login' || route.name === 'signup'"
        :key="route.name"
        :initial-mode="route.name === 'login' ? 'login' : 'signup'"
        @registered="goPro('plans')"
        @logged-in="goPro('dashboard')"
      />
      <PlanPage v-else-if="route.name === 'plans' && auth.isLoggedIn" @done="goPro('dashboard')" />
      <DashboardPage v-else-if="route.name === 'dashboard' && auth.isLoggedIn" :key="store.ownerId" @logged-out="afterLogout" />
    </template>

    <!-- ============================ 404 ============================ -->
    <div v-else class="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <h1 class="text-2xl font-bold text-gray-900">Página não encontrada</h1>
      <button type="button" class="mt-4 text-sm font-semibold text-rose-600" @click="goHome()">Ir para o início</button>
    </div>
  </div>
</template>
