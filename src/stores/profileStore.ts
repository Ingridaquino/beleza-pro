/**
 * profileStore — perfil, promoções, agenda, agendamentos e plano da conta logada.
 *
 * Proteções:
 *  - Estado carregado do storage passa por Zod estrito; se corrompido/adulterado → quarentena + seed.
 *  - Toda mutação é validada por schema ANTES de tocar o estado (nunca estado parcial inválido).
 *  - Toda escrita passa `ownerId` para o repositório (anti-IDOR quando houver backend).
 *  - Limites do plano checados aqui para a UX — e de novo no servidor em produção.
 *  - Agendamento público: honeypot + tempo mínimo + rate limit + revalidação do horário.
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ZodType } from 'zod'
import {
  BlockedDateSchema,
  DayOverrideSchema,
  BookingRequestSchema,
  BookingSchema,
  IcalUrlInputSchema,
  PortfolioItemSchema,
  ProfileSchema,
  PromoFormSchema,
  PromoSchema,
  SafeImageDataUrlSchema,
  WeeklyAvailabilitySchema,
  fieldErrors,
} from '@/schemas'
import { buildSeedState, DEMO_OWNER_ID } from '@/data/seed'
import { PLANS, type Plan } from '@/config/plans'
import { localRepository } from '@/repositories/localProfileRepository'
import { StorageQuotaError } from '@/repositories/types'
import { effectivePlan } from '@/services/billingService'
import type {
  Booking,
  BusyInterval,
  DaySchedule,
  PersistedState,
  Profile,
  Promo,
  PromoFormInput,
  Result,
  Subscription,
  TimeSlot,
} from '@/types'
import { BOOKING_RATE_LIMIT, MIN_HUMAN_FILL_MS, checkRateLimit, recordHit } from '@/utils/rateLimiter'
import { computeAvailableSlots, computeDaySchedule, toDateKey, type ScheduleParams } from '@/utils/slots'

export type FormResult<T> = Result<T, Record<string, string>>

const repo = localRepository
const WEEK_MS = 7 * 86_400_000

export const useProfileStore = defineStore('profile', () => {
  const seed = buildSeedState()
  const ownerId = ref<string>(DEMO_OWNER_ID) // em produção: supabase.auth.getUser()
  const profile = ref<Profile>(seed.profile)
  const bookings = ref<Booking[]>(seed.bookings)
  const subscription = ref<Subscription>(seed.subscription)
  const status = ref<'idle' | 'loading' | 'ready' | 'recovered'>('idle')
  const persistError = ref<string | null>(null)
  const now = ref(Date.now())
  const isDemo = computed(() => ownerId.value === DEMO_OWNER_ID)

  let tick: ReturnType<typeof setInterval> | undefined

  /* ----------------------------- plano ------------------------------ */

  const planId = computed(() => effectivePlan(subscription.value, now.value))
  const plan = computed<Plan>(() => PLANS[planId.value])
  const limits = computed(() => plan.value.limits)

  const usage = computed(() => {
    const monthStart = new Date(now.value)
    monthStart.setDate(1)
    monthStart.setHours(0, 0, 0, 0)
    return {
      services: profile.value.services.length,
      portfolio: profile.value.portfolio.length,
      promosThisWeek: subscription.value.promoHistory.filter((t) => now.value - Date.parse(t) < WEEK_MS).length,
      bookingsThisMonth: bookings.value.filter((b) => b.status !== 'cancelled' && Date.parse(b.createdAt) >= monthStart.getTime()).length,
    }
  })

  const upgradeHint = (what: string) => `${what} Faça upgrade de plano para liberar.`

  /* ----------------------------- getters ----------------------------- */

  const activePromo = computed<Promo | null>(() => {
    const p = profile.value.activePromo
    return p && Date.parse(p.expiresAt) > now.value ? p : null
  })

  const busyIntervals = computed<BusyInterval[]>(() =>
    bookings.value
      .filter((b) => b.status !== 'cancelled')
      .map((b) => ({ start: b.start, end: b.end, source: 'booking' as const })),
  )

  const upcomingBookings = computed(() =>
    bookings.value
      .filter((b) => Date.parse(b.end) > now.value && b.status !== 'cancelled')
      .sort((a, b) => a.start.localeCompare(b.start)),
  )

  const categories = computed(() => [...new Set(profile.value.portfolio.map((p) => p.category))])

  function serviceById(id: string) {
    return profile.value.services.find((s) => s.id === id) ?? null
  }

  function scheduleParams(day: Date, durationMin: number): ScheduleParams {
    return {
      day,
      durationMin,
      availability: profile.value.availability,
      dayOverrides: profile.value.dayOverrides,
      blockedDates: profile.value.blockedDates,
      busy: busyIntervals.value,
      leadTimeMin: profile.value.bookingLeadTimeMin,
    }
  }

  /** Agenda completa de um dia: status do dia + estado de cada horário. */
  function scheduleFor(day: Date, serviceId: string): DaySchedule {
    const service = serviceById(serviceId)
    return computeDaySchedule(scheduleParams(day, service?.durationMin ?? 0))
  }

  function slotsFor(day: Date, serviceId: string): TimeSlot[] {
    const service = serviceById(serviceId)
    return service ? computeAvailableSlots(scheduleParams(day, service.durationMin)) : []
  }

  /** Agenda do mês cheia para o plano atual (cliente vê aviso e vai para o WhatsApp). */
  const bookingQuotaReached = computed(() => usage.value.bookingsThisMonth >= limits.value.bookingsPerMonth)

  /* --------------------------- persistência -------------------------- */

  function snapshot(): PersistedState {
    return { version: 3, profile: profile.value, bookings: bookings.value, subscription: subscription.value }
  }

  async function persist(): Promise<boolean> {
    try {
      await repo.save(ownerId.value, snapshot())
      persistError.value = null
      return true
    } catch (e) {
      persistError.value = e instanceof StorageQuotaError ? e.message : 'Não foi possível salvar.'
      return false
    }
  }

  function apply(state: PersistedState) {
    profile.value = state.profile
    bookings.value = state.bookings
    subscription.value = state.subscription
  }

  /**
   * Carrega o estado de uma conta. `initial` é usado quando a conta acabou de ser criada.
   * Sem conta logada, usa o perfil demo.
   */
  async function loadOwner(id: string, initial?: PersistedState) {
    if (!initial && id === ownerId.value && (status.value === 'ready' || status.value === 'recovered')) return
    status.value = 'loading'
    ownerId.value = id
    if (!tick) tick = setInterval(() => (now.value = Date.now()), 1000)
    try {
      const stored = await repo.load(id)
      if (stored) apply(stored)
      else {
        apply(initial ?? buildSeedState())
        await persist()
      }
      status.value = 'ready'
    } catch {
      // JSON inválido, schema violado ou dono diferente → nunca usar o dado; isola e reinicia
      const raw = await repo.loadRaw(id)
      if (raw !== null) await repo.quarantine(id, raw)
      apply(initial ?? buildSeedState())
      await persist()
      status.value = 'recovered'
    }
  }

  function dispose() {
    if (tick) clearInterval(tick)
    tick = undefined
  }

  /** Aplica a mudança só se o perfil resultante for válido. `ownerId` e `id` nunca vêm do input. */
  async function updateProfile(patch: Partial<Omit<Profile, 'id' | 'ownerId'>>): Promise<FormResult<Profile>> {
    const candidate = { ...profile.value, ...patch, id: profile.value.id, ownerId: ownerId.value }
    const parsed = ProfileSchema.safeParse(candidate)
    if (!parsed.success) return { ok: false, error: fieldErrors(parsed.error) }
    const previous = profile.value
    profile.value = parsed.data
    if (!(await persist())) {
      profile.value = previous // rollback
      return { ok: false, error: { _form: persistError.value ?? 'Erro ao salvar.' } }
    }
    return { ok: true, value: parsed.data }
  }

  function validateWith<T>(schema: ZodType<T>, input: unknown): FormResult<T> {
    const r = schema.safeParse(input)
    return r.success ? { ok: true, value: r.data } : { ok: false, error: fieldErrors(r.error) }
  }

  /* ---------------------------- assinatura --------------------------- */

  /**
   * DEMO: grava a assinatura devolvida pelo billingService.
   * Em produção NÃO existe esta ação no cliente: o plano é lido da tabela `subscriptions`.
   */
  async function applySubscription(next: Subscription) {
    const previous = subscription.value
    subscription.value = next
    if (!(await persist())) subscription.value = previous
  }

  /* ----------------------------- imagens ----------------------------- */

  async function setImage(field: 'avatar' | 'cover', dataUrl: string | null): Promise<FormResult<Profile>> {
    if (dataUrl !== null && !SafeImageDataUrlSchema.safeParse(dataUrl).success) {
      return { ok: false, error: { [field]: 'Imagem inválida.' } }
    }
    return updateProfile({ [field]: dataUrl })
  }

  async function addPortfolioItem(input: { title: string; category: string; image: string }): Promise<FormResult<Profile>> {
    if (usage.value.portfolio >= limits.value.maxPortfolio) {
      return { ok: false, error: { _form: upgradeHint(`Seu plano permite até ${limits.value.maxPortfolio} fotos.`) } }
    }
    const item = validateWith(PortfolioItemSchema, { id: crypto.randomUUID(), placeholder: 'rose', ...input })
    if (!item.ok) return item
    return updateProfile({ portfolio: [item.value, ...profile.value.portfolio] })
  }

  async function removePortfolioItem(id: string) {
    return updateProfile({ portfolio: profile.value.portfolio.filter((p) => p.id !== id) })
  }

  /* ---------------------------- promoções ---------------------------- */

  async function publishPromo(input: PromoFormInput): Promise<FormResult<Promo>> {
    if (usage.value.promosThisWeek >= limits.value.promosPerWeek) {
      return { ok: false, error: { _form: upgradeHint(`Você já publicou ${limits.value.promosPerWeek} promoções nesta semana.`) } }
    }
    const form = validateWith(PromoFormSchema, input)
    if (!form.ok) return form
    const f = form.value
    const createdAt = new Date()
    const expiresAt = new Date(createdAt.getTime() + f.durationHours * 3_600_000)
    const service = f.serviceId ? serviceById(f.serviceId) : null
    if (f.serviceId && !service) return { ok: false, error: { serviceId: 'Serviço não encontrado.' } }

    const slotStart = f.type === 'horario_livre' && f.slotLocal ? new Date(f.slotLocal) : null
    if (slotStart && slotStart.getTime() <= createdAt.getTime()) {
      return { ok: false, error: { slotLocal: 'Escolha um horário no futuro.' } }
    }
    const promoPriceCents =
      service && f.discountPercent ? Math.round(service.priceCents * (1 - f.discountPercent / 100)) : null

    const promo = validateWith(PromoSchema, {
      id: crypto.randomUUID(),
      type: f.type,
      title: f.title,
      description: f.description,
      discountPercent: f.discountPercent,
      promoPriceCents,
      slotStart: slotStart?.toISOString() ?? null,
      serviceId: f.serviceId,
      createdAt: createdAt.toISOString(),
      expiresAt: (slotStart && slotStart < expiresAt ? slotStart : expiresAt).toISOString(),
    })
    if (!promo.ok) return promo
    const saved = await updateProfile({ activePromo: promo.value })
    if (!saved.ok) return saved
    await applySubscription({
      ...subscription.value,
      promoHistory: [...subscription.value.promoHistory.filter((t) => Date.now() - Date.parse(t) < WEEK_MS), createdAt.toISOString()],
    })
    return { ok: true, value: promo.value }
  }

  async function clearPromo() {
    return updateProfile({ activePromo: null })
  }

  /* ------------------------------ agenda ----------------------------- */

  async function saveAvailability(days: unknown): Promise<FormResult<Profile>> {
    const parsed = validateWith(WeeklyAvailabilitySchema, days)
    if (!parsed.ok) return parsed
    if (!limits.value.dailyLimit) {
      // Sem o recurso: só pode manter o limite que já existia (igual) ou removê-lo — nunca criar/alterar
      const changed = parsed.value.some((d, i) => d.maxBookings !== null && d.maxBookings !== profile.value.availability[i]?.maxBookings)
      if (changed) return { ok: false, error: { _form: upgradeHint('Limite de atendimentos por dia é do plano Essencial.') } }
    }
    return updateProfile({ availability: parsed.value })
  }

  async function addBlockedDate(input: { date: string; reason: string }): Promise<FormResult<Profile>> {
    const parsed = validateWith(BlockedDateSchema, input)
    if (!parsed.ok) return parsed
    if (parsed.value.date < toDateKey(new Date())) return { ok: false, error: { date: 'Escolha hoje ou uma data futura.' } }
    const conflicts = bookings.value.filter((b) => b.status !== 'cancelled' && toDateKey(new Date(b.start)) === parsed.value.date)
    const saved = await updateProfile({
      // upsert: salvar de novo a mesma data só atualiza o motivo
      blockedDates: [...profile.value.blockedDates.filter((b) => b.date !== parsed.value.date), parsed.value].sort((a, b) => a.date.localeCompare(b.date)),
      // Bloquear o dia substitui qualquer ajuste de horário que existia para ele
      dayOverrides: profile.value.dayOverrides.filter((o) => o.date !== parsed.value.date),
    })
    if (saved.ok && conflicts.length) {
      return { ok: false, error: { _warning: `Atenção: há ${conflicts.length} agendamento(s) nessa data. Avise as clientes.` } }
    }
    return saved
  }

  /** Cria ou atualiza o ajuste de uma data específica (horários e/ou limite próprios). */
  async function saveDayOverride(input: unknown): Promise<FormResult<Profile>> {
    if (!limits.value.dayOverrides) {
      return { ok: false, error: { _form: upgradeHint('Horários diferentes por data são do plano Essencial. "Sem atendimento" continua grátis.') } }
    }
    const parsed = validateWith(DayOverrideSchema, input)
    if (!parsed.ok) return parsed
    const o = parsed.value
    if (o.maxBookings !== null && !limits.value.dailyLimit) {
      return { ok: false, error: { _form: upgradeHint('Limite de atendimentos por dia é do plano Essencial.') } }
    }
    if (o.date < toDateKey(new Date())) return { ok: false, error: { date: 'Escolha hoje ou uma data futura.' } }

    const booked = bookings.value.filter((b) => b.status !== 'cancelled' && toDateKey(new Date(b.start)) === o.date)
    const saved = await updateProfile({
      dayOverrides: [...profile.value.dayOverrides.filter((x) => x.date !== o.date), o].sort((a, b) => a.date.localeCompare(b.date)),
      blockedDates: profile.value.blockedDates.filter((b) => b.date !== o.date),
    })
    if (!saved.ok) return saved
    // Avisos que não impedem salvar
    if (o.maxBookings !== null && booked.length > o.maxBookings) {
      return { ok: false, error: { _warning: `Salvo. Já existem ${booked.length} agendamentos nessa data, acima do novo limite de ${o.maxBookings}.` } }
    }
    const orphan = booked.filter((b) => !o.times.includes(new Date(b.start).toTimeString().slice(0, 5)))
    if (orphan.length) {
      return { ok: false, error: { _warning: `Salvo. ${orphan.length} agendamento(s) dessa data estão fora dos novos horários — confirme com as clientes.` } }
    }
    return saved
  }

  async function removeDayOverride(date: string) {
    return updateProfile({ dayOverrides: profile.value.dayOverrides.filter((o) => o.date !== date) })
  }

  async function removeBlockedDate(date: string) {
    return updateProfile({ blockedDates: profile.value.blockedDates.filter((b) => b.date !== date) })
  }

  async function connectIcal(rawUrl: string): Promise<FormResult<Profile>> {
    if (!limits.value.calendarSync) return { ok: false, error: { icalUrl: upgradeHint('Sincronização de agenda não está no plano Grátis.') } }
    const parsed = IcalUrlInputSchema.safeParse(rawUrl)
    if (!parsed.success) return { ok: false, error: { icalUrl: parsed.error.issues[0]?.message ?? 'Link inválido.' } }
    return updateProfile({
      calendarSync: { ...profile.value.calendarSync, provider: parsed.data.provider, icalUrl: parsed.data.url, lastSyncAt: null },
    })
  }

  async function disconnectIcal() {
    return updateProfile({ calendarSync: { provider: 'none', icalUrl: null, oauthConnected: false, lastSyncAt: null } })
  }

  /* --------------------------- agendamentos -------------------------- */

  async function createBooking(input: unknown): Promise<FormResult<Booking>> {
    const generic = { ok: false as const, error: { _form: 'Não foi possível concluir. Tente novamente.' } }
    const req = validateWith(BookingRequestSchema, input)
    if (!req.ok) return 'website' in req.error ? generic : req
    const r = req.value
    if (Date.now() - r.formOpenedAt < MIN_HUMAN_FILL_MS) return generic

    if (bookingQuotaReached.value) {
      return { ok: false, error: { _form: 'A agenda online está cheia este mês. Fale direto pelo WhatsApp.' } }
    }

    const rlKey = `booking:${profile.value.id}`
    const rl = checkRateLimit(rlKey, BOOKING_RATE_LIMIT)
    if (!rl.allowed) return { ok: false, error: { _form: `Muitas tentativas. Aguarde ${rl.retryInSec}s para agendar novamente.` } }

    const service = serviceById(r.serviceId)
    if (!service) return { ok: false, error: { serviceId: 'Serviço indisponível.' } }

    const start = new Date(r.start)
    const end = new Date(start.getTime() + service.durationMin * 60_000)
    // Revalida: dia aberto, não bloqueado e horário ainda livre (corrida / payload forjado)
    const stillFree = slotsFor(start, service.id).some((s) => s.start.getTime() === start.getTime())
    if (!stillFree) return { ok: false, error: { start: 'Esse horário não está mais disponível. Escolha outro.' } }

    const booking = validateWith(BookingSchema, {
      id: crypto.randomUUID(),
      ownerId: profile.value.ownerId,
      serviceId: service.id,
      serviceName: service.name,
      start: start.toISOString(),
      end: end.toISOString(),
      clientName: r.clientName,
      clientPhone: r.clientPhone,
      notes: r.notes,
      status: 'pending',
      createdAt: new Date().toISOString(),
    })
    if (!booking.ok) return booking

    bookings.value = [...bookings.value, booking.value]
    if (!(await persist())) {
      bookings.value = bookings.value.filter((b) => b.id !== booking.value.id)
      return { ok: false, error: { _form: persistError.value ?? 'Erro ao salvar.' } }
    }
    recordHit(rlKey, BOOKING_RATE_LIMIT)
    return booking
  }

  async function setBookingStatus(id: string, next: Booking['status']) {
    const target = bookings.value.find((b) => b.id === id)
    if (!target || target.ownerId !== ownerId.value) return false // anti-IDOR
    bookings.value = bookings.value.map((b) => (b.id === id ? { ...b, status: next } : b))
    return persist()
  }

  return {
    // state
    ownerId,
    profile,
    bookings,
    subscription,
    status,
    persistError,
    now,
    isDemo,
    // plano
    planId,
    plan,
    limits,
    usage,
    bookingQuotaReached,
    // getters
    activePromo,
    busyIntervals,
    upcomingBookings,
    categories,
    serviceById,
    scheduleFor,
    slotsFor,
    // actions
    loadOwner,
    dispose,
    updateProfile,
    applySubscription,
    setImage,
    addPortfolioItem,
    removePortfolioItem,
    publishPromo,
    clearPromo,
    saveAvailability,
    addBlockedDate,
    removeBlockedDate,
    saveDayOverride,
    removeDayOverride,
    connectIcal,
    disconnectIcal,
    createBooking,
    setBookingStatus,
  }
})
