// features/duelos/resultActions.test.ts
// Lançar, confirmar e contestar o placar. O admin é um fake mínimo: leituras de `duels`, `duel_seats`
// e `duel_points` por filtros `eq`, e as três RPCs falsas. A identidade vem de `getAuthUser` (mock).
import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = Record<string, unknown>
const db: Record<string, Row[]> = {}
let rpcCalls: Array<{ fn: string; args: Row }>
let rpcResult: { data: unknown; error: { message: string } | null }
let readError: string | null

const fakeAdmin = {
  from(table: string) {
    const filters: Array<[string, unknown]> = []
    const b = {
      select: () => b,
      eq: (c: string, v: unknown) => (filters.push([c, v]), b),
      maybeSingle: () => {
        if (readError) return Promise.resolve({ data: null, error: { message: readError } })
        const r = (db[table] ?? []).find((x) => filters.every(([c, v]) => x[c] === v))
        return Promise.resolve({ data: r ?? null, error: null })
      },
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => {
        if (readError) return Promise.resolve({ data: null, error: { message: readError } }).then(res, rej)
        const rows = (db[table] ?? []).filter((x) => filters.every(([c, v]) => x[c] === v))
        return Promise.resolve({ data: rows, error: null }).then(res, rej)
      },
    }
    return b
  },
  rpc(fn: string, args: Row) {
    rpcCalls.push({ fn, args })
    return Promise.resolve(rpcResult)
  },
}

vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => fakeAdmin, getAuthUser: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/features/duelos/notify', () => ({ notifyDuel: vi.fn() }))

import * as Sentry from '@sentry/nextjs'
import * as actions from './resultActions'
import { submitDuelResult, confirmDuelResult, contestDuelResult } from './resultActions'
import { getAuthUser } from '@/lib/supabase/server'
import { notifyDuel } from '@/features/duelos/notify'
import { DUEL_GENERIC_ERROR } from '@/lib/duelos/errors'

const ME = 'p1'
const D = '00000000-0000-4000-8000-00000000d001'

function addDuel(over: Row = {}) {
  db.duels.push({ id: D, status: 'scheduled', scoring_mode: 'tiebreak', scoring_target: 10, ...over })
}
/** Duplas: p1 e p2 no lado A, p3 e p4 no lado B. */
function addDoubles() {
  const ids: Array<[string, 'A' | 'B']> = [['p1', 'A'], ['p2', 'A'], ['p3', 'B'], ['p4', 'B']]
  for (const [id, side] of ids) db.duel_seats.push({ duel_id: D, profile_id: id, side, status: 'accepted' })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const t of ['duels', 'duel_seats', 'duel_points']) db[t] = []
  rpcCalls = []
  rpcResult = { data: null, error: null }
  readError = null
  vi.mocked(getAuthUser).mockResolvedValue({ id: ME } as never)
  vi.mocked(notifyDuel).mockResolvedValue(undefined)
})

const notified = () => vi.mocked(notifyDuel).mock.calls.map((c) => c[1])

describe('resultActions: só exporta ações assíncronas', () => {
  it('exports', () => {
    for (const v of Object.values(actions)) expect(typeof v).toBe('function')
    expect(Object.keys(actions).sort()).toEqual(['confirmDuelResult', 'contestDuelResult', 'submitDuelResult'])
  })
})

describe('submitDuelResult', () => {
  it('recusa placar inválido para o modo antes da RPC (tiebreak 10, 10 x 9)', async () => {
    addDuel()
    addDoubles()
    const r = await submitDuelResult(D, 10, 9)
    expect(r.error).toBeTruthy()
    expect(rpcCalls).toHaveLength(0)
  })

  it.each([[NaN, 3], [-1, 10], [10.5, 3], ['10' as unknown as number, 3]])('recusa %s x %s', async (a, b) => {
    addDuel()
    addDoubles()
    expect((await submitDuelResult(D, a, b)).error).toBeTruthy()
    expect(rpcCalls).toHaveLength(0)
  })

  it('sem login', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null as never)
    expect((await submitDuelResult(D, 10, 3)).error).toBeTruthy()
    expect(rpcCalls).toHaveLength(0)
  })

  it('quem não joga é recusado', async () => {
    addDuel()
    addDoubles()
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'stranger' } as never)
    const r = await submitDuelResult(D, 10, 3)
    expect(r.error).toBe('Só quem joga este duelo pode fazer isso.')
    expect(rpcCalls).toHaveLength(0)
  })

  it('grava pela RPC e avisa só o outro lado', async () => {
    addDuel()
    addDoubles()
    expect(await submitDuelResult(D, 10, 3)).toEqual({})
    expect(rpcCalls).toEqual([{ fn: 'duel_submit_result', args: { p_duel: D, p_by: ME, p_score_a: 10, p_score_b: 3 } }])
    const n = notified()
    expect(n).toHaveLength(1)
    expect(n[0].kind).toBe('result_to_confirm')
    expect([...n[0].userIds].sort()).toEqual(['p3', 'p4'])
  })

  it('erro da RPC vira mensagem; falha de aviso não derruba', async () => {
    addDuel()
    addDoubles()
    rpcResult = { data: null, error: { message: 'DUEL_NOT_SCHEDULED' } }
    expect((await submitDuelResult(D, 10, 3)).error).toContain('agendado')
    expect(notifyDuel).not.toHaveBeenCalled()
    rpcResult = { data: null, error: null }
    vi.mocked(notifyDuel).mockRejectedValue(new Error('push down'))
    expect(await submitDuelResult(D, 10, 3)).toEqual({})
    expect(Sentry.captureException).toHaveBeenCalled()
  })
})

