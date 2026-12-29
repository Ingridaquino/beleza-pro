/**
 * Schemas Zod — fonte única da verdade para validação E tipos.
 * Toda entrada (formulário, storage, futura API) passa por aqui antes de ser usada.
 * `z.strictObject` rejeita chaves desconhecidas (mass assignment / prototype pollution via JSON).
 */
import { z } from 'zod'
import {
  E164_DIGITS_REGEX,
  INSTAGRAM_HANDLE_REGEX,
  isValidSlug,
  normalizePhoneE164,
  sanitizeText,
  validateIcalUrl,
} from '@/utils/sanitizer'

/* ------------------------------------------------------------------ */
/* Primitivas                                                          */
/* ------------------------------------------------------------------ */

/** Texto curto sanitizado (sem quebras de linha). */
export const safeText = (min: number, max: number, label = 'Campo') =>
  z
    .string({ error: `${label} é obrigatório.` })
    .transform((v) => sanitizeText(v, { maxLength: max }))
    .pipe(
      z
        .string()
        .min(min, min <= 1 ? `${label} é obrigatório.` : `${label} precisa de ao menos ${min} caracteres.`)
        .max(max, `${label} pode ter no máximo ${max} caracteres.`),
    )

/** Texto longo sanitizado (permite quebras de linha). */
export const safeMultiline = (max: number, label = 'Campo') =>
  z
    .string()
    .transform((v) => sanitizeText(v, { maxLength: max, multiline: true }))
    .pipe(z.string().max(max, `${label} pode ter no máximo ${max} caracteres.`))

export const IdSchema = z.uuid({ error: 'Identificador inválido.' })
export const IsoDateTimeSchema = z.iso.datetime({ offset: true, error: 'Data/hora inválida.' })
export const TimeHHMMSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido (use HH:MM).')

/** Telefone: aceita formatos humanos, normaliza para E.164 (só dígitos). */
export const PhoneE164Schema = z
  .string({ error: 'Telefone é obrigatório.' })
  .max(32)
  .transform((v, ctx) => {
    const n = normalizePhoneE164(v)
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Telefone inválido. Use DDD + número.' })
      return z.NEVER
    }
    return n
  })
  .pipe(z.string().regex(E164_DIGITS_REGEX))

export const SlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine(isValidSlug, 'Endereço inválido: use 3–48 letras minúsculas, números e hífens.')

export const InstagramHandleSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/^@/, ''))
  .pipe(z.string().regex(INSTAGRAM_HANDLE_REGEX, 'Usuário do Instagram inválido.'))

/**
 * Imagem já processada pelo SecureImageUploader (re-encodada via canvas).
 * Apenas raster (JPEG/PNG/WEBP) em base64 — SVG é proibido (pode carregar script).
 * Limite ~2.5MB de string para não estourar o storage.
 */
export const SafeImageDataUrlSchema = z
  .string()
  .max(2_500_000, 'Imagem grande demais.')
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/, 'Formato de imagem não permitido.')

export const PlaceholderToneSchema = z.enum(['rose', 'fuchsia', 'amber', 'violet', 'sky', 'emerald'])

/* ------------------------------------------------------------------ */
/* Domínio: Perfil                                                     */
/* ------------------------------------------------------------------ */

export const ServiceSchema = z.strictObject({
  id: IdSchema,
  name: safeText(2, 60, 'Nome do serviço'),
  description: safeMultiline(240, 'Descrição').default(''),
  category: safeText(2, 24, 'Categoria'),
  durationMin: z.number().int().min(5, 'Mínimo 5 min.').max(480, 'Máximo 8 h.'),
  /** Centavos (inteiro) — nunca use float para dinheiro. */
  priceCents: z.number().int().min(0).max(10_000_00),
  priceFrom: z.boolean().default(false),
})

export const PortfolioItemSchema = z.strictObject({
  id: IdSchema,
  title: safeText(1, 60, 'Título'),
  category: safeText(2, 24, 'Categoria'),
  image: SafeImageDataUrlSchema.nullable(),
  placeholder: PlaceholderToneSchema.default('rose'),
})

