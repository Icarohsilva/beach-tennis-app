// features/aulas/recessQueries.ts
// Os recessos que a tela de Configurações lista: os que ainda não acabaram, com quantas
// aulas do período seguem agendadas (se sobrou alguma, o cancelamento não terminou).
import type { createAdminClient } from '@/lib/supabase/server'
import { addDaysStr } from '@/lib/utils/gridSchedule'

type AdminClient = ReturnType<typeof createAdminClient>

export interface RecessRow {
  id: string
  name: string
  start: string
  end: string
  /** Aulas ainda agendadas dentro do período (>0 = o cancelamento precisa continuar). */
  pendingSessions: number
}

export async function getUpcomingRecesses(client: AdminClient, orgId: string, today: string): Promise<RecessRow[]> {
  const { data, error } = await client
    .from('org_recesses')
    .select('id, name, start_date, end_date')
    .eq('organization_id', orgId)
    .gte('end_date', today)
    .order('start_date', { ascending: true })
  // Migração ainda não aplicada: a tela mostra a lista vazia em vez de quebrar a página.
  if (error) {
    console.error('[getUpcomingRecesses] org_recesses falhou', { orgId, error: error.message })
    return []
  }
  const rows = (data ?? []) as { id: string; name: string; start_date: string; end_date: string }[]

  return Promise.all(
    rows.map(async (r) => {
      // A partir de AMANHÃ: a aula de hoje que já começou segue "agendada" até o cron fechar o
      // dia e nunca é cancelada pelo recesso, então contá-la deixaria o "falta continuar" aceso.
      const from = r.start_date > today ? r.start_date : addDaysStr(today, 1)
      const { count } = await client
        .from('class_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', orgId)
        .eq('status', 'scheduled')
        .gte('session_date', from)
        .lte('session_date', r.end_date)
      return { id: r.id, name: r.name, start: r.start_date, end: r.end_date, pendingSessions: count ?? 0 }
    }),
  )
}
