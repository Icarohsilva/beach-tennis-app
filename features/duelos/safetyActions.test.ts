// features/duelos/safetyActions.test.ts
// Bloquear, denunciar e moderar. O cliente do Supabase é um banco em memória com filtros de
// verdade (eq, neq, in, is, gt) e uma `rpc` que simula `duel_block_player`: o que a RPC faz no banco
// (travas, cancelamento) é provado em tests/sql/duelos.test.sql; aqui se prova o que a ACTION faz
// com a entrada e com a resposta (recusas antes da RPC, aviso best-effort, permissões).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

type Row = Record<string, unknown>
type DbError = { message: string }

const db: Record<string, Row[]> = {}
let fail: { table: string; op: string; message: string } | null
let rpcCalls: Array<{ fn: string; args: Row }>
let rpcResult: { data: unknown; error: DbError | null }

function resetDb() {
  for (const k of Object.keys(db)) delete db[k]
  db.profiles = []
  db.duel_profiles = []
  db.duels = []
  db.duel_seats = []
  db.duel_reports = []
  db.platform_admin_audit_log = []
  fail = null
  rpcCalls = []
  rpcResult = { data: [], error: null }
}

function project(row: Row, cols: string | undefined): Row {
  if (!cols || cols.trim() === '*') return { ...row }
  const out: Row = {}
  for (const c of cols.split(',').map((s) => s.trim())) out[c] = row[c]
  return out
}

function makeBuilder(table: string) {
  let op: 'select' | 'update' | 'insert' = 'select'
  let payload: Row = {}
  let cols: string | undefined
  let returning = false
  let head = false
  let max = Infinity
  let maybe = false
  const filters: Array<(r: Row) => boolean> = []

  const run = (): { data: Row[] | Row | null; error: DbError | null; count?: number } => {
    if (fail && fail.table === table && fail.op === op) return { data: null, error: { message: fail.message } }
    const rows = (db[table] ??= [])
    if (op === 'select') {
      const found = rows.filter((r) => filters.every((f) => f(r)))
      if (head) return { data: null, error: null, count: found.length }
      const out = found.slice(0, max).map((r) => project(r, cols))
      return { data: maybe ? (out[0] ?? null) : out, error: null }
    }
    if (op === 'update') {
      const hit = rows.filter((r) => filters.every((f) => f(r)))
      for (const r of hit) Object.assign(r, payload)
      return { data: returning ? hit.map((r) => project(r, cols)) : null, error: null }
    }
    // o default do banco (`duel_reports.status default 'novo'`)
    const defaults: Row = table === 'duel_reports' ? { status: 'novo' } : {}
    const row = { id: `${table}-${rows.length + 1}`, ...defaults, ...payload }
    rows.push(row)
    return { data: returning ? [project(row, cols)] : null, error: null }
  }

  const b = {
    select(c?: string, o?: { head?: boolean }) {
      if (op === 'select') {
        cols = c
        head = !!o?.head
      } else {
        returning = true
        cols = c
      }
      return b
    },
    update(p: Row) { op = 'update'; payload = p; return b },
    insert(p: Row) { op = 'insert'; payload = p; return b },
    eq(col: string, v: unknown) { filters.push((r) => r[col] === v); return b },
    neq(col: string, v: unknown) { filters.push((r) => r[col] !== v); return b },
    in(col: string, vs: unknown[]) { filters.push((r) => vs.includes(r[col])); return b },
    is(col: string, v: unknown) { filters.push((r) => (r[col] ?? null) === v); return b },
    gt(col: string, v: string) { filters.push((r) => r[col] != null && String(r[col]) > v); return b },
    limit(n: number) { max = n; return b },
    maybeSingle() { maybe = true; return b },
    then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
      try { return Promise.resolve(run()).then(resolve, reject) } catch (e) { return Promise.reject(e).then(resolve, reject) }
    },
  }
  return b
}

const fakeAdmin = {
  from: (table: string) => makeBuilder(table),
  rpc: (fn: string, args: Row) => {
    rpcCalls.push({ fn, args })
    return Promise.resolve(rpcResult)
  },
}

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => fakeAdmin,
  getAuthUser: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/features/duelos/notify', () => ({ notifyDuel: vi.fn() }))

