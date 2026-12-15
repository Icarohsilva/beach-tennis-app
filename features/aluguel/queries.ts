// features/aluguel/queries.ts
// Leituras de aluguel de quadra. Sem 'use server'.
import { brtToday } from '@/lib/utils/gridSchedule'
import { fetchAllPages } from '@/lib/supabase/paginate'
import type { AdminClient } from '@/features/espacos/queries'
import type { Rental } from '@/types'
import { getStudentRefunds, type StudentRefund } from '@/features/dayuse/refundQueries'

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
  const nowHHMM = new Date(nowMs - 3 * 3600 * 1000).toISOString().slice(11, 16) // BRT = UTC-3
  return rows
    .filter((r) => !(r.date === today && r.end_time.slice(0, 5) !== '00:00' && r.end_time.slice(0, 5) <= nowHHMM))
    .filter((r) => !(r.status === 'holding' && r.hold_until && new Date(r.hold_until).getTime() <= nowMs))
    .map(({ spaces, ...r }) => {
      const sp = Array.isArray(spaces) ? spaces[0] : spaces
      return { ...(r as Rental), spaceName: sp?.name ?? 'Quadra' }
    })
}

/** Mesma regra da vitrine (app/arenas/[slug]/page.tsx): ativa, listada e com cidade. */
export async function isArenaPublic(client: AdminClient, orgId: string): Promise<boolean> {
  const { data } = await client.from('organizations').select('status, is_listed, city').eq('id', orgId).maybeSingle()
  const o = data as { status: string; is_listed: boolean; city: string | null } | null
  return !!o && o.status === 'active' && o.is_listed && !!o.city
}

export type RentalForBooker = Rental & {
  spaceName: string
  orgName: string
  orgSlug: string
  pixKey: string | null
  pixOwner: string | null
  refund: StudentRefund | null
}

/**
 * A reserva de quem está logado, com o que a ficha precisa (espaço, arena, chave PIX da
 * arena e o estorno dela). Devolve null quando o aluguel não é de `userId`: o filtro por
 * `booker_id` é a autorização (service role não tem RLS), e quem tenta o id de outra
 * pessoa recebe o mesmo 404 de um id que não existe.
 */
export async function getRentalForBooker(
  client: AdminClient,
  rentalId: string,
  userId: string,
): Promise<RentalForBooker | null> {
  const { data } = await client
    .from('rentals')
    .select('*, spaces(name, number), organizations(name, slug)')
    .eq('id', rentalId)
    .eq('booker_id', userId)
    .maybeSingle()
  if (!data) return null
  const { spaces, organizations, ...rental } = data as Rental & {
    spaces: { name: string | null; number: number } | { name: string | null; number: number }[] | null
    organizations: { name: string; slug: string } | { name: string; slug: string }[] | null
  }
  const sp = Array.isArray(spaces) ? spaces[0] : spaces
  const org = Array.isArray(organizations) ? organizations[0] : organizations

  const { data: settings } = await client
    .from('system_settings')
    .select('key, value')
    .eq('organization_id', rental.organization_id)
    .in('key', ['pix_key', 'pix_key_owner'])
  const byKey = new Map(((settings ?? []) as { key: string; value: string | null }[]).map((r) => [r.key, r.value?.trim() || null]))

  const refunds = await getStudentRefunds(client, { studentId: userId, orgId: rental.organization_id })
  const refund = refunds.find((r) => r.rental_id === rental.id) ?? null

  return {
    ...(rental as Rental),
    spaceName: sp?.name?.trim() || (sp ? `Espaço ${sp.number}` : 'Quadra'),
    orgName: org?.name ?? '',
    orgSlug: org?.slug ?? '',
    pixKey: byKey.get('pix_key') ?? null,
    pixOwner: byKey.get('pix_key_owner') ?? null,
    refund,
  }
}
