// features/aulas/holidayQueries.ts
// Feriados de uma janela: os nacionais (calculados) mais os que a academia
// marcou (org_holidays). Leitura com teto natural: uma academia marca poucos dias
// por ano, então `.select()` direto basta.
import type { createAdminClient } from '@/lib/supabase/server'
import { holidaysBetween, type HolidayMap } from '@/lib/aulas/holidays'

type AdminClient = ReturnType<typeof createAdminClient>

export interface OrgHolidayRow {
  date: string
  name: string
  /** O dia vem de um recesso da arena (org_holidays.recess_id preenchido). */
  recess?: boolean
}

/** Só os que a academia marcou, crus. A agenda do aluno recebe isto e calcula os nacionais. */
export async function getOrgHolidayRows(
  client: AdminClient,
  orgId: string,
  from: string,
  to: string,
): Promise<OrgHolidayRow[]> {
  const base = (cols: string) =>
    client.from('org_holidays').select(cols).eq('organization_id', orgId).gte('date', from).lte('date', to)

  let { data, error } = await base('date, name, recess_id')
  if (error) {
    // Código no ar antes da migração do recesso (coluna recess_id): sem este retorno o erro
    // derrubaria TAMBÉM os feriados que a academia já tinha marcado.
    ;({ data, error } = await base('date, name'))
  }
  // Sem a tabela (migração ainda não aplicada) os nacionais continuam valendo:
  // feriado nunca pode derrubar a agenda nem a geração.
  if (error) console.error('[getOrgHolidayRows] org_holidays falhou', { orgId, error: error.message })
  return ((data ?? []) as unknown as { date: string; name: string; recess_id?: string | null }[]).map((r) => ({
    date: r.date,
    name: r.name,
    ...(r.recess_id ? { recess: true } : {}),
  }))
}

export async function getHolidayMap(
  client: AdminClient,
  orgId: string,
  from: string,
  to: string,
): Promise<HolidayMap> {
  return holidaysBetween(from, to, await getOrgHolidayRows(client, orgId, from, to))
}
