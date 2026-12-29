import type { PlaceholderTone } from '@/types'

/** Classes estáticas (Tailwind precisa enxergar as strings completas no código). */
export const PLACEHOLDER_GRADIENT: Record<PlaceholderTone, string> = {
  rose: 'from-rose-200 via-pink-100 to-rose-300',
  fuchsia: 'from-fuchsia-200 via-pink-100 to-fuchsia-300',
  amber: 'from-amber-100 via-orange-50 to-amber-200',
  violet: 'from-violet-200 via-purple-100 to-violet-300',
  sky: 'from-sky-200 via-cyan-100 to-indigo-200',
  emerald: 'from-red-300 via-rose-200 to-red-400',
}

export const WEEKDAY_LABEL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] as const
export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (!h) return `${m} min`
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`
}