import { createHash } from 'crypto'
import * as Sentry from '@sentry/nextjs'
import * as actions from './safetyActions'
import { blockPlayer, reportDuelPlayer, removeFromDuelos, markDuelReportRead } from './safetyActions'
import { getAuthUser } from '@/lib/supabase/server'
import { notifyDuel } from '@/features/duelos/notify'
import { DUEL_ERROR_MESSAGES } from '@/lib/duelos/errors'

/** Id de fixture com forma de uuid (as actions recusam o que não é uuid antes do banco). Mesmo nome, mesmo id. */
function uid(name: string): string {
  const h = createHash('md5').update(name).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

const ME = uid('user-me')
const OPP = uid('user-opp')
const OTHER = uid('user-other')
const ADMIN = uid('user-admin')

const statusOf = (id: string) => db.duels.find((d) => d.id === id)?.status

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  resetDb()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-15T15:00:00Z'))
  vi.mocked(getAuthUser).mockResolvedValue({ id: ME } as never)
  vi.mocked(notifyDuel).mockResolvedValue(undefined)
  db.profiles = [
    { id: ME, is_platform_admin: false },
    { id: OPP, is_platform_admin: false },
    { id: OTHER, is_platform_admin: false },
    { id: ADMIN, is_platform_admin: true },
  ]
})

afterEach(() => {
  vi.useRealTimers()
})

describe('safetyActions: só exporta ações assíncronas', () => {
  it('tudo exportado do arquivo use server é função (vira endpoint)', () => {
    for (const [name, value] of Object.entries(actions)) expect(typeof value, name).toBe('function')
    expect(Object.keys(actions).sort()).toEqual(['blockPlayer', 'markDuelReportRead', 'removeFromDuelos', 'reportDuelPlayer'])
  })
})

