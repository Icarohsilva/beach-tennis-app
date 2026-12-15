// features/aluguel/queries.ts
// Leituras de aluguel de quadra. Sem 'use server'.
import { brtToday } from '@/lib/utils/gridSchedule'
import { fetchAllPages } from '@/lib/supabase/paginate'
import type { AdminClient } from '@/features/espacos/queries'
import type { Rental } from '@/types'

export type BookerRental = Rental & { spaceName: string }

/**
 * Aluguéis `holding`/`confirmed` de quem está logado, de hoje (BRT) em diante, por data e
 * hora. Hold já vencido não entra: a ocupação dele deixou de valer, só a varredura
 * (cupom, carteira) ainda não passou.
 */
export async function listBookerRentals(
  client: AdminClient,
  orgId: string,
  userId: string,
  now: Date = new Date(),
): Promise<BookerRental[]> {
  const today = brtToday(now)
  const rows = await fetchAllPages<Rental & { spaces: { name: string } | { name: string }[] | null }>(
    (a, b) => client.from('rentals')
      .select('*, spaces(name)')
      .eq('organization_id', orgId)
      .eq('booker_id', userId)
      .in('status', ['holding', 'confirmed'])
      .gte('date', today)
      .order('date').order('start_time').order('id')
      .range(a, b),
    { label: 'aluguel/listBookerRentals' },
  )
  const nowMs = now.getTime()
  return rows
    .filter((r) => !(r.status === 'holding' && r.hold_until && new Date(r.hold_until).getTime() <= nowMs))
    .map(({ spaces, ...r }) => {
      const sp = Array.isArray(spaces) ? spaces[0] : spaces
      return { ...(r as Rental), spaceName: sp?.name ?? 'Quadra' }
    })
}
