/**
 * authStore — sessão da profissional. Orquestra authService + profileStore.
 * Em produção, troque as chamadas do authService por Supabase Auth mantendo esta API.
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { buildNewAccountState, DEMO_OWNER_ID } from '@/data/seed'
import * as auth from '@/services/authService'
import type { Result } from '@/types'
import { useProfileStore } from './profileStore'

type FormResult = Result<true, Record<string, string>>

/** Slug da página de exemplo — não pode ser usado por contas novas. */
export const DEMO_SLUG = 'camila-rocha-nails'
const RESERVED = [DEMO_SLUG]

export const useAuthStore = defineStore('auth', () => {
  const userId = ref<string | null>(null)
  const isLoggedIn = computed(() => userId.value !== null)

  /** Só restaura a sessão. Quem decide qual perfil carregar é a rota (cliente × profissional). */
  function restore() {
    userId.value = auth.getSession()?.userId ?? null
  }

  /** Visão da cliente: encontra a conta pelo endereço público. Em produção: RPC `get_public_profile(slug)`. */
  function ownerIdForSlug(slug: string): string | null {
    return slug === DEMO_SLUG ? DEMO_OWNER_ID : auth.findUserIdBySlug(slug)
  }

  async function register(input: unknown): Promise<FormResult> {
    const r = await auth.signUp(input, RESERVED)
    if (!r.ok) return r
    userId.value = r.value.user.id
    await useProfileStore().loadOwner(r.value.user.id, buildNewAccountState(r.value.user.id, r.value.data))
    return { ok: true, value: true }
  }

  async function login(input: unknown): Promise<FormResult> {
    const r = await auth.signIn(input)
    if (!r.ok) return r
    userId.value = r.value.id
    await useProfileStore().loadOwner(r.value.id)
    return { ok: true, value: true }
  }

  async function logout() {
    auth.signOut()
    userId.value = null
  }

  return { userId, isLoggedIn, restore, ownerIdForSlug, register, login, logout, isSlugTaken: (s: string) => auth.isSlugTaken(s, RESERVED) }
})