describe('blockPlayer', () => {
  it('sem login recusa e não chama a RPC', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    const r = await blockPlayer(OPP)
    expect(r.error).toBeTruthy()
    expect(rpcCalls).toHaveLength(0)
  })

  it('bloquear a si mesmo é recusado antes da RPC', async () => {
    const r = await blockPlayer(ME)
    expect(r.error).toBe(DUEL_ERROR_MESSAGES.DUEL_SELF_BLOCK)
    expect(rpcCalls).toHaveLength(0)
  })

  it('jogador que não existe (ou id inválido) é recusado antes da RPC', async () => {
    expect((await blockPlayer(uid('nao-existe'))).error).toBe(DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND)
    expect((await blockPlayer('' as never)).error).toBe(DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND)
    expect((await blockPlayer(42 as never)).error).toBe(DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND)
    expect(rpcCalls).toHaveLength(0)
  })

  it('chama a RPC com a identidade da SESSÃO e avisa os outros jogadores de cada duelo cancelado (scheduled)', async () => {
    rpcResult = {
      data: [
        { cancelled_duel: uid('d1'), notify_ids: [OPP] },
        { cancelled_duel: uid('d2'), notify_ids: [OPP, OTHER] },
      ],
      error: null,
    }
    const r = await blockPlayer(OPP)
    expect(r).toEqual({})
    expect(rpcCalls).toEqual([{ fn: 'duel_block_player', args: { p_by: ME, p_target: OPP } }])
    expect(notifyDuel).toHaveBeenCalledTimes(2)
    const calls = vi.mocked(notifyDuel).mock.calls.map(([, input]) => input)
    expect(calls).toContainEqual({ userIds: [OPP], kind: 'cancelled', duelId: uid('d1') })
    expect(calls).toContainEqual({ userIds: [OPP, OTHER], kind: 'cancelled', duelId: uid('d2') })
  })

  it('duelo cancelado sem ninguém a avisar não dispara aviso; sem duelo, só bloqueia', async () => {
    rpcResult = { data: [{ cancelled_duel: uid('d1'), notify_ids: [] }], error: null }
    expect(await blockPlayer(OPP)).toEqual({})
    rpcResult = { data: [], error: null }
    expect(await blockPlayer(OPP)).toEqual({})
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('falha do aviso não falha o bloqueio: vai para o Sentry', async () => {
    rpcResult = { data: [{ cancelled_duel: uid('d1'), notify_ids: [OPP] }], error: null }
    vi.mocked(notifyDuel).mockRejectedValue(new Error('push caiu'))
    const r = await blockPlayer(OPP)
    expect(r).toEqual({})
    expect(Sentry.captureException).toHaveBeenCalled()
  })

  it('erro da RPC vira texto em português (código conhecido) ou o genérico', async () => {
    rpcResult = { data: null, error: { message: 'DUEL_SELF_BLOCK' } }
    expect((await blockPlayer(OPP)).error).toBe(DUEL_ERROR_MESSAGES.DUEL_SELF_BLOCK)
    rpcResult = { data: null, error: { message: 'connection reset' } }
    const r = await blockPlayer(OPP)
    expect(r.error).toMatch(/tente de novo/i)
    expect(r.error).not.toMatch(/connection/)
    expect(notifyDuel).not.toHaveBeenCalled()
  })
})

describe('reportDuelPlayer', () => {
  beforeEach(() => {
    db.duels = [
      { id: uid('d1'), created_by: ME, status: 'finished' },
      { id: uid('d2'), created_by: OTHER, status: 'scheduled' },
    ]
    db.duel_seats = [
      { duel_id: uid('d1'), profile_id: ME, status: 'accepted' },
      { duel_id: uid('d1'), profile_id: OPP, status: 'accepted' },
      { duel_id: uid('d2'), profile_id: OTHER, status: 'accepted' },
      { duel_id: uid('d2'), profile_id: OPP, status: 'accepted' },
    ]
  })

  it('sem login recusa e não grava', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    const r = await reportDuelPlayer({ playerId: OPP, reason: 'Ofensa' })
    expect(r.error).toBeTruthy()
    expect(db.duel_reports).toHaveLength(0)
  })

  it('motivo vazio, só espaços ou com 501 caracteres é recusado', async () => {
    for (const reason of ['', '   \n ', 'a'.repeat(501), undefined as never, 7 as never]) {
      const r = await reportDuelPlayer({ playerId: OPP, reason })
      expect(r.error, String(reason)).toMatch(/motivo/i)
    }
    expect(db.duel_reports).toHaveLength(0)
  })

  it('500 caracteres (depois de tirar os espaços das pontas) passam, e o motivo é gravado aparado', async () => {
    const r = await reportDuelPlayer({ playerId: OPP, reason: `  ${'a'.repeat(500)}  ` })
    expect(r).toEqual({})
    expect(db.duel_reports).toHaveLength(1)
    expect(db.duel_reports[0]).toMatchObject({ reporter_id: ME, reported_id: OPP, duel_id: null, reason: 'a'.repeat(500) })
  })

  it('a identidade vem da sessão: reporter_id mandado na entrada é ignorado', async () => {
    await reportDuelPlayer({ playerId: OPP, reason: 'Não apareceu', reporter_id: OTHER } as never)
    expect(db.duel_reports[0].reporter_id).toBe(ME)
  })

  it('denunciar a si mesmo, ou jogador que não existe, é recusado', async () => {
    expect((await reportDuelPlayer({ playerId: ME, reason: 'x' })).error).toBeTruthy()
    expect((await reportDuelPlayer({ playerId: uid('nao-existe'), reason: 'x' })).error).toBe(
      DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND,
    )
    expect(db.duel_reports).toHaveLength(0)
  })

  it('com duelo dos dois, grava o duelo junto', async () => {
    const r = await reportDuelPlayer({ playerId: OPP, duelId: uid('d1'), reason: 'Placar falso' })
    expect(r).toEqual({})
    expect(db.duel_reports[0]).toMatchObject({ duel_id: uid('d1'), reported_id: OPP })
  })

  it('duelo que não é dos dois (ou não existe) é recusado', async () => {
    const notMine = await reportDuelPlayer({ playerId: OPP, duelId: uid('d2'), reason: 'Placar falso' })
    expect(notMine.error).toMatch(/duelo/i)
    const missing = await reportDuelPlayer({ playerId: OPP, duelId: uid('d9'), reason: 'Placar falso' })
    expect(missing.error).toMatch(/duelo/i)
    // o denunciado não está no duelo, só quem denuncia
    db.duels.push({ id: uid('d3'), created_by: ME, status: 'pending_seats' })
    const onlyMe = await reportDuelPlayer({ playerId: OPP, duelId: uid('d3'), reason: 'x' })
    expect(onlyMe.error).toMatch(/duelo/i)
    expect(db.duel_reports).toHaveLength(0)
  })

  it('denúncia em aberto da mesma pessoa contra o mesmo jogador não se repete; resolvida libera outra', async () => {
    expect(await reportDuelPlayer({ playerId: OPP, reason: 'Primeira' })).toEqual({})
    const dup = await reportDuelPlayer({ playerId: OPP, reason: 'Segunda' })
    expect(dup.error).toMatch(/já denunciou/i)
    db.duel_reports[0].status = 'lido'
    expect((await reportDuelPlayer({ playerId: OPP, reason: 'Terceira' })).error).toMatch(/já denunciou/i)
    db.duel_reports[0].status = 'resolvido'
    expect(await reportDuelPlayer({ playerId: OPP, reason: 'Quarta' })).toEqual({})
    // outra pessoa denunciando o mesmo jogador não é barrada
    vi.mocked(getAuthUser).mockResolvedValue({ id: OTHER } as never)
    expect(await reportDuelPlayer({ playerId: OPP, reason: 'De outra pessoa' })).toEqual({})
    expect(db.duel_reports).toHaveLength(3)
  })

  it('erro ao gravar devolve o genérico e vai para o Sentry', async () => {
    fail = { table: 'duel_reports', op: 'insert', message: 'boom' }
    const r = await reportDuelPlayer({ playerId: OPP, reason: 'x' })
    expect(r.error).toMatch(/tente de novo/i)
    expect(Sentry.captureException).toHaveBeenCalled()
  })
})

