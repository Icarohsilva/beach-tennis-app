// lib/billing/courtsAddon.ts
// Regra pura do adicional de quadras (aluguel). O acesso ao banco fica em
// courtsAddonAccess.ts; aqui só a decisão, para testar sem Supabase.
import { BRAND } from '@/lib/brand'

export type CourtsAddonStatus = 'none' | 'comped' | 'trial' | 'active' | 'cancelled'

export interface CourtsAddonState {
  status: CourtsAddonStatus
  trialEndsAt: string | null
}

export const COURTS_ADDON_REQUIRED_MESSAGE = `O aluguel de quadras é um adicional. Fale com a ${BRAND.name} para liberar.`

/**
 * O adicional está liberado? Cortesia e ativo, sempre; trial só até o instante do fim
 * (vencido NO instante já bloqueia) e trial sem data é tratado como vencido.
 */
export function courtsAddonActive(state: CourtsAddonState, now: Date): boolean {
  switch (state.status) {
    case 'comped':
    case 'active':
      return true
    case 'trial':
      return state.trialEndsAt !== null && new Date(state.trialEndsAt).getTime() > now.getTime()
    default:
      return false
  }
}
