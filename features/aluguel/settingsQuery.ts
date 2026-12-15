// features/aluguel/settingsQuery.ts
// Configuração do aluguel de quadra: o que é da academia (system_settings) e os espaços
// alugáveis com as faixas de preço. Sem 'use server': chamadas por actions e páginas.
import { getConnectedMpToken } from '@/lib/billing/gatewayAccounts'
import { chunk, fetchAllPages, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import type { PriceBand } from '@/lib/aluguel/pricing'
import type { Space } from '@/types'
import type { AdminClient } from '@/features/espacos/queries'

export const DEFAULT_HORIZON_DAYS = 30

export interface RentalOrgSettings {
  studentDiscountPct: number
  horizonDays: number
  pixKey: string | null
  pixOwner: string | null
  mpToken: string | null
  feePct: number
}

async function readSettings(client: AdminClient, orgId: string, keys: string[]): Promise<Record<string, string>> {
  const { data } = await client
    .from('system_settings')
    .select('key, value')
    .eq('organization_id', orgId)
    .in('key', keys)
  return Object.fromEntries(((data ?? []) as { key: string; value: string }[]).map((s) => [s.key, s.value]))
}

function intOr(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw)
  return raw !== undefined && raw.trim() !== '' && Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

/** Só o horizonte de reserva: a disponibilidade não precisa do token do gateway. */
export async function getRentalHorizonDays(client: AdminClient, orgId: string): Promise<number> {
  const s = await readSettings(client, orgId, ['court_rental_horizon_days'])
  return intOr(s.court_rental_horizon_days, DEFAULT_HORIZON_DAYS, 1, 365)
}

export async function getRentalOrgSettings(client: AdminClient, orgId: string): Promise<RentalOrgSettings> {
  const [s, mpToken, org] = await Promise.all([
    readSettings(client, orgId, ['court_rental_student_discount_pct', 'court_rental_horizon_days', 'pix_key', 'pix_key_owner']),
    getConnectedMpToken(orgId),
    client.from('organizations').select('platform_fee_pct').eq('id', orgId).maybeSingle(),
  ])
  return {
    studentDiscountPct: intOr(s.court_rental_student_discount_pct, 0, 0, 100),
    horizonDays: intOr(s.court_rental_horizon_days, DEFAULT_HORIZON_DAYS, 1, 365),
    pixKey: s.pix_key?.trim() || null,
    pixOwner: s.pix_key_owner?.trim() || null,
    mpToken,
    feePct: Number((org.data as { platform_fee_pct?: number } | null)?.platform_fee_pct ?? 0),
  }
}

interface PriceRow {
  space_id: string; day_of_week: number; start_time: string; end_time: string; price_per_hour_cents: number
}

/** 'HH:MM:SS' -> 'HH:MM'; fim '00:00' (meia-noite) vira '24:00'. */
function bandEnd(t: string): string {
  const v = t.slice(0, 5)
  return v === '00:00' ? '24:00' : v
}

/** Espaços alugáveis (quadra ativa com aluguel ligado), com as faixas de preço de cada um. */
export async function listRentableSpaces(
  client: AdminClient,
  orgId: string,
): Promise<Array<Space & { bands: PriceBand[] }>> {
  const spaces = await fetchAllPages<Space>(
    (a, b) => client.from('spaces').select('*')
      .eq('organization_id', orgId).eq('kind', 'court').eq('is_active', true).eq('rental_enabled', true)
      .order('sort_order').order('number').range(a, b),
    { label: 'aluguel/rentableSpaces' },
  )
  const bands = new Map<string, PriceBand[]>()
  for (const ids of chunk(spaces.map((s) => s.id), IN_CHUNK_SIZE)) {
    const rows = await fetchAllPages<PriceRow>(
      (a, b) => client.from('space_prices')
        .select('space_id, day_of_week, start_time, end_time, price_per_hour_cents')
        .in('space_id', ids).order('id').range(a, b),
      { label: 'aluguel/spacePrices' },
    )
    for (const r of rows) {
      const list = bands.get(r.space_id) ?? []
      list.push({
        dayOfWeek: r.day_of_week, start: r.start_time.slice(0, 5), end: bandEnd(r.end_time),
        pricePerHourCents: r.price_per_hour_cents,
      })
      bands.set(r.space_id, list)
    }
  }
  return spaces.map((s) => ({ ...s, bands: bands.get(s.id) ?? [] }))
}

export type SpaceWithBands = Space & { bands: PriceBand[] }

/**
 * Todas as quadras ativas, alugáveis ou não, com as faixas: é o que o painel de preços
 * precisa para LIGAR o aluguel (a vitrine usa `listRentableSpaces`, que só traz as ligadas).
 */
export async function listCourtSpacesWithBands(client: AdminClient, orgId: string): Promise<SpaceWithBands[]> {
  const spaces = await fetchAllPages<Space>(
    (a, b) => client.from('spaces').select('*')
      .eq('organization_id', orgId).eq('kind', 'court').eq('is_active', true)
      .order('sort_order').order('number').range(a, b),
    { label: 'aluguel/courtSpaces' },
  )
  const bands = new Map<string, PriceBand[]>()
  for (const ids of chunk(spaces.map((s) => s.id), IN_CHUNK_SIZE)) {
    const rows = await fetchAllPages<PriceRow>(
      (a, b) => client.from('space_prices')
        .select('space_id, day_of_week, start_time, end_time, price_per_hour_cents')
        .in('space_id', ids).order('id').range(a, b),
      { label: 'aluguel/spacePricesAll' },
    )
    for (const r of rows) {
      const list = bands.get(r.space_id) ?? []
      list.push({
        dayOfWeek: r.day_of_week, start: r.start_time.slice(0, 5), end: bandEnd(r.end_time),
        pricePerHourCents: r.price_per_hour_cents,
      })
      bands.set(r.space_id, list)
    }
  }
  return spaces.map((s) => ({ ...s, bands: bands.get(s.id) ?? [] }))
}

export interface RentalCouponRow {
  id: string
  code: string
  kind: 'percent' | 'fixed'
  value: number
  valid_from: string | null
  valid_until: string | null
  max_uses: number | null
  uses: number
  is_active: boolean
}

export async function listRentalCoupons(client: AdminClient, orgId: string): Promise<RentalCouponRow[]> {
  return fetchAllPages<RentalCouponRow>(
    (a, b) => client.from('rental_coupons')
      .select('id, code, kind, value, valid_from, valid_until, max_uses, uses, is_active')
      .eq('organization_id', orgId).order('created_at', { ascending: false }).order('id').range(a, b),
    { label: 'aluguel/coupons' },
  )
}

/** Faixas de preço de UM espaço da academia (vazio se não tem faixa ou o espaço não é dela). */
export async function getSpaceBands(client: AdminClient, orgId: string, spaceId: string): Promise<PriceBand[]> {
  const { data } = await client
    .from('space_prices')
    .select('day_of_week, start_time, end_time, price_per_hour_cents')
    .eq('organization_id', orgId)
    .eq('space_id', spaceId)
  return ((data ?? []) as Omit<PriceRow, 'space_id'>[]).map((r) => ({
    dayOfWeek: r.day_of_week,
    start: r.start_time.slice(0, 5),
    end: bandEnd(r.end_time),
    pricePerHourCents: r.price_per_hour_cents,
  }))
}