/** Modelo ANTIGO (v1/v2): expediente contínuo com pausa. Mantido só para migrar dados salvos. */
export const LegacyDayAvailabilitySchema = z.strictObject({
  weekday: z.number().int().min(0).max(6),
  enabled: z.boolean(),
  start: TimeHHMMSchema,
  end: TimeHHMMSchema,
  breakStart: TimeHHMMSchema.nullable(),
  breakEnd: TimeHHMMSchema.nullable(),
})

/**
 * Lista de horários de início que a profissional gosta de atender ("09:00", "10:30"…).
 * Normalizada: sem repetição e em ordem crescente.
 */
export const TimeListSchema = z
  .array(TimeHHMMSchema)
  .max(48, 'Máximo de 48 horários por dia.')
  .transform((list) => [...new Set(list)].sort())

/** Limite de atendimentos no dia. `null` = sem limite (só os horários limitam). */
export const MaxPerDaySchema = z
  .number({ error: 'Informe um número.' })
  .int('Use um número inteiro.')
  .min(1, 'Mínimo 1 atendimento.')
  .max(50, 'Máximo 50 atendimentos.')
  .nullable()

export const DayAvailabilitySchema = z
  .strictObject({
    weekday: z.number().int().min(0).max(6), // 0 = domingo
    enabled: z.boolean(),
    times: TimeListSchema,
    maxBookings: MaxPerDaySchema,
  })
  .superRefine((d, ctx) => {
    if (d.enabled && d.times.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['times'], message: 'Adicione pelo menos um horário ou desative o dia.' })
    }
  })

export const WeeklyAvailabilitySchema = z
  .array(DayAvailabilitySchema)
  .length(7)
  .refine((days) => days.every((d, i) => d.weekday === i), 'Dias da semana fora de ordem.')

export const LegacyWeeklyAvailabilitySchema = z.array(LegacyDayAvailabilitySchema).length(7)

/** Data sem atendimento (folga, feriado, curso). Formato local YYYY-MM-DD. */
export const DateKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Data inválida.')

export const BlockedDateSchema = z.strictObject({
  date: DateKeySchema,
  reason: safeText(0, 40, 'Motivo').default(''),
})

/** Dia específico com horários e/ou limite diferentes do padrão da semana. */
export const DayOverrideSchema = z
  .strictObject({
    date: DateKeySchema,
    times: TimeListSchema,
    maxBookings: MaxPerDaySchema,
    note: safeText(0, 40, 'Observação').default(''),
  })
  .superRefine((d, ctx) => {
    if (d.times.length === 0) ctx.addIssue({ code: 'custom', path: ['times'], message: 'Adicione pelo menos um horário. Para fechar o dia, use "Sem atendimento".' })
  })

export const PromoTypeSchema = z.enum(['horario_livre', 'promo_24h', 'agenda_semana'])

export const PromoSchema = z.strictObject({
  id: IdSchema,
  type: PromoTypeSchema,
  title: safeText(3, 48, 'Título'),
  description: safeMultiline(160, 'Descrição').default(''),
  discountPercent: z.number().int().min(0).max(90).nullable(),
  promoPriceCents: z.number().int().min(0).max(10_000_00).nullable(),
  /** Para "Horário Livre": o horário específico ofertado. */
  slotStart: IsoDateTimeSchema.nullable(),
  serviceId: IdSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  expiresAt: IsoDateTimeSchema,
})

export const CalendarSyncSchema = z.strictObject({
  provider: z.enum(['none', 'google', 'outlook', 'icloud']),
  /** Link iCal SECRETO — é uma credencial. Em produção vive só no servidor (criptografado). */
  icalUrl: z.string().max(2048).nullable(),
  oauthConnected: z.boolean(),
  lastSyncAt: IsoDateTimeSchema.nullable(),
})

export const ThemeAccentSchema = z.enum(['rose', 'fuchsia', 'violet', 'amber', 'emerald'])

