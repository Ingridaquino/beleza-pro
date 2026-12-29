import { PersistedStateSchema } from '@/schemas'
import { freeSubscription } from '@/services/billingService'
import type { DayAvailability, PersistedState, Profession, Service, SignUp } from '@/types'
import { toDateKey } from '@/utils/slots'

/** IDs fixos (UUID v4 válidos) para o seed ser determinístico. */
const sid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const DEMO_OWNER_ID = sid(1)

/** Horários "redondos" que muitas profissionais usam: manhã + tarde, com almoço livre. */
const DEFAULT_TIMES = ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00']

const day = (weekday: number, enabled: boolean, times: string[] = DEFAULT_TIMES, maxBookings: number | null = null): DayAvailability => ({
  weekday,
  enabled,
  times: enabled ? times : [],
  maxBookings: enabled ? maxBookings : null,
})

export function buildSeedState(now = new Date()): PersistedState {
  const expires = new Date(now.getTime() + 20 * 60 * 60 * 1000)

  const raw: PersistedState = {
    version: 3,
    profile: {
      id: sid(2),
      ownerId: DEMO_OWNER_ID,
      slug: 'camila-rocha-nails',
      displayName: 'Camila Rocha',
      profession: 'Nail Designer',
      bio: 'Alongamento em fibra de vidro, esmaltação em gel e nail art autoral. 8 anos cuidando de unhas com material esterilizado em autoclave e atendimento com hora marcada. 💅',
      city: 'São Paulo',
      neighborhood: 'Vila Mariana',
      attendsAtHome: false,
      whatsapp: '5511999990000',
      instagram: 'camilarocha.nails',
      avatar: null,
      cover: null,
      accent: 'rose',
      timezone: 'America/Sao_Paulo',
      services: [
        { id: sid(10), name: 'Manicure tradicional', description: 'Cutilagem, lixamento e esmaltação comum.', category: 'Mãos', durationMin: 45, priceCents: 4000, priceFrom: false },
        { id: sid(11), name: 'Esmaltação em gel', description: 'Brilho e duração de até 21 dias. Inclui cutilagem.', category: 'Gel', durationMin: 60, priceCents: 8000, priceFrom: false },
        { id: sid(12), name: 'Alongamento em fibra de vidro', description: 'Formato e comprimento personalizados, acabamento natural.', category: 'Alongamento', durationMin: 150, priceCents: 18000, priceFrom: false },
        { id: sid(13), name: 'Manutenção de alongamento', description: 'Até 21 dias após a aplicação.', category: 'Alongamento', durationMin: 90, priceCents: 12000, priceFrom: false },
        { id: sid(14), name: 'Nail art', description: 'Valor por unha decorada. Consulte modelos no portfólio.', category: 'Nail Art', durationMin: 15, priceCents: 1000, priceFrom: true },
        { id: sid(15), name: 'Spa dos pés + pedicure', description: 'Esfoliação, hidratação e esmaltação.', category: 'Pés', durationMin: 60, priceCents: 6000, priceFrom: false },
      ],
      portfolio: [
        { id: sid(20), title: 'Francesinha reversa', category: 'Gel', image: null, placeholder: 'rose' },
        { id: sid(21), title: 'Almond nude', category: 'Alongamento', image: null, placeholder: 'amber' },
        { id: sid(22), title: 'Floral delicado', category: 'Nail Art', image: null, placeholder: 'fuchsia' },
        { id: sid(23), title: 'Baby boomer', category: 'Alongamento', image: null, placeholder: 'violet' },
        { id: sid(24), title: 'Cromado aurora', category: 'Nail Art', image: null, placeholder: 'sky' },
        { id: sid(25), title: 'Vermelho clássico', category: 'Gel', image: null, placeholder: 'emerald' },
      ],
      // Ter–Sex até 7 atendimentos/dia; sábado mais curto, até 5
      availability: [
        day(0, false),
        day(1, false),
        day(2, true, DEFAULT_TIMES, 7),
        day(3, true, DEFAULT_TIMES, 7),
        day(4, true, DEFAULT_TIMES, 7),
        day(5, true, [...DEFAULT_TIMES, '19:00'], 7),
        day(6, true, ['08:00', '09:00', '10:00', '11:00', '13:00', '14:00'], 5),
      ],
      // Exemplo de dia específico: véspera de evento com horários estendidos
      dayOverrides: [
        { date: toDateKey(new Date(now.getTime() + 5 * 86_400_000)), times: ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'], maxBookings: 10, note: 'Agenda estendida' },
      ],
      // Exemplo: uma folga daqui a 3 dias (aparece como "Folga" no seletor do cliente)
      blockedDates: [{ date: toDateKey(new Date(now.getTime() + 3 * 86_400_000)), reason: 'Folga' }],
      activePromo: {
        id: sid(30),
        type: 'promo_24h',
        title: '20% OFF no gel',
        description: 'Esmaltação em gel com 20% de desconto. Vagas limitadas!',
        discountPercent: 20,
        promoPriceCents: 6400,
        slotStart: null,
        serviceId: sid(11),
        createdAt: now.toISOString(),
        expiresAt: expires.toISOString(),
      },
      calendarSync: { provider: 'none', icalUrl: null, oauthConnected: false, lastSyncAt: null },
      bookingLeadTimeMin: 120,
      slotStepMin: 30,
    },
    bookings: [],
    subscription: freeSubscription(),
  }

  // O seed também passa pelo schema: se alguém editar com dado inválido, falha em dev.
  return PersistedStateSchema.parse(raw)
}

/* ------------------------------------------------------------------ */
/* Conta nova (cadastro)                                               */
/* ------------------------------------------------------------------ */

type ServiceTemplate = Omit<Service, 'id'>
const svc = (name: string, category: string, durationMin: number, priceCents: number, description = ''): ServiceTemplate => ({
  name, category, durationMin, priceCents, description, priceFrom: false,
})

/** Serviços iniciais por área — a profissional edita depois. */
const TEMPLATES: Record<Profession, { title: string; services: ServiceTemplate[] }> = {
  manicure: { title: 'Nail Designer', services: [svc('Manicure', 'Mãos', 45, 4000), svc('Esmaltação em gel', 'Gel', 60, 8000), svc('Pedicure', 'Pés', 50, 4500)] },
  cabeleireiro: { title: 'Cabeleireira', services: [svc('Corte', 'Corte', 60, 8000), svc('Escova', 'Finalização', 45, 6000), svc('Coloração', 'Cor', 120, 18000)] },
  esteticista: { title: 'Esteticista', services: [svc('Limpeza de pele', 'Facial', 90, 15000), svc('Drenagem linfática', 'Corporal', 60, 12000)] },
  barbeiro: { title: 'Barbeiro', services: [svc('Corte masculino', 'Corte', 40, 5000), svc('Barba', 'Barba', 30, 3500), svc('Corte + barba', 'Combo', 60, 8000)] },
  maquiador: { title: 'Maquiadora', services: [svc('Maquiagem social', 'Make', 60, 15000), svc('Maquiagem para noivas', 'Noivas', 120, 45000)] },
  sobrancelha: { title: 'Designer de sobrancelhas', services: [svc('Design de sobrancelhas', 'Design', 40, 5000), svc('Design com henna', 'Henna', 50, 6500)] },
  outro: { title: 'Profissional da beleza', services: [svc('Atendimento', 'Geral', 60, 8000)] },
}

export function buildNewAccountState(ownerId: string, form: SignUp): PersistedState {
  const tpl = TEMPLATES[form.profession]
  const raw: PersistedState = {
    version: 3,
    profile: {
      id: crypto.randomUUID(),
      ownerId,
      slug: form.slug,
      displayName: form.displayName,
      profession: tpl.title,
      bio: '',
      city: form.city,
      neighborhood: '',
      attendsAtHome: false,
      whatsapp: form.whatsapp,
      instagram: null,
      avatar: null,
      cover: null,
      accent: 'rose',
      timezone: 'America/Sao_Paulo',
      services: tpl.services.map((s) => ({ ...s, id: crypto.randomUUID() })),
      portfolio: [],
      availability: [day(0, false), day(1, true), day(2, true), day(3, true), day(4, true), day(5, true), day(6, true, ['09:00', '10:00', '11:00', '12:00', '13:00'])],
      blockedDates: [],
      dayOverrides: [],
      activePromo: null,
      calendarSync: { provider: 'none', icalUrl: null, oauthConnected: false, lastSyncAt: null },
      bookingLeadTimeMin: 120,
      slotStepMin: 30,
    },
    bookings: [],
    subscription: freeSubscription(),
  }
  return PersistedStateSchema.parse(raw)
}
