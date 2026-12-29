<script setup lang="ts">
/**
 * Tela inicial do MVP com as duas entradas.
 * No produto final, a cliente nunca passa por aqui: ela chega direto pelo link da profissional.
 */
import { CalendarDaysIcon, SparklesIcon, ArrowRightIcon } from '@heroicons/vue/24/outline'
import { goClient, goPro } from '@/router'
import { DEMO_SLUG, useAuthStore } from '@/stores/authStore'

const auth = useAuthStore()
</script>

<template>
  <div class="min-h-dvh bg-gradient-to-b from-rose-600 via-rose-600 to-fuchsia-700 px-4 pt-10 pb-12 text-white sm:px-6">
    <div class="mx-auto max-w-3xl">
      <p class="text-sm font-bold tracking-tight">Beleza Pro</p>
      <h1 class="mt-6 text-3xl leading-tight font-bold tracking-tight sm:text-4xl">Agenda e divulgação para profissionais da beleza</h1>
      <p class="mt-3 max-w-xl text-base text-rose-100">Escolha como você quer entrar.</p>

      <div class="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <!-- CLIENTE -->
        <button
          type="button"
          class="group flex flex-col rounded-2xl bg-white p-6 text-left text-gray-900 shadow-lg ring-1 ring-black/5 transition hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          @click="goClient(DEMO_SLUG)"
        >
          <span class="flex size-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <CalendarDaysIcon class="size-7" aria-hidden="true" />
          </span>
          <span class="mt-4 text-lg font-semibold">Sou cliente</span>
          <span class="mt-1 text-sm text-gray-600">Quero ver os serviços e marcar um horário. Não precisa de conta.</span>
          <span class="mt-5 inline-flex items-center gap-x-1 text-sm font-semibold text-rose-600">
            Abrir página de exemplo <ArrowRightIcon class="size-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </button>

        <!-- PROFISSIONAL -->
        <div class="flex flex-col rounded-2xl bg-gray-900 p-6 text-white shadow-lg ring-1 ring-white/10">
          <span class="flex size-12 items-center justify-center rounded-xl bg-white/10 text-amber-300">
            <SparklesIcon class="size-7" aria-hidden="true" />
          </span>
          <span class="mt-4 text-lg font-semibold">Sou profissional</span>
          <span class="mt-1 text-sm text-gray-300">Monte sua página, receba agendamentos e divulgue promoções no Status do WhatsApp.</span>
          <div class="mt-5 flex flex-wrap gap-2">
            <template v-if="auth.isLoggedIn">
              <button type="button" class="rounded-md bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-400" @click="goPro('dashboard')">
                Ir para meu painel
              </button>
            </template>
            <template v-else>
              <button type="button" class="rounded-md bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-400" @click="goPro('signup')">
                Criar conta grátis
              </button>
              <button type="button" class="rounded-md px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/30 hover:bg-white/10" @click="goPro('login')">
                Já tenho conta
              </button>
            </template>
          </div>
        </div>
      </div>

      <p class="mt-8 text-xs text-rose-100">
        Na versão final, a cliente entra direto pelo link que a profissional divulga (ex.: belezapro.app/camila-rocha-nails) e nunca vê esta tela.
      </p>
    </div>
  </div>
</template>