describe('removeFromDuelos', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: ADMIN } as never)
    db.duel_profiles = [{ profile_id: OPP, left_at: null }]
    db.duels = [
      { id: uid('d1'), status: 'scheduled', created_by: ME },
      { id: uid('d2'), status: 'awaiting_confirmation', created_by: ME },
      { id: uid('d3'), status: 'scheduled', created_by: ME },
    ]
    db.duel_seats = [
      { duel_id: uid('d1'), profile_id: ME, status: 'accepted' },
      { duel_id: uid('d1'), profile_id: OPP, status: 'accepted' },
      { duel_id: uid('d2'), profile_id: ME, status: 'accepted' },
      { duel_id: uid('d2'), profile_id: OPP, status: 'accepted' },
      { duel_id: uid('d3'), profile_id: ME, status: 'accepted' },
      { duel_id: uid('d3'), profile_id: OTHER, status: 'accepted' },
    ]
    db.duel_reports = [
      { id: uid('r1'), reporter_id: ME, reported_id: OPP, status: 'novo' },
      { id: uid('r2'), reporter_id: OTHER, reported_id: OPP, status: 'lido' },
      { id: uid('r3'), reporter_id: OPP, reported_id: ME, status: 'novo' },
    ]
  })

  it('sem is_platform_admin é recusado e não mexe em nada', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: ME } as never)
    const r = await removeFromDuelos(OPP)
    expect(r.error).toMatch(/acesso negado/i)
    expect(db.duel_profiles[0].left_at).toBeNull()
    expect(statusOf(uid('d1'))).toBe('scheduled')
    expect(db.duel_reports.map((x) => x.status)).toEqual(['novo', 'lido', 'novo'])
    expect(db.platform_admin_audit_log).toHaveLength(0)
  })

  it('sem login é recusado', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    expect((await removeFromDuelos(OPP)).error).toBeTruthy()
    expect(db.duel_profiles[0].left_at).toBeNull()
  })

  it('com is_platform_admin: mesmo efeito de sair dos Duelos, denúncias contra ele resolvidas e auditoria', async () => {
    const r = await removeFromDuelos(OPP)
    expect(r).toEqual({})
    // sair: left_at, duelo aberto cancelado com aviso, placar lançado e duelo de outros intactos
    expect(db.duel_profiles[0].left_at).toBe('2026-12-15T15:00:00.000Z')
    expect(statusOf(uid('d1'))).toBe('cancelled')
    expect(statusOf(uid('d2'))).toBe('awaiting_confirmation')
    expect(statusOf(uid('d3'))).toBe('scheduled')
    expect(notifyDuel).toHaveBeenCalledTimes(1)
    expect(vi.mocked(notifyDuel).mock.calls[0][1]).toEqual({ userIds: [ME], kind: 'cancelled', duelId: uid('d1') })
    // só as denúncias CONTRA ele
    expect(db.duel_reports.map((x) => x.status)).toEqual(['resolvido', 'resolvido', 'novo'])
    expect(db.platform_admin_audit_log).toHaveLength(1)
    expect(db.platform_admin_audit_log[0]).toMatchObject({
      actor_id: ADMIN,
      organization_id: null,
      action: 'remove_from_duelos',
      details: { target_id: OPP, reports_resolved: 2 },
      note: null,
    })
  })

  it('a checagem é no banco (service role), não na entrada', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: ME, is_platform_admin: true } as never)
    expect((await removeFromDuelos(OPP)).error).toMatch(/acesso negado/i)
  })

  it('jogador inexistente é recusado', async () => {
    expect((await removeFromDuelos(uid('nao-existe'))).error).toBe(DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND)
    expect(db.platform_admin_audit_log).toHaveLength(0)
  })

  it('falha ao gravar a auditoria não desfaz a remoção (vai para o log)', async () => {
    fail = { table: 'platform_admin_audit_log', op: 'insert', message: 'check' }
    const r = await removeFromDuelos(OPP)
    expect(r).toEqual({})
    expect(statusOf(uid('d1'))).toBe('cancelled')
    expect(Sentry.captureException).toHaveBeenCalled()
  })

  it('falha ao marcar a saída devolve erro e não resolve denúncia nem audita', async () => {
    fail = { table: 'duel_profiles', op: 'update', message: 'boom' }
    const r = await removeFromDuelos(OPP)
    expect(r.error).toBeTruthy()
    expect(db.duel_reports[0].status).toBe('novo')
    expect(db.platform_admin_audit_log).toHaveLength(0)
  })
})

