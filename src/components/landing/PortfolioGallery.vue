<script setup lang="ts">
import { computed, ref } from 'vue'
import { TabGroup, TabList, Tab, Dialog, DialogPanel, DialogTitle, TransitionRoot, TransitionChild } from '@headlessui/vue'
import { XMarkIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/vue/24/outline'
import type { PortfolioItem } from '@/types'
import { PLACEHOLDER_GRADIENT } from '@/utils/theme'

const props = defineProps<{ items: PortfolioItem[] }>()

const tabs = computed(() => ['Todos', ...new Set(props.items.map((i) => i.category))])
const selectedTab = ref(0)
const filtered = computed(() => {
  const cat = tabs.value[selectedTab.value]
  return !cat || cat === 'Todos' ? props.items : props.items.filter((i) => i.category === cat)
})

const lightboxIndex = ref<number | null>(null)
const current = computed(() => (lightboxIndex.value === null ? null : (filtered.value[lightboxIndex.value] ?? null)))
function step(delta: number) {
  if (lightboxIndex.value === null) return
  const n = filtered.value.length
  lightboxIndex.value = (lightboxIndex.value + delta + n) % n
}
</script>

<template>
  <section aria-labelledby="portfolio-title" class="mx-auto max-w-2xl px-4 sm:px-6">
    <h2 id="portfolio-title" class="text-lg font-semibold text-gray-900">Portfólio</h2>

    <TabGroup :selected-index="selectedTab" @change="(i: number) => (selectedTab = i)">
      <TabList class="mt-3 flex gap-x-2 overflow-x-auto pb-1">
        <Tab v-for="tab in tabs" :key="tab" v-slot="{ selected }" as="template">
          <button
            class="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            :class="selected ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50'"
          >
            {{ tab }}
          </button>
        </Tab>
      </TabList>
    </TabGroup>

    <ul role="list" class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
      <li v-for="(item, idx) in filtered" :key="item.id">
        <button
          type="button"
          class="group relative block aspect-[4/5] w-full overflow-hidden rounded-xl bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
          @click="lightboxIndex = idx"
        >
          <img v-if="item.image" :src="item.image" :alt="item.title" loading="lazy" class="size-full object-cover transition group-hover:scale-105" />
          <div v-else class="size-full bg-gradient-to-br" :class="PLACEHOLDER_GRADIENT[item.placeholder]" />
          <span class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-2 text-left text-xs font-medium text-white">
            {{ item.title }}
          </span>
        </button>
      </li>
    </ul>

    <!-- Lightbox (Headless UI Dialog: focus trap, Esc, scroll lock, aria-modal) -->
    <TransitionRoot :show="current !== null" as="template">
      <Dialog class="relative z-50" @close="lightboxIndex = null">
        <TransitionChild as="template" enter="duration-200 ease-out" enter-from="opacity-0" enter-to="opacity-100" leave="duration-150 ease-in" leave-from="opacity-100" leave-to="opacity-0">
          <div class="fixed inset-0 bg-black/90" aria-hidden="true" />
        </TransitionChild>
        <div class="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel v-if="current" class="relative w-full max-w-md">
            <DialogTitle class="sr-only">{{ current.title }}</DialogTitle>
            <div class="aspect-[4/5] overflow-hidden rounded-xl">
              <img v-if="current.image" :src="current.image" :alt="current.title" class="size-full object-cover" />
              <div v-else class="size-full bg-gradient-to-br" :class="PLACEHOLDER_GRADIENT[current.placeholder]" />
            </div>
            <p class="mt-3 text-center text-sm font-medium text-white">{{ current.title }} · {{ current.category }}</p>
            <button type="button" class="absolute -top-12 right-0 rounded-full p-2 text-white hover:bg-white/10" @click="lightboxIndex = null">
              <span class="sr-only">Fechar</span><XMarkIcon class="size-6" aria-hidden="true" />
            </button>
            <div v-if="filtered.length > 1" class="mt-4 flex justify-between">
              <button type="button" class="rounded-full p-2 text-white hover:bg-white/10" @click="step(-1)">
                <span class="sr-only">Anterior</span><ChevronLeftIcon class="size-6" aria-hidden="true" />
              </button>
              <button type="button" class="rounded-full p-2 text-white hover:bg-white/10" @click="step(1)">
                <span class="sr-only">Próxima</span><ChevronRightIcon class="size-6" aria-hidden="true" />
              </button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>
    </TransitionRoot>
  </section>
</template>
