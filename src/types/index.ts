/**
 * Tipos TypeScript derivados dos schemas Zod (z.infer / z.input).
 * Nunca declare manualmente um tipo que já tem schema — evita divergência entre validação e tipagem.
 */
import type { z } from 'zod'
import type {
  BookingRequestSchema,
  BillingCycleSchema,
  BlockedDateSchema,
  BookingSchema,
  CalendarSyncSchema,
  DayAvailabilitySchema,
  DayOverrideSchema,
  LegacyDayAvailabilitySchema,
  PersistedStateSchema,
  PlanIdSchema,
  ProfessionSchema,
  SignUpSchema,
  StoredUserSchema,
  SubscriptionSchema,
  PlaceholderToneSchema,
  PortfolioItemSchema,
  ProfileSchema,
  PromoFormSchema,
  PromoSchema,
  PromoTypeSchema,
  ServiceSchema,
  ThemeAccentSchema,
} from '@/schemas'

// Entidades (saída validada)
export type Service = z.output<typeof ServiceSchema>
export type PortfolioItem = z.output<typeof PortfolioItemSchema>
export type DayAvailability = z.output<typeof DayAvailabilitySchema>
export type DayOverride = z.output<typeof DayOverrideSchema>
export type LegacyDayAvailability = z.output<typeof LegacyDayAvailabilitySchema>
export type Promo = z.output<typeof PromoSchema>
export type PromoType = z.output<typeof PromoTypeSchema>
export type CalendarSync = z.output<typeof CalendarSyncSchema>
export type Profile = z.output<typeof ProfileSchema>
export type Booking = z.output<typeof BookingSchema>
export type PersistedState = z.output<typeof PersistedStateSchema>
export type PlaceholderTone = z.output<typeof PlaceholderToneSchema>
export type ThemeAccent = z.output<typeof ThemeAccentSchema>
export type BlockedDate = z.output<typeof BlockedDateSchema>
export type PlanId = z.output<typeof PlanIdSchema>
export type BillingCycle = z.output<typeof BillingCycleSchema>
export type Subscription = z.output<typeof SubscriptionSchema>
export type Profession = z.output<typeof ProfessionSchema>
export type StoredUser = z.output<typeof StoredUserSchema>
export type SignUpInput = z.input<typeof SignUpSchema>
export type SignUp = z.output<typeof SignUpSchema>

// Inputs de formulário (antes da transformação)
export type PromoFormInput = z.input<typeof PromoFormSchema>
export type BookingRequestInput = z.input<typeof BookingRequestSchema>
export type BookingRequest = z.output<typeof BookingRequestSchema>

// Tipos de UI / serviços
export interface TimeSlot {
  start: Date
  end: Date
  label: string // "14:30"
}

/** Estado de cada horário exibido ao cliente — nada é escondido, tudo é explícito. */
export type SlotState = 'free' | 'booked' | 'past'
export interface SlotView extends TimeSlot {
  state: SlotState
}

/** Estado do dia no seletor. */
export type DayStatus = 'available' | 'closed' | 'blocked' | 'full' | 'ended'
export interface DaySchedule {
  date: Date
  status: DayStatus
  /** Texto curto exibido no botão do dia ("Fechado", "Folga", "Lotado"…). */
  reason: string
  freeCount: number
  /** Atendimentos já marcados no dia e o limite (null = sem limite). */
  bookedCount: number
  maxBookings: number | null
  /** true quando o dia segue um ajuste específico de data. */
  isOverride: boolean
  slots: SlotView[]
}

export interface CalendarEventInput {
  title: string
  description?: string
  location?: string
  start: Date
  end: Date
  /** Para UID determinístico (ex.: id do booking). */
  uid?: string
}

export type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E }

export type ProcessedImage = {
  dataUrl: string
  blob: Blob
  width: number
  height: number
  mime: 'image/webp' | 'image/jpeg'
  bytes: number
}

export interface BusyInterval {
  start: string // ISO
  end: string // ISO
  source: 'booking' | 'external'
}

export const PROFESSION_LABEL: Record<Profession, string> = {
  manicure: 'Manicure / Nail designer',
  cabeleireiro: 'Cabeleireira(o)',
  esteticista: 'Esteticista',
  barbeiro: 'Barbeiro',
  maquiador: 'Maquiadora(or)',
  sobrancelha: 'Designer de sobrancelhas',
  outro: 'Outra área da beleza',
}

export const PROMO_TYPE_LABEL: Record<PromoType, string> = {
  horario_livre: 'Horário Livre',
  promo_24h: 'Promo 24h',
  agenda_semana: 'Agenda da Semana',
}
