// features/duelos/maintenance.test.ts
// O cron diário dos Duelos. O banco é um fake com estado: cada RPC da manutenção entrega o que
// ainda está "vencido" e o consome, como as funções de verdade (a segunda chamada não acha nada).
// O que se prova aqui é o lado TS: lotes até esvaziar, orçamento de tempo, quem é avisado, aviso
// só depois da mudança e uma vez só, e aviso que falha não derruba a passada.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/features/duelos/notify', () => ({ notifyDuel: vi.fn() }))

import * as Sentry from '@sentry/nextjs'
import { notifyDuel } from '@/features/duelos/notify'
import { runDuelosMaintenance } from './maintenance'

type Row = Record<string, unknown>

interface FakeState {
  seats: Row[]
  results: Row[]
  expiring: Row[]
  seasons: Array<{ season_id: string; starts_on: string; ends_on: string; status: string }>
  standings: Array<{ season_id: string; profile_id: string }>
  profiles: Array<{ profile_id: string; left_at: string | null }>
}

let state: FakeState
let rpcCalls: Array<{ fn: string; args: Row }>
let rpcError: Record<string, string>

function take(list: Row[], limit: number): Row[] {
  return list.splice(0, limit)
}

const fakeAdmin = {
  rpc(fn: string, args: Row) {
    rpcCalls.push({ fn, args })
    if (rpcError[fn]) return Promise.resolve({ data: null, error: { message: rpcError[fn] } })
    const limit = Number(args.p_limit ?? 1000)
    switch (fn) {
      case 'duel_expire_stale_seats':
        return Promise.resolve({ data: take(state.seats, limit), error: null })
      case 'duel_expire_stale_results':
        return Promise.resolve({ data: take(state.results, limit), error: null })
      case 'duel_mark_expiring':
        return Promise.resolve({ data: take(state.expiring, limit), error: null })
      case 'duel_close_seasons': {
        const today = String(args.p_today)
        const closed = state.seasons.filter((s) => s.status === 'active' && s.ends_on < today)
        for (const s of closed) s.status = 'closed'
        return Promise.resolve({
          data: closed.map(({ season_id, starts_on, ends_on }) => ({ season_id, starts_on, ends_on })),
          error: null,
        })
      }
    }
    return Promise.resolve({ data: null, error: { message: `rpc desconhecida ${fn}` } })
  },
  from(table: string) {
    const eqs: Array<[string, unknown]> = []
    let inFilter: [string, unknown[]] | null = null
    let isNull: string | null = null
    let range: [number, number] | null = null
    const rows = (): Row[] => {
      const base: Row[] = table === 'duel_standings' ? state.standings : table === 'duel_profiles' ? state.profiles : []
      let out = base.filter((r) => eqs.every(([c, v]) => r[c] === v))
      if (inFilter) {
        const [c, vs] = inFilter
        out = out.filter((r) => vs.includes(r[c]))
      }
      if (isNull) out = out.filter((r) => r[isNull as string] === null)
      if (range) out = out.slice(range[0], range[1] + 1)
      return out
    }
    const b = {
      select: () => b,
      eq: (c: string, v: unknown) => (eqs.push([c, v]), b),
      in: (c: string, vs: unknown[]) => ((inFilter = [c, vs]), b),
      is: (c: string) => ((isNull = c), b),
      order: () => b,
      range: (from: number, to: number) => ((range = [from, to]), b),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
        Promise.resolve({ data: rows(), error: null }).then(res, rej),
    }
    return b
  },
}
const admin = fakeAdmin as never

const NOW = new Date('2027-03-10T09:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(notifyDuel).mockResolvedValue(undefined)
  rpcCalls = []
  rpcError = {}
  state = { seats: [], results: [], expiring: [], seasons: [], standings: [], profiles: [] }
})

const notices = () => vi.mocked(notifyDuel).mock.calls.map((c) => c[1])

