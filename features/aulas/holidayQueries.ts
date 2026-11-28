// features/aulas/holidayQueries.ts
// Feriados de uma janela: os nacionais (calculados) mais os que a academia
// marcou (org_holidays). Leitura com teto natural: uma academia marca poucos dias
// por ano, então `.select()` direto basta.
import type { createAdminClient } from '@/lib/supabase/server'
import { holidaysBetween, type HolidayMap } from '@/lib/aulas/holidays'

type AdminClient = ReturnType<typeof createAdminClient>

/** Só os que a academia marcou, crus. A agenda do aluno recebe isto e calcula os nacionais. */
export async function getOrgHolidayRows(
  client: AdminClient,
  orgId: string,
  from: string,
  to: string,
): Promise<{ date: string; name: string }[]> {
  const { data, error } = await client
    .from('org_holidays')
    .select('date, name')
    .eq('organization_id', orgId)
    .gte('date', from)
    .lte('date', to)
  // Sem a tabela (migração ainda não aplicada) os nacionais continuam valendo:
  // feriado nunca pode derrubar a agenda nem a geração.
  if (error) console.error('[getOrgHolidayRows] org_holidays falhou', { orgId, error: error.message })
  return (data ?? []) as { date: string; name: string }[]
}

export async function getHolidayMap(
  client: AdminClient,
  orgId: string,
  from: string,
  to: string,
): Promise<HolidayMap> {
  return holidaysBetween(from, to, await getOrgHolidayRows(client, orgId, from, to))
}
