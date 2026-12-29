<script setup lang="ts">
import { computed, ref } from 'vue'
import { TabGroup, TabList, Tab, TabPanels, TabPanel } from '@headlessui/vue'
import { useProfileStore } from '@/stores/profileStore'
import SecureImageUploader from '@/components/common/SecureImageUploader.vue'
import CountdownBadge from '@/components/common/CountdownBadge.vue'
import PromoForm from '@/components/promo/PromoForm.vue'
import PromoStoryCanvas from '@/components/promo/PromoStoryCanvas.vue'
import WhatsAppShareAction from '@/components/promo/WhatsAppShareAction.vue'
import AvailabilityEditor from '@/components/calendar/AvailabilityEditor.vue'
import CalendarSyncSettings from '@/components/calendar/CalendarSyncSettings.vue'
import SpecificDaysEditor from '@/components/calendar/SpecificDaysEditor.vue'
import PlanSelector from '@/components/billing/PlanSelector.vue'
import PlanUsageCard from '@/components/billing/PlanUsageCard.vue'
import { useAuthStore } from '@/stores/authStore'
import { formatBRL, buildWhatsAppUrl } from '@/utils/whatsapp'
import { formatPhoneBR } from '@/utils/sanitizer'
import { goClient, goHome } from '@/router'
import { EyeIcon, ClipboardDocumentIcon, CheckIcon } from '@heroicons/vue/20/solid'

const store = useProfileStore()
const auth = useAuthStore()
const emit = defineEmits<{ loggedOut: [] }>()
const tabs = ['Promoção', 'Agenda', 'Perfil', 'Plano'] as const

/** Link que a profissional divulga (em produção: domínio próprio do app). */
const publicLink = computed(() => `${import.meta.env.VITE_PUBLIC_APP_DOMAIN ?? 'belezapro.app'}/${store.profile.slug}`)
const linkCopied = ref(false)
async function copyLink() {
  try {
    await navigator.clipboard.writeText(`https://${publicLink.value}`)
    linkCopied.value = true
    setTimeout(() => (linkCopied.value = false), 2000)
  } catch {
    /* navegador recusou: o link continua visível para copiar à mão */
  }
}

async function logout() {
  // Sai da área da profissional ANTES de encerrar a sessão (o painel é desmontado ao deslogar)
  goHome()
  emit('loggedOut')
  await auth.logout()
}

const story = ref<InstanceType<typeof PromoStoryCanvas> | null>(null)
const storyEl = computed(() => story.value?.root ?? null)

const caption = computed(() => {
  const p = store.activePromo
  if (!p) return ''
  const svc = p.serviceId ? store.serviceById(p.serviceId) : null
  const price = svc && p.promoPriceCents !== null ? ` por ${formatBRL(p.promoPriceCents)}` : ''
  return `⚡ ${p.title}${price}\n${p.description}\nResponda este status ou chame no WhatsApp para garantir seu horário! 💅`
})

// Portfólio
const newPhoto = ref<string | null>(null)
const newTitle = ref('')
const newCategory = ref('Gel')
const portfolioError = ref<string | null>(null)
async function addPhoto() {
  if (!newPhoto.value) return
  const r = await store.addPortfolioItem({ title: newTitle.value || 'Trabalho recente', category: newCategory.value, image: newPhoto.value })
  if (!r.ok) {
    portfolioError.value = Object.values(r.error)[0] ?? 'Erro ao salvar.'
    return
  }
  portfolioError.value = null
  newPhoto.value = null
  newTitle.value = ''
}

const dtFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <div class="mx-auto max-w-2xl px-4 py-6 sm:px-6">
    <p v-if="store.status === 'recovered'" class="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-800" role="alert">
      Encontramos dados locais inválidos e restauramos o perfil padrão. O conteúdo anterior foi isolado.
    </p>
    <p v-if="store.persistError" class="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">{{ store.persistError }}</p>

    <div class="mb-4 flex items-center justify-between">
      <div>
        <p class="text-xs text-gray-500">Olá,</p>
        <p class="text-base font-semibold text-gray-900">{{ store.profile.displayName }}</p>
      </div>
      <div class="flex items-center gap-x-2">
        <span class="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">{{ store.plan.name }}</span>
        <button type="button" class="text-sm font-semibold text-gray-600 hover:text-gray-900" @click="logout">Sair</button>
      </div>
    </div>

    <!-- Link da página da cliente -->
    <div class="mb-6 rounded-xl bg-gray-900 p-4 text-white">
      <p class="text-xs text-gray-400">Sua página para clientes</p>
      <p class="mt-0.5 font-mono text-sm break-all">{{ publicLink }}</p>
      <div class="mt-3 flex gap-2">
        <button type="button" class="inline-flex items-center gap-x-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20" @click="copyLink">
          <component :is="linkCopied ? CheckIcon : ClipboardDocumentIcon" class="size-4" aria-hidden="true" /> {{ linkCopied ? 'Copiado' : 'Copiar' }}
        </button>
        <button type="button" class="inline-flex items-center gap-x-1 rounded-md bg-rose-500 px-2.5 py-1.5 text-xs font-semibold hover:bg-rose-400" @click="goClient(store.profile.slug)">
          <EyeIcon class="size-4" aria-hidden="true" /> Ver como cliente
        </button>
      </div>
    </div>

    <TabGroup>
      <TabList class="flex gap-x-1 rounded-xl bg-gray-200/70 p-1">
        <Tab v-for="t in tabs" :key="t" v-slot="{ selected }" as="template">
          <button
            class="flex-1 rounded-lg py-2 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            :class="selected ? 'bg-white text-gray-900 shadow' : 'text-gray-600 hover:text-gray-900'"
          >
            {{ t }}
          </button>
        </Tab>
      </TabList>

      <TabPanels class="mt-6">
        <!-- PROMOÇÃO -->
        <TabPanel class="space-y-8 focus:outline-none">
          <section class="rounded-xl bg-white p-4 shadow-xs ring-1 ring-gray-900/5 sm:p-6">
            <h2 class="text-base font-semibold text-gray-900">Promoção relâmpago</h2>
            <p class="mt-1 text-sm text-gray-600">Publique na sua página e poste no Status do WhatsApp em 1 toque.</p>
            <div class="mt-6"><PromoForm /></div>
          </section>

          <section v-if="store.activePromo" class="space-y-4">
            <div class="flex items-center justify-between">
              <h2 class="text-base font-semibold text-gray-900">Prévia do Status</h2>
              <CountdownBadge :expires-at="store.activePromo.expiresAt" />
            </div>
            <div class="flex justify-center overflow-hidden rounded-2xl bg-gray-900/5 p-4">
              <!-- escala visual só na prévia; a captura usa o nó original em 360×640 -->
              <div class="origin-top scale-[0.85] sm:scale-100">
                <PromoStoryCanvas ref="story" :profile="store.profile" :promo="store.activePromo" :watermark="store.limits.statusWatermark" />
              </div>
            </div>
            <WhatsAppShareAction :target="storyEl" :caption="caption" :file-base-name="`status-${store.profile.slug}`" />
          </section>
        </TabPanel>

        <!-- AGENDA -->
        <TabPanel class="space-y-8 focus:outline-none">
          <section class="rounded-xl bg-white p-4 shadow-xs ring-1 ring-gray-900/5 sm:p-6">
            <h2 class="text-base font-semibold text-gray-900">Próximos agendamentos</h2>
            <ul v-if="store.upcomingBookings.length" role="list" class="mt-3 divide-y divide-gray-100">
              <li v-for="b in store.upcomingBookings" :key="b.id" class="flex items-center justify-between gap-x-3 py-3">
                <div class="min-w-0">
                  <p class="text-sm font-semibold text-gray-900">{{ b.clientName }} · {{ b.serviceName }}</p>
                  <p class="text-xs text-gray-500">{{ dtFmt.format(new Date(b.start)) }} · {{ formatPhoneBR(b.clientPhone) }}</p>
                </div>
                <div class="flex shrink-0 gap-x-2">
                  <a
                    v-if="b.status === 'pending'"
                    :href="buildWhatsAppUrl(b.clientPhone, `Oi, ${b.clientName}! Seu horário de ${b.serviceName} em ${dtFmt.format(new Date(b.start))} está confirmado ✅`) ?? undefined"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="rounded-md bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-white"
                    @click="store.setBookingStatus(b.id, 'confirmed')"
                  >
                    Confirmar
                  </a>
                  <span v-else class="rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">Confirmado</span>
                  <button type="button" class="text-xs font-semibold text-red-600" @click="store.setBookingStatus(b.id, 'cancelled')">Cancelar</button>
                </div>
              </li>
            </ul>
            <p v-else class="mt-2 text-sm text-gray-500">Nenhum agendamento ainda. Compartilhe sua página!</p>
          </section>

          <section class="rounded-xl bg-white p-4 shadow-xs ring-1 ring-gray-900/5 sm:p-6">
            <h2 class="text-base font-semibold text-gray-900">Horários e limite por dia</h2>
            <div class="mt-3"><AvailabilityEditor /></div>
          </section>

          <section class="rounded-xl bg-white p-4 shadow-xs ring-1 ring-gray-900/5 sm:p-6">
            <h2 class="text-base font-semibold text-gray-900">Datas específicas</h2>
            <p class="mt-1 text-sm text-gray-600">
              Mude os horários e o limite de um dia só, ou marque folga/feriado. Dias sem atendimento aparecem riscados para a cliente.
            </p>
            <div class="mt-4"><SpecificDaysEditor /></div>
          </section>

          <CalendarSyncSettings />
        </TabPanel>

        <!-- PERFIL -->
        <TabPanel class="space-y-8 focus:outline-none">
          <section class="space-y-6 rounded-xl bg-white p-4 shadow-xs ring-1 ring-gray-900/5 sm:p-6">
            <SecureImageUploader
              :model-value="store.profile.avatar"
              label="Foto de perfil"
              shape="square"
              :aspect-ratio="1"
              :max-dimension="512"
              @update:model-value="(v) => store.setImage('avatar', v)"
            />
            <SecureImageUploader
              :model-value="store.profile.cover"
              label="Imagem de capa"
              shape="wide"
              :aspect-ratio="16 / 7"
              :max-dimension="1400"
              @update:model-value="(v) => store.setImage('cover', v)"
            />
          </section>

          <section class="space-y-4 rounded-xl bg-white p-4 shadow-xs ring-1 ring-gray-900/5 sm:p-6">
            <h2 class="text-base font-semibold text-gray-900">Adicionar ao portfólio</h2>
            <SecureImageUploader v-model="newPhoto" label="Foto do trabalho" shape="portrait" :aspect-ratio="4 / 5" :max-dimension="1000" />
            <div v-if="newPhoto" class="grid grid-cols-2 gap-3">
              <input v-model="newTitle" type="text" maxlength="60" placeholder="Título" class="rounded-md px-3 py-2 text-sm outline-1 outline-gray-300 focus:outline-2 focus:outline-rose-600" />
              <select v-model="newCategory" class="rounded-md px-3 py-2 text-sm outline-1 outline-gray-300">
                <option v-for="c in [...new Set([...store.categories, 'Gel', 'Alongamento', 'Nail Art'])]" :key="c" :value="c">{{ c }}</option>
              </select>
              <button type="button" class="col-span-2 rounded-md bg-rose-600 px-3 py-2 text-sm font-semibold text-white" @click="addPhoto">Adicionar foto</button>
            </div>
            <p v-if="portfolioError" class="text-sm text-red-600">{{ portfolioError }}</p>
          </section>
        </TabPanel>

        <!-- PLANO -->
        <TabPanel class="space-y-8 focus:outline-none">
          <PlanUsageCard />
          <PlanSelector compact />
        </TabPanel>
      </TabPanels>
    </TabGroup>
  </div>
</template>