describe('runDuelosMaintenance', () => {
  it('vaga vencida e duelo sem vaga viva: conta e avisa o criador do duelo que expirou', async () => {
    state.seats = [
      { duel_id: 'du1', created_by: 'c1', seats_expired: 1, duel_expired: true },
      { duel_id: 'du2', created_by: 'c2', seats_expired: 1, duel_expired: false },
      { duel_id: 'du3', created_by: null, seats_expired: 0, duel_expired: true },
    ]
    const r = await runDuelosMaintenance(admin, NOW)
    expect(r).toMatchObject({ expiredSeats: 2, expiredDuels: 2, truncated: false })
    expect(notices()).toEqual([{ userIds: ['c1'], kind: 'expired', duelId: 'du1', params: { reason: 'seats' } }])
    const call = rpcCalls.find((c) => c.fn === 'duel_expire_stale_seats')
    expect(call?.args).toMatchObject({ p_now: NOW.toISOString() })
  })

  it('placar vencido: expira o duelo, avisa os jogadores e não pede ponto a ninguém', async () => {
    state.results = [{ duel_id: 'du9', player_ids: ['p1', 'p2'] }]
    const r = await runDuelosMaintenance(admin, NOW)
    expect(r.expiredResults).toBe(1)
    expect(r.expiredDuels).toBe(1)
    expect(notices()).toEqual([
      { userIds: ['p1', 'p2'], kind: 'expired', duelId: 'du9', params: { reason: 'result' } },
    ])
    // nenhuma chamada que pague ponto
    expect(rpcCalls.map((c) => c.fn)).not.toContain('duel_confirm_result')
  })

  it('aviso de 24h vai para quem a função devolveu, e não se repete na segunda passada', async () => {
    state.expiring = [
      { kind: 'result', item_id: 'r1', duel_id: 'du5', recipients: ['p2'] },
      { kind: 'seat', item_id: 's1', duel_id: 'du6', recipients: ['p3'] },
    ]
    const first = await runDuelosMaintenance(admin, NOW)
    expect(first.reminded).toBe(2)
    expect(notices()).toEqual([
      { userIds: ['p2'], kind: 'expiring', duelId: 'du5' },
      { userIds: ['p3'], kind: 'expiring', duelId: 'du6' },
    ])
    vi.mocked(notifyDuel).mockClear()
    const second = await runDuelosMaintenance(admin, NOW)
    expect(second.reminded).toBe(0)
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('rodar duas vezes seguidas altera e avisa uma vez só', async () => {
    state.seats = [{ duel_id: 'du1', created_by: 'c1', seats_expired: 1, duel_expired: true }]
    state.results = [{ duel_id: 'du9', player_ids: ['p1', 'p2'] }]
    state.expiring = [{ kind: 'result', item_id: 'r1', duel_id: 'du5', recipients: ['p2'] }]
    state.seasons = [{ season_id: 's4', starts_on: '2026-10-01', ends_on: '2026-12-31', status: 'active' }]
    state.standings = [{ season_id: 's4', profile_id: 'p1' }]
    state.profiles = [{ profile_id: 'p1', left_at: null }]

    const first = await runDuelosMaintenance(admin, NOW)
    expect(first).toEqual({
      expiredSeats: 1, expiredDuels: 2, expiredResults: 1, reminded: 1, seasonsClosed: 1, truncated: false,
    })
    expect(notifyDuel).toHaveBeenCalledTimes(4)

    vi.mocked(notifyDuel).mockClear()
    const second = await runDuelosMaintenance(admin, NOW)
    expect(second).toEqual({
      expiredSeats: 0, expiredDuels: 0, expiredResults: 0, reminded: 0, seasonsClosed: 0, truncated: false,
    })
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('chama em lotes até a função devolver vazio', async () => {
    state.results = Array.from({ length: 5 }, (_, i) => ({ duel_id: `du${i}`, player_ids: [`p${i}`] }))
    const r = await runDuelosMaintenance(admin, NOW, { batchSize: 2 })
    expect(r.expiredResults).toBe(5)
    const calls = rpcCalls.filter((c) => c.fn === 'duel_expire_stale_results')
    expect(calls).toHaveLength(4) // 2 + 2 + 1 + vazio
    expect(calls.every((c) => c.args.p_limit === 2)).toBe(true)
  })

  it('now = 2027-04-01T09:00Z fecha a temporada que terminou em 31/03 e avisa quem pontuou nela', async () => {
    state.seasons = [
      { season_id: 'q1', starts_on: '2027-01-01', ends_on: '2027-03-31', status: 'active' },
    ]
    state.standings = [
      { season_id: 'q1', profile_id: 'p1' },
      { season_id: 'q1', profile_id: 'p1' }, // duas linhas (esportes) da mesma pessoa
      { season_id: 'q1', profile_id: 'p2' },
      { season_id: 'q1', profile_id: 'p3' }, // saiu dos Duelos
      { season_id: 'q0', profile_id: 'p4' }, // outra temporada
    ]
    state.profiles = [
      { profile_id: 'p1', left_at: null },
      { profile_id: 'p2', left_at: null },
      { profile_id: 'p3', left_at: '2027-02-01T00:00:00Z' },
      { profile_id: 'p4', left_at: null },
    ]
    const r = await runDuelosMaintenance(admin, new Date('2027-04-01T09:00:00Z'))
    expect(r.seasonsClosed).toBe(1)
    expect(rpcCalls.find((c) => c.fn === 'duel_close_seasons')?.args).toEqual({ p_today: '2027-04-01' })
    const seasonNotices = notices().filter((n) => n.kind === 'season_closed')
    const recipients = seasonNotices.flatMap((n) => n.userIds).sort()
    expect(recipients).toEqual(['p1', 'p2'])
    expect(seasonNotices.every((n) => n.duelId === null)).toBe(true)
  })

  it('o dia da temporada é o de Brasília: 31/03 às 23h BRT (02h UTC de 01/04) não fecha o 1º trimestre', async () => {
    state.seasons = [{ season_id: 'q1', starts_on: '2027-01-01', ends_on: '2027-03-31', status: 'active' }]
    const r = await runDuelosMaintenance(admin, new Date('2027-04-01T02:00:00Z'))
    expect(r.seasonsClosed).toBe(0)
    expect(rpcCalls.find((c) => c.fn === 'duel_close_seasons')?.args).toEqual({ p_today: '2027-03-31' })
  })

  it('orçamento esgotado: para de chamar e responde truncated', async () => {
    state.results = Array.from({ length: 5 }, (_, i) => ({ duel_id: `du${i}`, player_ids: [`p${i}`] }))
    let t = 0
    // cada leitura do relógio avança 10 ms; o prazo acaba depois de poucas chamadas
    const r = await runDuelosMaintenance(admin, NOW, { batchSize: 1, deadline: 35, clock: () => (t += 10) })
    expect(r.truncated).toBe(true)
    expect(r.expiredResults).toBeLessThan(5)
    // a temporada também fica para a próxima passada
    expect(rpcCalls.map((c) => c.fn)).not.toContain('duel_close_seasons')
  })

  it('um aviso que falha não derruba a passada: vai para o Sentry e o resto segue', async () => {
    state.results = [
      { duel_id: 'du1', player_ids: ['p1'] },
      { duel_id: 'du2', player_ids: ['p2'] },
    ]
    vi.mocked(notifyDuel).mockRejectedValueOnce(new Error('push fora do ar'))
    const r = await runDuelosMaintenance(admin, NOW)
    expect(r.expiredResults).toBe(2)
    expect(notifyDuel).toHaveBeenCalledTimes(2)
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
  })

  it('uma etapa com erro não impede as outras, mas a passada termina em erro', async () => {
    rpcError.duel_expire_stale_seats = 'boom'
    state.results = [{ duel_id: 'du1', player_ids: ['p1'] }]
    await expect(runDuelosMaintenance(admin, NOW)).rejects.toThrow(/duel_expire_stale_seats: boom/)
    expect(notices()).toEqual([{ userIds: ['p1'], kind: 'expired', duelId: 'du1', params: { reason: 'result' } }])
    expect(rpcCalls.map((c) => c.fn)).toContain('duel_close_seasons')
  })
})
