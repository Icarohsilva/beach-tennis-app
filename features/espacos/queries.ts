// features/espacos/queries.ts
// Leitura do cadastro de espaços. Sem 'use server': são funções chamadas por
// Server Components e actions, não endpoints.
import * as Sentry from '@sentry/nextjs'
import type { createAdminClient } from '@/lib/supabase/server'
import { fetchAllPages } from '@/lib/supabase/paginate'
import type { Space } from '@/types'

export type AdminClient = ReturnType<typeof createAdminClient>

/** Espaços da academia na ordem do cadastro (`sort_order`, depois `number`). */
export async function listSpaces(
  client: AdminClient,
  orgId: string,
  opts: { includeInactive?: boolean } = {},
): Promise<Space[]> {
  return fetchAllPages<Space>(
    (from, to) => {
      let q = client.from('spaces').select('*').eq('organization_id', orgId)
      if (!opts.includeInactive) q = q.eq('is_active', true)
      return q.order('sort_order').order('number').range(from, to)
    },
    { label: 'espacos/listSpaces' },
  )
}

/**
 * número -> nome, incluindo inativos: histórico de uso continua com rótulo.
 *
 * NUNCA lança: qualquer erro vira mapa vazio, e `spaceLabel` cai em "Espaço N". É só
 * rótulo, e é lido no meio de caminhos que não podem parar por ele — página pública do
 * day use, feed .ics, e `cancelDayUseSlotBookings`, que lê os nomes DEPOIS de cancelar as
 * reservas e abrir os estornos: um erro ali deixaria os alunos sem aviso, o horário ativo
 * e a nova tentativa sem reserva nenhuma para avisar. `listSpaces` continua lançando,
 * porque formulário precisa do cadastro de verdade.
 */
export async function getSpaceNames(client: AdminClient, orgId: string): Promise<Map<number, string>> {
  try {
    const rows = await fetchAllPages<{ number: number; name: string }>(
      (from, to) =>
        client
          .from('spaces')
          .select('number, name')
          .eq('organization_id', orgId)
          .order('number')
          .range(from, to),
      { label: 'espacos/getSpaceNames' },
    )
    return new Map(rows.map((r) => [r.number, r.name]))
  } catch (err) {
    console.error('[espacos/getSpaceNames] leitura falhou; rótulos caem em "Espaço N"', {
      orgId, error: err instanceof Error ? err.message : String(err),
    })
    Sentry.captureException(err, { tags: { feature: 'espacos' }, extra: { orgId } })
    return new Map()
  }
}
