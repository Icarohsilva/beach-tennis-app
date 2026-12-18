// lib/billing/courtsAddonAccess.ts
// A checagem ÚNICA do adicional de quadras. Telas, rotas e actions do aluguel passam por
// aqui; a fase 7 troca a cortesia por cobrança sem mexer nos chamadores.
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/server'
import {
  COURTS_ADDON_REQUIRED_MESSAGE,
  courtsAddonActive,
  type CourtsAddonStatus,
} from './courtsAddon'

// Service role (a tabela não é exposta ao cliente). cache(): layout, página e action do
// mesmo request consultam uma vez só. Sem linha de assinatura → bloqueado.
export const hasCourtsAddon = cache(async function hasCourtsAddon(orgId: string): Promise<boolean> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('platform_subscriptions')
    .select('courts_addon_status, courts_addon_trial_ends_at')
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!data) return false
  return courtsAddonActive(
    {
      status: data.courts_addon_status as CourtsAddonStatus,
      trialEndsAt: data.courts_addon_trial_ends_at as string | null,
    },
    new Date(),
  )
})

/** null quando liberado; senão a mensagem para a action devolver como `error`. */
export async function courtsAddonError(orgId: string): Promise<string | null> {
  return (await hasCourtsAddon(orgId)) ? null : COURTS_ADDON_REQUIRED_MESSAGE
}