export const ProfileSchema = z.strictObject({
  id: IdSchema,
  ownerId: IdSchema,
  slug: SlugSchema,
  displayName: safeText(2, 60, 'Nome'),
  profession: safeText(2, 40, 'Profissão'),
  bio: safeMultiline(280, 'Bio'),
  city: safeText(2, 60, 'Cidade'),
  neighborhood: safeText(0, 60, 'Bairro'),
  attendsAtHome: z.boolean(),
  whatsapp: PhoneE164Schema,
  instagram: InstagramHandleSchema.nullable(),
  avatar: SafeImageDataUrlSchema.nullable(),
  cover: SafeImageDataUrlSchema.nullable(),
  accent: ThemeAccentSchema,
  timezone: z.literal('America/Sao_Paulo'),
  services: z.array(ServiceSchema).max(50),
  portfolio: z.array(PortfolioItemSchema).max(30),
  availability: WeeklyAvailabilitySchema,
  /** `.default([])` permite ler perfis salvos na versão 1, que não tinham o campo. */
  blockedDates: z.array(BlockedDateSchema).max(120).default([]),
  /** Ajustes por data (prioridade sobre o padrão do dia da semana). */
  dayOverrides: z.array(DayOverrideSchema).max(120).default([]),
  activePromo: PromoSchema.nullable(),
  calendarSync: CalendarSyncSchema,
  bookingLeadTimeMin: z.number().int().min(0).max(7 * 24 * 60),
  slotStepMin: z.union([z.literal(15), z.literal(30), z.literal(60)]),
})

/* ------------------------------------------------------------------ */
/* Formulários (inputs) — validados ANTES de virar entidade            */
/* ------------------------------------------------------------------ */

export const PromoFormSchema = z
  .strictObject({
    type: PromoTypeSchema,
    title: safeText(3, 48, 'Título'),
    description: safeMultiline(160, 'Descrição'),
    discountPercent: z.number().int().min(0).max(90).nullable(),
    serviceId: IdSchema.nullable(),
    /** datetime-local do input (sem offset), apenas para "Horário Livre". */
    slotLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable(),
    durationHours: z.number().int().min(1).max(7 * 24),
  })
  .superRefine((f, ctx) => {
    if (f.type === 'horario_livre' && !f.slotLocal) {
      ctx.addIssue({ code: 'custom', path: ['slotLocal'], message: 'Escolha o horário livre.' })
    }
    if (f.type === 'promo_24h' && f.durationHours !== 24) {
      ctx.addIssue({ code: 'custom', path: ['durationHours'], message: 'Promo 24h dura exatamente 24 horas.' })
    }
  })

/**
 * Agendamento público (cliente final). O campo `website` é HONEYPOT:
 * invisível para humanos; se vier preenchido, é bot.
 */
export const BookingRequestSchema = z.strictObject({
  serviceId: IdSchema,
  start: IsoDateTimeSchema,
  clientName: safeText(2, 60, 'Nome'),
  clientPhone: PhoneE164Schema,
  notes: safeMultiline(300, 'Observações').default(''),
  website: z.string().max(0, 'bot'),
  /** Timestamp (ms) de quando o formulário foi aberto — envio em < 3s é suspeito. */
  formOpenedAt: z.number().int().positive(),
})

export const BookingSchema = z.strictObject({
  id: IdSchema,
  ownerId: IdSchema,
  serviceId: IdSchema,
  serviceName: safeText(2, 60, 'Serviço'),
  start: IsoDateTimeSchema,
  end: IsoDateTimeSchema,
  clientName: safeText(2, 60, 'Nome'),
  clientPhone: z.string().regex(E164_DIGITS_REGEX),
  notes: safeMultiline(300, 'Observações'),
  status: z.enum(['pending', 'confirmed', 'cancelled']),
  createdAt: IsoDateTimeSchema,
})

export const IcalUrlInputSchema = z.string().transform((v, ctx) => {
  const r = validateIcalUrl(v)
  if (!r.ok) {
    ctx.addIssue({ code: 'custom', message: r.reason })
    return z.NEVER
  }
  return r
})

/* ------------------------------------------------------------------ */
/* Planos e assinatura                                                 */
/* ------------------------------------------------------------------ */

export const PlanIdSchema = z.enum(['gratis', 'essencial', 'pro'])
export const BillingCycleSchema = z.enum(['mensal', 'anual'])

/**
 * Espelho LOCAL da assinatura. Em produção a fonte da verdade é a tabela `subscriptions`,
 * escrita só pelo webhook do gateway de pagamento. O cliente nunca "se dá" um plano.
 */