describe('confirmDuelResult', () => {
  beforeEach(() => {
    addDuel({ status: 'awaiting_confirmation' })
    addDoubles()
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'p3' } as never)
  })

  it('DUEL_SAME_SIDE vira a mensagem exata', async () => {
    rpcResult = { data: null, error: { message: 'DUEL_SAME_SIDE' } }
    expect(await confirmDuelResult(D)).toEqual({ error: 'Quem lançou o placar não pode confirmá-lo.' })
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('avisa os quatro com os pontos de cada um e devolve os de quem confirmou', async () => {
    rpcResult = {
      data: [
        { profile_id: 'p1', points: 16, capped: false },
        { profile_id: 'p2', points: 16, capped: false },
        { profile_id: 'p3', points: 3, capped: false },
        { profile_id: 'p4', points: 0, capped: true },
      ],
      error: null,
    }
    expect(await confirmDuelResult(D)).toEqual({ points: 3 })
    expect(rpcCalls[0].fn).toBe('duel_confirm_result')
    expect(rpcCalls[0].args).toMatchObject({ p_duel: D, p_by: 'p3' })
    const n = notified()
    expect(n.map((x) => x.userIds[0]).sort()).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(n.every((x) => x.kind === 'result_confirmed')).toBe(true)
    expect(n.find((x) => x.userIds[0] === 'p1')?.params).toEqual({ points: 16 })
    expect(n.find((x) => x.userIds[0] === 'p4')?.params).toEqual({ points: 0 })
  })

  it('confirmação repetida (zero linhas): sucesso, sem novo aviso, com os pontos já pagos', async () => {
    rpcResult = { data: [], error: null }
    db.duel_points.push({ duel_id: D, profile_id: 'p3', points: 3 })
    expect(await confirmDuelResult(D)).toEqual({ points: 3 })
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('amistoso (zero linhas, sem extrato): sucesso sem pontos nem aviso', async () => {
    rpcResult = { data: [], error: null }
    expect(await confirmDuelResult(D)).toEqual({})
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('falha de aviso não vira erro', async () => {
    rpcResult = { data: [{ profile_id: 'p3', points: 3, capped: false }], error: null }
    vi.mocked(notifyDuel).mockRejectedValue(new Error('x'))
    expect(await confirmDuelResult(D)).toEqual({ points: 3 })
  })

  it('erro desconhecido da RPC vira o genérico; sem login e não jogador', async () => {
    rpcResult = { data: null, error: { message: 'boom' } }
    expect((await confirmDuelResult(D)).error).toBe(DUEL_GENERIC_ERROR)
    rpcResult = { data: null, error: { message: 'DUEL_NOT_A_PLAYER' } }
    expect((await confirmDuelResult(D)).error).toBe('Só quem joga este duelo pode fazer isso.')
    vi.mocked(getAuthUser).mockResolvedValue(null as never)
    expect((await confirmDuelResult(D)).error).toBeTruthy()
  })
})

describe('contestDuelResult', () => {
  beforeEach(() => {
    addDuel({ status: 'awaiting_confirmation' })
    addDoubles()
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'p3' } as never)
  })

  it('contesta pela RPC e avisa o lado de quem lançou', async () => {
    expect(await contestDuelResult(D)).toEqual({})
    expect(rpcCalls).toEqual([{ fn: 'duel_contest_result', args: { p_duel: D, p_by: 'p3' } }])
    const n = notified()
    expect(n[0].kind).toBe('result_contested')
    expect([...n[0].userIds].sort()).toEqual(['p1', 'p2'])
  })

  it('erros: mapeado, sem login, mesmo lado', async () => {
    rpcResult = { data: null, error: { message: 'DUEL_SAME_SIDE' } }
    expect((await contestDuelResult(D)).error).toBe('Quem lançou o placar não pode contestá-lo.')
    rpcResult = { data: null, error: { message: 'DUEL_RESULT_EXPIRED' } }
    expect((await contestDuelResult(D)).error).toContain('prazo')
    vi.mocked(getAuthUser).mockResolvedValue(null as never)
    expect((await contestDuelResult(D)).error).toBeTruthy()
  })
})

describe('duelId que não é uuid', () => {
  it.each(['duel-1', 'x', "1' or '1'='1"])('%j: "Duelo não encontrado." sem banco nem Sentry', async (bad) => {
    const from = vi.spyOn(fakeAdmin, 'from')
    expect(await submitDuelResult(bad, 10, 3)).toEqual({ error: 'Duelo não encontrado.' })
    expect(await confirmDuelResult(bad)).toEqual({ error: 'Duelo não encontrado.' })
    expect(await contestDuelResult(bad)).toEqual({ error: 'Duelo não encontrado.' })
    expect(from).not.toHaveBeenCalled()
    expect(rpcCalls).toHaveLength(0)
    expect(Sentry.captureException).not.toHaveBeenCalled()
    from.mockRestore()
  })
})