describe('markDuelReportRead', () => {
  beforeEach(() => {
    db.duel_reports = [
      { id: uid('r1'), reporter_id: ME, reported_id: OPP, status: 'novo' },
      { id: uid('r2'), reporter_id: ME, reported_id: OTHER, status: 'resolvido' },
    ]
  })

  it('só is_platform_admin marca', async () => {
    const r = await markDuelReportRead(uid('r1'))
    expect(r.error).toMatch(/acesso negado/i)
    expect(db.duel_reports[0].status).toBe('novo')
  })

  it('marca a nova como lida e não rebaixa a resolvida', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: ADMIN } as never)
    expect(await markDuelReportRead(uid('r1'))).toEqual({})
    expect(await markDuelReportRead(uid('r2'))).toEqual({})
    expect(db.duel_reports.map((x) => x.status)).toEqual(['lido', 'resolvido'])
  })
})

describe('ids que não são uuid', () => {
  // A resposta é a de id inexistente; a consulta com o id nunca sai (só a conferência de quem chama).
  const BAD = ['user-opp', 'x', "1' or '1'='1"]

  it.each(BAD)('%j: "não encontrado" sem consultar o id nem ir ao Sentry', async (bad) => {
    const from = vi.spyOn(fakeAdmin, 'from')
    expect((await blockPlayer(bad)).error).toBe(DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND)
    expect((await reportDuelPlayer({ playerId: bad, reason: 'x' })).error).toBe(DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND)
    expect((await reportDuelPlayer({ playerId: OPP, duelId: bad, reason: 'x' })).error).toBe('Este duelo não é entre vocês dois.')
    expect(from).not.toHaveBeenCalled()
    vi.mocked(getAuthUser).mockResolvedValue({ id: ADMIN } as never)
    expect((await removeFromDuelos(bad)).error).toBe(DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND)
    expect(await markDuelReportRead(bad)).toEqual({ error: 'Denúncia não encontrada.' })
    // só a leitura do próprio super-admin
    expect(from.mock.calls.map((c) => c[0]).every((t) => t === 'profiles')).toBe(true)
    expect(rpcCalls).toHaveLength(0)
    expect(Sentry.captureException).not.toHaveBeenCalled()
    from.mockRestore()
  })
})
