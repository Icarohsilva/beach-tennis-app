// features/aluguel/queries.ts
// Leituras de aluguel de quadra. Sem 'use server'.
import { brtToday } from '@/lib/utils/gridSchedule'
import { fetchAllPages } from '@/lib/supabase/paginate'
import type { AdminClient } from '@/features/espacos/queries'
import type { Rental } from '@/types'
import { getOrgRefunds, getStudentRefunds, type AdminRefund, type StudentRefund } from '@/features/dayuse/refundQueries'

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

/** Nome do espaço para a tela: o cadastrado, ou "Espaço N" (nunca o número cru). */
function spaceNameOf(spaces: unknown): string {
  const sp = (Array.isArray(spaces) ? spaces[0] : spaces) as { name: string | null; number: number } | null | undefined
  return sp?.name?.trim() || (sp ? `Espaço ${sp.number}` : 'Quadra')
}

/**
 * Aluguéis da academia entre `from` e `to` (datas 'YYYY-MM-DD', inclusive), por data e
 * hora. Inclui cancelados e expirados: a dona precisa ver o que aconteceu; quem filtra por
 * estado é a tela. Paginado (`fetchAllPages`) e sempre escopado por `organization_id`.
 */
export async function listOrgRentals(
  client: AdminClient,
  orgId: string,
  i: { from: string; to: string },
): Promise<Array<Rental & { spaceName: string }>> {
  const rows = await fetchAllPages<Rental & { spaces: unknown }>(
    (a, b) => client.from('rentals')
      .select('*, spaces(name, number)')
      .eq('organization_id', orgId)
      .gte('date', i.from)
      .lte('date', i.to)
      .order('date').order('start_time').order('id')
      .range(a, b),
    { label: 'aluguel/listOrgRentals' },
  )
  return rows.map(({ spaces, ...r }) => ({ ...(r as Rental), spaceName: spaceNameOf(spaces) }))
}

export type RentalForAdmin = Rental & {
  spaceName: string
  bookerName: string | null
  refund: AdminRefund | null
  /** URL assinada (10 min) do comprovante no bucket privado. */
  receiptSignedUrl: string | null
  orgSlug: string | null
}

/**
 * A ficha do aluguel para a dona. Devolve null quando o aluguel não é DESTA academia: o
 * filtro por `organization_id` é a autorização (service role não tem RLS).
 */
export async function getRentalForAdmin(
  client: AdminClient,
  orgId: string,
  rentalId: string,
): Promise<RentalForAdmin | null> {
  const { data } = await client
    .from('rentals')
    .select('*, spaces(name, number), organizations(slug)')
    .eq('id', rentalId)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!data) return null
  const { spaces, organizations, ...rental } = data as Rental & { spaces: unknown; organizations: unknown }

  const [prof, refunds, signed] = await Promise.all([
    rental.booker_id
      ? client.from('profiles').select('full_name').eq('id', rental.booker_id).maybeSingle()
      : Promise.resolve({ data: null }),
    getOrgRefunds(client, orgId, { kind: 'rental', rentalId }),
    rental.receipt_url
      ? client.storage.from('payment-receipts').createSignedUrl(rental.receipt_url, 60 * 10)
      : Promise.resolve({ data: null }),
  ])
  return {
    ...(rental as Rental),
    spaceName: spaceNameOf(spaces),
    orgSlug: ((Array.isArray(organizations) ? organizations[0] : organizations) as { slug?: string } | null)?.slug ?? null,
    bookerName: (prof.data as { full_name: string } | null)?.full_name ?? null,
    refund: refunds.find((r) => r.rental_id === rental.id) ?? null,
    receiptSignedUrl: (signed.data as { signedUrl?: string } | null)?.signedUrl ?? null,
  }
}
