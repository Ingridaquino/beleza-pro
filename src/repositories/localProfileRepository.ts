/**
 * Persistência local (MVP). Trocar por SupabaseProfileRepository mantendo a mesma interface.
 *
 * Sobre "storage seguro": localStorage é legível por qualquer script na mesma origem.
 * A proteção real vem da CSP (sem scripts de terceiros) + ausência de v-html.
 * Por isso NÃO guardamos aqui: tokens OAuth, refresh tokens ou senhas.
 * (O link iCal secreto fica aqui só no MVP offline; em produção ele vai para o servidor.)
 * Criptografar com WebCrypto e guardar a chave na mesma origem seria teatro de segurança.
 */
import { PersistedStateSchema, PersistedStateV1Schema, PersistedStateV2Schema } from '@/schemas'
import { migrateLegacyDay } from '@/utils/availability'
import { freeSubscription } from '@/services/billingService'
import type { Booking, PersistedState } from '@/types'
import { OwnershipError, StorageQuotaError, type BookingRepository, type ProfileRepository } from './types'

const KEY = (ownerId: string) => `belezapro:v1:state:${ownerId}`
const QUARANTINE_KEY = (ownerId: string) => `belezapro:v1:corrupted:${ownerId}`

function assertOwner(ownerId: string, state: PersistedState) {
  if (state.profile.ownerId !== ownerId) throw new OwnershipError()
  if (state.bookings.some((b) => b.ownerId !== ownerId)) throw new OwnershipError()
}

function setItem(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch (e) {
    if (e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22)) throw new StorageQuotaError()
    throw e
  }
}

export class LocalProfileRepository implements ProfileRepository, BookingRepository {
  async loadRaw(ownerId: string): Promise<string | null> {
    try {
      return localStorage.getItem(KEY(ownerId))
    } catch {
      return null
    }
  }

  async load(ownerId: string): Promise<PersistedState | null> {
    const raw = await this.loadRaw(ownerId)
    if (raw === null) return null
    // JSON.parse num try isolado + Zod estrito: nada não-validado sai daqui
    let json: unknown
    try {
      json = JSON.parse(raw)
    } catch {
      throw new SyntaxError('corrupted-json')
    }
    const parsed = PersistedStateSchema.safeParse(json)
    if (parsed.success) {
      assertOwner(ownerId, parsed.data)
      return parsed.data
    }
    // Migrações: v1 (sem assinatura) e v2 (expediente contínuo) → v3 (lista de horários + limite/dia)
    const v2 = PersistedStateV2Schema.safeParse(json)
    const v1 = v2.success ? null : PersistedStateV1Schema.safeParse(json)
    const legacy = v2.success ? v2.data : v1?.success ? { ...v1.data, subscription: freeSubscription() } : null
    if (!legacy) throw new TypeError('corrupted-schema')
    const migrated = PersistedStateSchema.parse({
      ...legacy,
      version: 3,
      profile: {
        ...legacy.profile,
        availability: legacy.profile.availability.map((d) => migrateLegacyDay(d, legacy.profile.slotStepMin)),
      },
    })
    assertOwner(ownerId, migrated)
    await this.save(ownerId, migrated)
    return migrated
  }

  async save(ownerId: string, state: PersistedState): Promise<void> {
    assertOwner(ownerId, state)
    // Valida antes de gravar: nunca persistir estado inválido
    const parsed = PersistedStateSchema.parse(state)
    setItem(KEY(ownerId), JSON.stringify(parsed))
  }

  async quarantine(ownerId: string, raw: string): Promise<void> {
    try {
      localStorage.setItem(QUARANTINE_KEY(ownerId), raw.slice(0, 1_000_000))
      localStorage.removeItem(KEY(ownerId))
    } catch {
      localStorage.removeItem(KEY(ownerId))
    }
  }

  async create(ownerId: string, booking: Booking): Promise<void> {
    if (booking.ownerId !== ownerId) throw new OwnershipError()
    const current = await this.load(ownerId)
    if (!current) throw new Error('Perfil não encontrado')
    await this.save(ownerId, { ...current, bookings: [...current.bookings, booking] })
  }
}

export const localRepository = new LocalProfileRepository()