export const SubscriptionSchema = z.strictObject({
  plan: PlanIdSchema,
  cycle: BillingCycleSchema,
  status: z.enum(['active', 'trialing', 'past_due', 'canceled']),
  trialEndsAt: IsoDateTimeSchema.nullable(),
  currentPeriodEnd: IsoDateTimeSchema.nullable(),
  /** Datas de publicação de promoções (para o limite semanal). */
  promoHistory: z.array(IsoDateTimeSchema).max(200).default([]),
})

/** Perfil no formato antigo (expediente contínuo), para migração. */
export const LegacyProfileSchema = ProfileSchema.extend({ availability: LegacyWeeklyAvailabilitySchema })

/** Envelopes persistidos — versionados. v1 e v2 são migrados para v3 ao carregar. */
export const PersistedStateV1Schema = z.strictObject({
  version: z.literal(1),
  profile: LegacyProfileSchema,
  bookings: z.array(BookingSchema).max(2000),
})

export const PersistedStateV2Schema = z.strictObject({
  version: z.literal(2),
  profile: LegacyProfileSchema,
  bookings: z.array(BookingSchema).max(2000),
  subscription: SubscriptionSchema,
})

export const PersistedStateSchema = z.strictObject({
  version: z.literal(3),
  profile: ProfileSchema,
  bookings: z.array(BookingSchema).max(2000),
  subscription: SubscriptionSchema,
})

/* ------------------------------------------------------------------ */
/* Cadastro / login                                                    */
/* ------------------------------------------------------------------ */

export const ProfessionSchema = z.enum(['manicure', 'cabeleireiro', 'esteticista', 'barbeiro', 'maquiador', 'sobrancelha', 'outro'])

export const EmailSchema = z
  .string({ error: 'E-mail é obrigatório.' })
  .trim()
  .toLowerCase()
  .max(254, 'E-mail longo demais.')
  .pipe(z.email({ error: 'E-mail inválido.' }))

const COMMON_PASSWORDS = new Set([
  '1234567890', '12345678910', 'qwertyuiop', 'senha12345', 'senha123456', 'password123', 'brasil2026',
  'abcdefghij', 'iloveyou123', '0987654321', 'mudar12345', 'admin12345',
])

/** Política alinhada a NIST 800-63B: comprimento > complexidade arbitrária, bloqueio de senhas óbvias. */
export const PasswordSchema = z
  .string({ error: 'Senha é obrigatória.' })
  .min(10, 'Use pelo menos 10 caracteres.')
  .max(128, 'Senha longa demais.')
  .refine((v) => !COMMON_PASSWORDS.has(v.toLowerCase()), 'Essa senha é muito comum. Escolha outra.')
  .refine((v) => new Set(v).size >= 5, 'Senha muito repetitiva.')

export const SignUpSchema = z
  .strictObject({
    displayName: safeText(2, 60, 'Nome'),
    email: EmailSchema,
    password: PasswordSchema,
    profession: ProfessionSchema,
    whatsapp: PhoneE164Schema,
    city: safeText(2, 60, 'Cidade'),
    slug: SlugSchema,
    acceptTerms: z.literal(true, { error: 'Aceite os termos para continuar.' }),
    website: z.string().max(0, 'bot'), // honeypot
  })
  .superRefine((f, ctx) => {
    const local = f.email.split('@')[0] ?? ''
    if (local.length >= 4 && f.password.toLowerCase().includes(local)) {
      ctx.addIssue({ code: 'custom', path: ['password'], message: 'A senha não pode conter seu e-mail.' })
    }
  })

export const LoginSchema = z.strictObject({
  email: EmailSchema,
  password: z.string().min(1, 'Informe a senha.').max(128),
})

/** Usuário do modo demo local (em produção: Supabase Auth — nada disso fica no navegador). */
export const StoredUserSchema = z.strictObject({
  id: IdSchema,
  email: z.email(),
  passwordHash: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/),
  salt: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/),
  iterations: z.number().int().min(100_000),
  slug: SlugSchema,
  createdAt: IsoDateTimeSchema,
})

export const SessionSchema = z.strictObject({
  userId: IdSchema,
  expiresAt: z.number().int().positive(),
})

/** Utilitário: primeira mensagem de erro por caminho, para exibir no formulário. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_form'
    if (!(key in out)) out[key] = issue.message
  }
  return out
}
