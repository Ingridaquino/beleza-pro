import type { Booking, PersistedState } from '@/types'

/**
 * Contrato da camada de dados. TODA mutação exige `ownerId` explícito:
 * - Local: conferido contra o dono do estado carregado (assertOwner).
 * - Supabase: o mesmo ownerId é comparado com auth.uid() pelas políticas RLS
 *   (supabase/migrations/001_init_rls.sql). Nunca confie em ownerId vindo do cliente sem RLS.
 */
export interface ProfileRepository {
  load(ownerId: string): Promise<PersistedState | null>
  save(ownerId: string, state: PersistedState): Promise<void>
  /** Guarda o JSON corrompido para diagnóstico e libera a chave principal. */
  quarantine(ownerId: string, raw: string): Promise<void>
  loadRaw(ownerId: string): Promise<string | null>
}

export interface BookingRepository {
  /** Público (cliente final): no backend, isto é uma RPC/Edge Function com rate limit, não um INSERT direto. */
  create(ownerId: string, booking: Booking): Promise<void>
}

export class OwnershipError extends Error {
  constructor() {
    super('Operação negada: recurso pertence a outro usuário.')
    this.name = 'OwnershipError'
  }
}

export class StorageQuotaError extends Error {
  constructor() {
    super('Espaço local esgotado. Remova algumas fotos.')
    this.name = 'StorageQuotaError'
  }
}
