import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/billing/gatewayAccounts', () => ({ getConnectedMpToken: vi.fn(async () => null) }))

import { getDayAvailability } from './availabilityQuery'
import { getRentalOrgSettings, listRentableSpaces } from './settingsQuery'

function fakeClient(tables: Record<string, unknown[]>) {
  const from = (table: string) => {
    const rows = tables[table] ?? []
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'order', 'overlaps', 'in', 'not', 'gte', 'lte']) b[m] = () => b
    b.range = () => Promise.resolve({ data: rows, error: null })
    b.maybeSingle = () => Promise.resolve({ data: rows[0] ?? null, error: null })
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok)
    return b
  }
  return { from } as never
}

const space = (id: string, number: number, extra: object = {}) => ({
  id, organization_id: 'o1', number, kind: 'court', name: `Quadra ${number}`, sports: ['beach_tennis'],
  covered: number === 1, lighting: true, opening_hours: {}, photo_url: null, sort_order: number, is_active: true,
  rental_enabled: true, rental_durations: [60, 90], rental_step_minutes: 30, rental_payment_timing: 'on_booking',
  ...extra,
})
const price = (space_id: string, cents: number) => ({
  space_id, day_of_week: 1, start_time: '06:00:00', end_time: '24:00:00', price_per_hour_cents: cents,
})
const occ = (source_type: string, source_id: string, period: string, number: number, expires_at: string | null = null) => ({
  id: source_id, source_type, source_id, period, expires_at, spaces: { number },
})

// Segunda 2027-01-04. Em BRT: 18:00 = 21:00Z, 20:00 = 23:00Z.
const tables = {
  spaces: [space('s1', 1), space('s2', 2)],
  space_prices: [price('s1', 10000), price('s2', 12000)],
  space_occupancies: [
    occ('class_session', 'sess1', '["2027-01-04 21:00:00+00","2027-01-04 22:00:00+00")', 1),
    // hold vencido e ainda não varrido: não ocupa
    occ('rental', 'r1', '["2027-01-04 23:00:00+00","2027-01-05 00:00:00+00")', 1, '2020-01-01 00:00:00+00'),
  ],
  classes: [{ id: 'c1', name: 'Manhã', court: 2, day_of_week: 1, start_time: '08:00:00', end_time: '09:00:00' }],
  class_sessions: [],
  dayuse_recurrences: [],
  dayuse_slots: [],
  org_holidays: [],
  system_settings: [],
}
const now = new Date('2026-12-30T12:00:00Z')

describe('getDayAvailability', () => {
  const run = (over: object = {}) =>
    getDayAvailability(fakeClient(tables), 'o1', { date: '2027-01-04', durationMin: 60, sport: null, now, ...over })
  const at = (opts: Awaited<ReturnType<typeof run>>, start: string) => opts.find((o) => o.start === start)

  it('aula ocupa o espaço 1 às 18:00; só o 2 é oferecido', async () => {
    expect(at(await run(), '18:00')?.spaces.map((s) => s.number)).toEqual([2])
  })
  it('hold vencido não ocupa: os dois espaços às 20:00', async () => {
    expect(at(await run(), '20:00')?.spaces.map((s) => s.number)).toEqual([1, 2])
  })
  it('molde de turma sem sessão gerada ocupa o espaço 2 às 08:00', async () => {
    expect(at(await run(), '08:00')?.spaces.map((s) => s.number)).toEqual([1])
  })
  it('preço e fim vêm das faixas de cada espaço', async () => {
    const o = at(await run(), '20:00')!
    expect(o.end).toBe('21:00')
    expect(o.spaces.map((s) => s.priceCents)).toEqual([10000, 12000])
    expect(o.spaces[0]).toMatchObject({ covered: true, lighting: true, photoUrl: null, spaceId: 's1', name: 'Quadra 1' })
  })
  it('duração que o espaço não oferece, esporte diferente, data passada e fora do horizonte dão []', async () => {
    expect(await run({ durationMin: 120 })).toEqual([])
    expect(await run({ sport: 'padel' })).toEqual([])
    expect(await run({ date: '2026-12-29' })).toEqual([])
    expect(await run({ date: '2027-02-15' })).toEqual([])
  })
  it('com esporte, só espaços que o praticam', async () => {
    expect((await run({ sport: 'beach_tennis' })).length).toBeGreaterThan(0)
  })
  it('hoje perto da meia-noite BRT: não oferece o que passou', async () => {
    const late = new Date('2027-01-05T01:30:00Z') // 22:30 de 04/01 em BRT
    const out = await run({ now: late })
    expect(out.map((o) => o.start)).toEqual(['23:00'])
  })
})

describe('settingsQuery', () => {
  it('listRentableSpaces junta as faixas e converte 00:00 final em 24:00', async () => {
    const c = fakeClient({
      ...tables,
      space_prices: [{ ...price('s1', 10000), end_time: '00:00:00' }],
    })
    const [s1] = await listRentableSpaces(c, 'o1')
    expect(s1.bands).toEqual([{ dayOfWeek: 1, start: '06:00', end: '24:00', pricePerHourCents: 10000 }])
  })
  it('getRentalOrgSettings usa os padrões sem configuração', async () => {
    const out = await getRentalOrgSettings(fakeClient({ system_settings: [], organizations: [] }), 'o1')
    expect(out).toEqual({ studentDiscountPct: 0, horizonDays: 30, pixKey: null, pixOwner: null, mpToken: null, feePct: 0 })
  })
})
