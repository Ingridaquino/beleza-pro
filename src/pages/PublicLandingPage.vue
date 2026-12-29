<script setup lang="ts">
import { ref } from 'vue'
import { Dialog, DialogPanel, DialogTitle, TransitionRoot, TransitionChild } from '@headlessui/vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { useProfileStore } from '@/stores/profileStore'
import PromoBanner from '@/components/landing/PromoBanner.vue'
import ProfileHeader from '@/components/landing/ProfileHeader.vue'
import ServiceList from '@/components/landing/ServiceList.vue'
import PortfolioGallery from '@/components/landing/PortfolioGallery.vue'
import FloatingWhatsAppCta from '@/components/landing/FloatingWhatsAppCta.vue'
import BookingSlotPicker from '@/components/calendar/BookingSlotPicker.vue'

const store = useProfileStore()

const bookingOpen = ref(false)
const bookingServiceId = ref<string | null>(null)
/** Chave para remontar o picker do zero a cada abertura (zera honeypot/timer). */
const bookingKey = ref(0)

function openBooking(serviceId: string | null = null) {
  bookingServiceId.value = serviceId
  bookingKey.value++
  bookingOpen.value = true
}
</script>

<template>
  <div class="min-h-dvh bg-gray-50 pb-28 sm:pb-12">
    <PromoBanner v-if="store.activePromo" :key="store.activePromo.id" :promo="store.activePromo" @book="openBooking" />

    <ProfileHeader :profile="store.profile" />

    <div class="mt-8 space-y-10">
      <ServiceList :services="store.profile.services" :promo="store.activePromo" @book="openBooking" />
      <PortfolioGallery :items="store.profile.portfolio" />
    </div>

    <div class="mx-auto mt-10 hidden max-w-2xl px-6 sm:block">
      <button
        type="button"
        class="w-full rounded-full bg-rose-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-rose-500"
        @click="openBooking()"
      >
        Ver horários disponíveis
      </button>
    </div>

    <FloatingWhatsAppCta :phone="store.profile.whatsapp" :professional-name="store.profile.displayName" @book="openBooking()" />

    <!-- Bottom sheet no mobile / modal centralizado no desktop -->
    <TransitionRoot :show="bookingOpen" as="template">
      <Dialog class="relative z-50" @close="bookingOpen = false">
        <TransitionChild as="template" enter="ease-out duration-200" enter-from="opacity-0" enter-to="opacity-100" leave="ease-in duration-150" leave-from="opacity-100" leave-to="opacity-0">
          <div class="fixed inset-0 bg-gray-900/50" aria-hidden="true" />
        </TransitionChild>

        <div class="fixed inset-0 overflow-y-auto">
          <div class="flex min-h-full items-end justify-center sm:items-center sm:p-4">
            <TransitionChild
              as="template"
              enter="ease-out duration-250"
              enter-from="translate-y-full sm:translate-y-0 sm:opacity-0 sm:scale-95"
              enter-to="translate-y-0 sm:opacity-100 sm:scale-100"
              leave="ease-in duration-150"
              leave-from="translate-y-0 sm:opacity-100"
              leave-to="translate-y-full sm:translate-y-0 sm:opacity-0"
            >
              <DialogPanel class="pb-safe relative w-full overflow-hidden rounded-t-2xl bg-white px-4 pt-5 shadow-xl sm:max-w-md sm:rounded-2xl sm:p-6">
                <div class="mb-4 flex items-center justify-between">
                  <DialogTitle class="text-base font-semibold text-gray-900">Agendar com {{ store.profile.displayName }}</DialogTitle>
                  <button type="button" class="-m-2 rounded-full p-2 text-gray-400 hover:text-gray-600" @click="bookingOpen = false">
                    <span class="sr-only">Fechar</span><XMarkIcon class="size-6" aria-hidden="true" />
                  </button>
                </div>
                <BookingSlotPicker :key="bookingKey" :initial-service-id="bookingServiceId" @close="bookingOpen = false" />
              </DialogPanel>
            </TransitionChild>
          </div>
        </div>
      </Dialog>
    </TransitionRoot>
  </div>
</template>
