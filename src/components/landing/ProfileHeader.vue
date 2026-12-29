<script setup lang="ts">
import { computed } from 'vue'
import { MapPinIcon, ClockIcon, HomeIcon } from '@heroicons/vue/20/solid'
import type { Profile } from '@/types'
import { buildInstagramUrl } from '@/utils/sanitizer'
import { WEEKDAY_LABEL } from '@/utils/theme'

const props = defineProps<{ profile: Profile }>()

const instagramUrl = computed(() => (props.profile.instagram ? buildInstagramUrl(props.profile.instagram) : null))
const initials = computed(() =>
  props.profile.displayName
    .split(' ')
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join(''),
)
const todayHours = computed(() => {
  const today = new Date().getDay()
  const rule = props.profile.availability[today]
  if (rule?.enabled && rule.times.length) return `Hoje: ${rule.times[0]}–${rule.times[rule.times.length - 1]}`
  const next = [1, 2, 3, 4, 5, 6, 7].map((i) => props.profile.availability[(today + i) % 7]).find((d) => d?.enabled && d.times.length)
  return next ? `Fechado hoje · abre ${WEEKDAY_LABEL[next.weekday]?.toLowerCase()} ${next.times[0]}` : 'Agenda fechada'
})
</script>

<template>
  <header>
    <!-- Capa -->
    <div class="h-36 w-full overflow-hidden bg-gradient-to-br from-rose-200 via-pink-100 to-amber-100 sm:h-48">
      <img v-if="profile.cover" :src="profile.cover" alt="" class="size-full object-cover" />
    </div>

    <div class="mx-auto max-w-2xl px-4 sm:px-6">
      <div class="-mt-12 flex items-end gap-x-4 sm:-mt-16">
        <div class="size-24 shrink-0 overflow-hidden rounded-full bg-rose-100 ring-4 ring-white sm:size-32">
          <img v-if="profile.avatar" :src="profile.avatar" :alt="`Foto de ${profile.displayName}`" class="size-full object-cover" />
          <span v-else class="flex size-full items-center justify-center text-2xl font-bold text-rose-600">{{ initials }}</span>
        </div>
      </div>

      <div class="mt-3">
        <h1 class="text-2xl font-bold tracking-tight text-gray-900">{{ profile.displayName }}</h1>
        <p class="text-sm font-medium text-rose-600">{{ profile.profession }}</p>
        <!-- whitespace-pre-line preserva quebras de linha sem HTML cru -->
        <p class="mt-3 text-sm/6 whitespace-pre-line text-gray-600">{{ profile.bio }}</p>

        <div class="mt-4 flex flex-wrap gap-2">
          <span class="inline-flex items-center gap-x-1 rounded-md bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">
            <MapPinIcon class="size-3.5 text-gray-500" aria-hidden="true" />
            {{ profile.neighborhood ? `${profile.neighborhood}, ` : '' }}{{ profile.city }}
          </span>
          <span class="inline-flex items-center gap-x-1 rounded-md bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">
            <ClockIcon class="size-3.5 text-gray-500" aria-hidden="true" /> {{ todayHours }}
          </span>
          <span
            v-if="profile.attendsAtHome"
            class="inline-flex items-center gap-x-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700"
          >
            <HomeIcon class="size-3.5" aria-hidden="true" /> Atende a domicílio
          </span>
          <a
            v-if="instagramUrl"
            :href="instagramUrl"
            target="_blank"
            rel="noopener noreferrer nofollow"
            class="inline-flex items-center rounded-md bg-fuchsia-50 px-2 py-1 text-xs font-medium text-fuchsia-700 hover:bg-fuchsia-100"
          >
            @{{ profile.instagram }}
          </a>
        </div>
      </div>
    </div>
  </header>
</template>
