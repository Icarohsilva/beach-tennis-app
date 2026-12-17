// features/duelos/duelActions.test.ts
// Criar duelo, convidar (busca ou link), responder e cancelar. O cliente do Supabase é um banco em
// memória com filtros de verdade (eq, neq, in, is, gte), `count` com `head`, os índices únicos de
// `duel_seats` (token e (duel_id, profile_id)) e a RPC `duel_respond_seat` falsa: prova o que as
// consultas fazem, quem é avisado e o que é recusado. A identidade vem de `getAuthUser` (mock).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

type Row = Record<string, unknown>
type DbError = { message: string; code?: string }
type Op = 'select' | 'insert' | 'update' | 'delete'

interface Fail {
  table: string
  op: Op
  message: string
  code?: string
  times?: number
}

const db: Record<string, Row[]> = {}
let fails: Fail[]
let selectCalls: Array<{ table: string; cols?: string; opts?: { count?: string; head?: boolean } }>
let rpcCalls: Array<{ fn: string; args: Row }>
let rpcResult: { data: unknown; error: DbError | null }
let idSeq = 0

function resetDb() {
  for (const k of Object.keys(db)) delete db[k]
  db.duel_profiles = []
  db.duels = []
  db.duel_seats = []
  db.duel_blocks = []
  db.memberships = []
  db.profiles = []
  fails = []
  selectCalls = []
  rpcCalls = []
  rpcResult = { data: [], error: null }
  beforeRpc = null
  idSeq = 0
}

function project(row: Row, cols: string | undefined): Row {
  if (!cols || cols.trim() === '*') return { ...row }
  const out: Row = {}
  for (const c of cols.split(',').map((s) => s.trim())) out[c] = row[c]
  return out
}

function takeFail(table: string, op: Op): Fail | null {
  const f = fails.find((x) => x.table === table && x.op === op)
  if (!f) return null
  if (f.times !== undefined) {
    f.times -= 1
    if (f.times <= 0) fails = fails.filter((x) => x !== f)
  }
  return f
}

/** Índices únicos de `duel_seats`: o token e (duel_id, profile_id) com profile não nulo. */
function seatUniqueViolation(candidate: Row, self: Row | null): boolean {
  return db.duel_seats.some(
    (r) =>
      r !== self &&
      ((candidate.invite_token != null && r.invite_token === candidate.invite_token) ||
        (candidate.profile_id != null && r.duel_id === candidate.duel_id && r.profile_id === candidate.profile_id)),
  )
}

function makeBuilder(table: string) {
  let op: Op = 'select'
  let payload: Row | Row[] = {}
  let cols: string | undefined
  let opts: { count?: string; head?: boolean } | undefined
  let returning = false
  let max = Infinity
  let single: 'one' | 'maybe' | null = null
  const filters: Array<(r: Row) => boolean> = []

  const run = (): { data: unknown; error: DbError | null; count?: number | null } => {
    const f = takeFail(table, op)
    if (f) return { data: null, error: { message: f.message, code: f.code } }
    const rows = (db[table] ??= [])
    const pick = (found: Row[]) => {
      if (single === 'maybe') return { data: found[0] ?? null, error: null }
      if (single === 'one') {
        return found.length === 1 ? { data: found[0], error: null } : { data: null, error: { message: 'not one row', code: 'PGRST116' } }
      }
      return { data: found, error: null }
    }
    if (op === 'select') {
      const hit = rows.filter((r) => filters.every((fn) => fn(r)))
      if (opts?.count) return { data: opts.head ? null : hit.map((r) => project(r, cols)), error: null, count: hit.length }
      return pick(hit.slice(0, max).map((r) => project(r, cols)))
    }
    if (op === 'insert') {
      const list = Array.isArray(payload) ? payload : [payload]
      const made: Row[] = []
      for (const p of list) {
        const row: Row = { id: uid(`${table}-${++idSeq}`), ...p }
        if (table === 'duel_seats' && (seatUniqueViolation(row, null) || made.some((m) => m.duel_id === row.duel_id && m.profile_id != null && m.profile_id === row.profile_id))) {
          return { data: null, error: { message: 'duplicate key', code: '23505' } }
        }
        made.push(row)
      }
      rows.push(...made)
      return returning ? pick(made.map((r) => project(r, cols))) : { data: null, error: null }
    }
    if (op === 'update') {
      const hit = rows.filter((r) => filters.every((fn) => fn(r)))
      if (table === 'duel_seats') {
        for (const r of hit) {
          if (seatUniqueViolation({ ...r, ...(payload as Row) }, r)) {
            return { data: null, error: { message: 'duplicate key value violates unique constraint', code: '23505' } }
          }
        }
      }
      for (const r of hit) Object.assign(r, payload)
      return returning ? pick(hit.map((r) => project(r, cols))) : { data: null, error: null }
    }
    // delete
    const keep = rows.filter((r) => !filters.every((fn) => fn(r)))
    db[table] = keep
    return { data: null, error: null }
  }

  const b = {
    select(c?: string, o?: { count?: string; head?: boolean }) {
      if (op === 'select') {
        cols = c
        opts = o
        selectCalls.push({ table, cols: c, opts: o })
      } else {
        returning = true
        cols = c
      }
      return b
    },
    insert(p: Row | Row[]) { op = 'insert'; payload = p; return b },
    update(p: Row) { op = 'update'; payload = p; return b },
    delete() { op = 'delete'; return b },
    eq(col: string, v: unknown) { filters.push((r) => r[col] === v); return b },
    neq(col: string, v: unknown) { filters.push((r) => r[col] !== v); return b },
    in(col: string, vs: unknown[]) { filters.push((r) => vs.includes(r[col])); return b },
    is(col: string, v: unknown) { filters.push((r) => (r[col] ?? null) === v); return b },
    gte(col: string, v: string) { filters.push((r) => typeof r[col] === 'string' && Date.parse(r[col] as string) >= Date.parse(v)); return b },
    limit(n: number) { max = n; return b },
    maybeSingle() { single = 'maybe'; return b },
    single() { single = 'one'; return b },
    then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
      try { return Promise.resolve(run()).then(resolve, reject) } catch (e) { return Promise.reject(e).then(resolve, reject) }
    },
  }
  return b
}

/**
 * `duel_invite_seat` falsa, com as regras da RPC de verdade (20261215120600_duelos_captain_flow.sql,
 * provada em tests/sql/duelos.test.sql): quem convida cada vaga, B2 só depois de B1 aceita, vaga
 * ocupada, reabertura de recusada/vencida e o token único. Aqui ela só deixa os testes do app verem
 * o que a action manda e o que faz com cada resposta.
 */
function fakeInviteSeat(args: Row): { data: unknown; error: DbError | null } {
  const f = takeFail('rpc:duel_invite_seat', 'update')
  if (f) return { data: null, error: { message: f.message, code: f.code } }
  const err = (message: string) => ({ data: null, error: { message } })
  const seat = db.duel_seats.find((s) => s.id === args.p_seat)
  if (!seat) return err('DUEL_SEAT_NOT_FOUND')
  const duel = db.duels.find((d) => d.id === seat.duel_id)
  if (!duel) return err('DUEL_SEAT_NOT_FOUND')
  if (duel.status !== 'pending_seats') return err('DUEL_NOT_JOINABLE')
  if (seat.side === 'A' && seat.seat === 1) return err('DUEL_SEAT_TAKEN')
  if (seat.side === 'B' && seat.seat === 2) {
    const b1 = db.duel_seats.find((s) => s.duel_id === seat.duel_id && s.side === 'B' && s.seat === 1)
    if (!b1 || b1.status !== 'accepted' || !b1.profile_id) return err('DUEL_PARTNER_SEAT_CLOSED')
    if (b1.profile_id !== args.p_actor) return err('DUEL_NOT_INVITER')
  } else if (duel.created_by !== args.p_actor) {
    return err('DUEL_NOT_INVITER')
  }
  const now = Date.parse(args.p_now as string)
  const live = typeof seat.expires_at === 'string' && Date.parse(seat.expires_at) > now
  if (seat.status === 'accepted' || (seat.status === 'invited' && seat.profile_id != null && live)) {
    return err('DUEL_SEAT_TAKEN')
  }
  const reopened = seat.status === 'declined' || seat.status === 'expired' || seat.profile_id != null
  if (args.p_profile != null) {
    if (args.p_profile === args.p_actor) return err('DUEL_SELF_CHALLENGE')
    if (db.duel_seats.some((s) => s !== seat && s.duel_id === seat.duel_id && s.profile_id === args.p_profile)) {
      return err('DUEL_ALREADY_IN')
    }
  }
  if (args.p_token != null && db.duel_seats.some((s) => s !== seat && s.invite_token === args.p_token)) {
    return { data: null, error: { message: 'duplicate key value violates unique constraint', code: '23505' } }
  }
  Object.assign(seat, {
    status: args.p_profile == null ? 'open' : 'invited',
    profile_id: args.p_profile ?? null,
    invite_token: args.p_token ?? (reopened ? null : seat.invite_token ?? null),
    invited_by: args.p_actor,
    invited_at: new Date(now).toISOString(),
    expires_at: new Date(now + 72 * 3600 * 1000).toISOString(),
    reminded_at: null,
  })
  return { data: [{ duel_id: seat.duel_id, reopened }], error: null }
}

/** Chamado antes de cada RPC: a "corrida" que muda o banco entre a leitura da action e a RPC. */
let beforeRpc: ((fn: string, args: Row) => void) | null = null

const fakeAdmin = {
  from: (table: string) => makeBuilder(table),
  rpc: (fn: string, args: Row) => {
    rpcCalls.push({ fn, args })
    beforeRpc?.(fn, args)
    if (fn === 'duel_invite_seat') return Promise.resolve(fakeInviteSeat(args))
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
vi.mock('@/features/duelos/searchQueries', () => ({ searchDuelPlayers: vi.fn() }))
vi.mock('crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('crypto')>()
  const randomBytes = vi.fn(actual.randomBytes)
  return { ...actual, default: { ...actual, randomBytes }, randomBytes }
})

import * as Sentry from '@sentry/nextjs'
import { createHash, randomBytes } from 'crypto'
import * as actions from './duelActions'
import { createDuel, inviteSeatBySearch, createSeatLink, respondToSeat, cancelDuel, searchPlayers } from './duelActions'
import { getAuthUser } from '@/lib/supabase/server'
import { notifyDuel } from '@/features/duelos/notify'
import { searchDuelPlayers } from '@/features/duelos/searchQueries'
import { DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { DUEL_ERROR_MESSAGES } from '@/lib/duelos/errors'

/** Id de fixture com forma de uuid (as actions recusam o que não é uuid antes do banco). Mesmo nome, mesmo id. */
function uid(name: string): string {
  const h = createHash('md5').update(name).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

const ME = uid('user-me')
const OPP = uid('user-opp')
const OTHER = uid('user-other')
const NOW = new Date('2026-12-15T15:00:00Z') // 12:00 em BRT
const IN_72H = new Date(NOW.getTime() + 72 * 3600 * 1000).toISOString()

function addProfile(id: string, sports = ['beach_tennis'], extra: Row = {}) {
  db.duel_profiles.push({
    profile_id: id,
    sports,
    terms_version: DUEL_TERMS_VERSION,
    consented_at: '2026-12-01T00:00:00Z',
    left_at: null,
    ...extra,
  })
}

function addDuel(id: string, status = 'pending_seats', createdBy: string | null = ME, extra: Row = {}): Row {
  const d: Row = { id, sport: 'beach_tennis', format: 'singles', status, created_by: createdBy, ...extra }
  db.duels.push(d)
  return d
}

function addSeat(duelId: string, side: 'A' | 'B', profileId: string | null, status: string, extra: Row = {}): Row {
  const s: Row = {
    id: uid(`${duelId}-${side}1`),
    duel_id: duelId,
    side,
    seat: 1,
    role: 'captain',
    profile_id: profileId,
    status,
    invite_token: null,
    invited_by: null,
    invited_at: null,
    expires_at: null,
    ...extra,
  }
  db.duel_seats.push(s)
  return s
}

function addSeatAt(duelId: string, side: 'A' | 'B', seat: 1 | 2, profileId: string | null, status: string, extra: Row = {}): Row {
  return addSeat(duelId, side, profileId, status, {
    id: uid(`${duelId}-${side}${seat}`),
    seat,
    role: seat === 1 ? 'captain' : 'partner',
    ...extra,
  })
}

/** Dupla (ou mista) pendente minha: A1 minha aceita; A2, B1 e B2 abertas, sem dono e sem prazo. */
function doublesDuel(format: 'doubles' | 'mixed' = 'doubles', id = uid('duel-1')) {
  addDuel(id, 'pending_seats', ME, { format })
  addSeatAt(id, 'A', 1, ME, 'accepted')
  return {
    a2: addSeatAt(id, 'A', 2, null, 'open'),
    b1: addSeatAt(id, 'B', 1, null, 'open'),
    b2: addSeatAt(id, 'B', 2, null, 'open'),
  }
}

function setGender(id: string, gender: 'M' | 'F' | null) {
  const p = db.profiles.find((x) => x.id === id)
  if (p) p.gender = gender
  else db.profiles.push({ id, full_name: `Pessoa ${id}`, deleted_at: null, gender })
}

/** Duelo pendente meu, com A1 aceita e B1 aberta. */
function openDuel(id = uid('duel-1')) {
  addDuel(id)
  addSeat(id, 'A', ME, 'accepted')
  return addSeat(id, 'B', null, 'open')
}

/** `n` vagas convidadas por mim hoje (BRT), em duelos de outra fixture. */
function invitesToday(n: number, at = '2026-12-15T03:30:00Z') {
  for (let i = 0; i < n; i++) {
    db.duel_seats.push({ id: `old-${at}-${i}`, duel_id: `old-${i}`, profile_id: null, status: 'invited', invited_by: ME, invited_at: at })
  }
}

const createInput = (over: Partial<Parameters<typeof createDuel>[0]> = {}) => ({
  sport: 'beach_tennis',
  format: 'singles' as const,
  ranked: true,
  scoringKey: 'super10',
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  resetDb()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.mocked(getAuthUser).mockResolvedValue({ id: ME } as never)
  vi.mocked(notifyDuel).mockResolvedValue(undefined)
  addProfile(ME, ['beach_tennis', 'padel'])
  db.profiles.push({ id: ME, full_name: 'Carla Souza Lima', deleted_at: null })
  db.profiles.push({ id: OPP, full_name: 'Bruno Alves', deleted_at: null })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('duelActions: só exporta ações assíncronas', () => {
  it('tudo exportado do arquivo use server é função', () => {
    for (const [name, value] of Object.entries(actions)) expect(typeof value, name).toBe('function')
    expect(Object.keys(actions).sort()).toEqual(
      ['cancelDuel', 'createDuel', 'createSeatLink', 'inviteSeatBySearch', 'respondToSeat', 'searchPlayers'],
    )
  })
})

// ---------------------------------------------------------------------------

describe('createDuel', () => {
  it('recusa formato inválido', async () => {
    expect((await createDuel(createInput({ format: 'trio' as never }))).error).toBeTruthy()
    expect(db.duels).toHaveLength(0)
  })

  it('dupla: cria as 4 vagas (A1 minha aceita; A2, B1 e B2 abertas) e devolve as vagas a convidar', async () => {
    const r = await createDuel(createInput({ format: 'doubles' }))
    expect(r.error).toBeUndefined()
    expect(db.duels.find((d) => d.id === r.duelId)).toMatchObject({ format: 'doubles', status: 'pending_seats' })
    const seats = db.duel_seats.filter((x) => x.duel_id === r.duelId)
    expect(seats).toHaveLength(4)
    const at = (side: string, seat: number) => seats.find((x) => x.side === side && x.seat === seat)!
    expect(at('A', 1)).toMatchObject({ role: 'captain', profile_id: ME, status: 'accepted' })
    expect(at('A', 2)).toMatchObject({ role: 'partner', profile_id: null, status: 'open' })
    expect(at('B', 1)).toMatchObject({ role: 'captain', profile_id: null, status: 'open' })
    expect(at('B', 2)).toMatchObject({ role: 'partner', profile_id: null, status: 'open' })
    expect(r.opponentSeatId).toBe(at('B', 1).id)
    expect(r.partnerSeatId).toBe(at('A', 2).id)
    // sem parceiro escolhido, ninguém é convidado agora (a tela convida por busca ou link)
    expect(rpcCalls).toHaveLength(0)
  })

  it('mista: criador sem gênero é recusado com o pedido de preencher', async () => {
    setGender(ME, null)
    const r = await createDuel(createInput({ format: 'mixed' }))
    expect(r.error).toBe('Preencha o gênero para jogar mista.')
    expect(db.duels).toHaveLength(0)
  })

  it('mista: dois homens no mesmo lado (eu e o parceiro escolhido) é recusado', async () => {
    addProfile(OPP)
    setGender(ME, 'M')
    setGender(OPP, 'M')
    const r = await createDuel(createInput({ format: 'mixed', partnerId: OPP }))
    expect(r.error).toMatch(/um homem e uma mulher/)
    expect(db.duels).toHaveLength(0)
    expect(rpcCalls).toHaveLength(0)
  })

  it('mista com parceira: cria e convida a A2 pela RPC (eu como quem convida) e avisa a parceira', async () => {
    addProfile(OPP)
    setGender(ME, 'M')
    setGender(OPP, 'F')
    const r = await createDuel(createInput({ format: 'mixed', partnerId: OPP }))
    expect(r.error).toBeUndefined()
    const a2 = db.duel_seats.find((x) => x.duel_id === r.duelId && x.side === 'A' && x.seat === 2)!
    expect(rpcCalls).toEqual([
      { fn: 'duel_invite_seat', args: { p_seat: a2.id, p_actor: ME, p_profile: OPP, p_token: null, p_now: NOW.toISOString() } },
    ])
    expect(a2).toMatchObject({ profile_id: OPP, status: 'invited', invited_by: ME, expires_at: IN_72H })
    expect(notifyDuel).toHaveBeenCalledWith(fakeAdmin, { userIds: [OPP], kind: 'challenge_received', duelId: r.duelId })
  })

  it('dupla com parceiro indisponível (bloqueio, ou eu mesmo) não cria o duelo', async () => {
    addProfile(OPP)
    db.duel_blocks.push({ blocker_id: OPP, blocked_id: ME })
    expect((await createDuel(createInput({ format: 'doubles', partnerId: OPP }))).error).toBeTruthy()
    expect((await createDuel(createInput({ format: 'doubles', partnerId: ME }))).error).toBeTruthy()
    expect(db.duels).toHaveLength(0)
  })

  it('simples não leva parceiro', async () => {
    addProfile(OPP)
    const r = await createDuel(createInput({ partnerId: OPP }))
    expect(r.error).toBeTruthy()
    expect(db.duels).toHaveLength(0)
  })

  it('se o convite do parceiro falha na RPC, o duelo é desfeito', async () => {
    addProfile(OPP)
    fails.push({ table: 'rpc:duel_invite_seat', op: 'update', message: 'boom' })
    const r = await createDuel(createInput({ format: 'doubles', partnerId: OPP }))
    expect(r.error).toBeTruthy()
    expect(db.duels).toHaveLength(0)
    expect(db.duel_seats).toHaveLength(0)
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('recusa esporte fora do perfil', async () => {
    const r = await createDuel(createInput({ sport: 'tenis' }))
    expect(r.error).toMatch(/esporte/i)
    expect(db.duels).toHaveLength(0)
  })

  it('recusa esporte que não tem duelo', async () => {
    const r = await createDuel(createInput({ sport: 'golfe' }))
    expect(r.error).toBeTruthy()
    expect(db.duels).toHaveLength(0)
  })

  it('recusa sem perfil de duelo ativo (saiu ou termos antigos)', async () => {
    db.duel_profiles[0].left_at = '2026-12-10T00:00:00Z'
    expect((await createDuel(createInput())).error).toMatch(/Entre nos Duelos/)
    db.duel_profiles[0].left_at = null
    db.duel_profiles[0].terms_version = 'antiga'
    expect((await createDuel(createInput())).error).toMatch(/Entre nos Duelos/)
    expect(db.duels).toHaveLength(0)
  })

  it('sem login recusa', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    expect((await createDuel(createInput())).error).toBeTruthy()
    expect(db.duels).toHaveLength(0)
  })

  it('recusa forma de contar desconhecida', async () => {
    const r = await createDuel(createInput({ scoringKey: 'set99' }))
    expect(r.error).toMatch(/contar/i)
    expect(db.duels).toHaveLength(0)
  })

  it('o 6º duelo pendente é recusado com mensagem', async () => {
    for (let i = 0; i < 3; i++) addDuel(`p${i}`, 'pending_seats')
    for (let i = 0; i < 2; i++) addDuel(`s${i}`, 'scheduled')
    // os que não estão pendentes, e os de outra pessoa, não contam
    addDuel(uid('f1'), 'finished')
    addDuel(uid('c1'), 'cancelled')
    addDuel(uid('a1'), 'awaiting_confirmation')
    addDuel(uid('o1'), 'pending_seats', OTHER)
    const r = await createDuel(createInput())
    expect(r.error).toMatch(/5 duelos/)
    expect(db.duels).toHaveLength(9)
  })

  it('conta os pendentes com count/head, sem trazer linhas', async () => {
    await createDuel(createInput())
    const counts = selectCalls.filter((c) => c.table === 'duels' && c.opts?.count)
    expect(counts.length).toBeGreaterThan(0)
    for (const c of counts) expect(c.opts).toEqual({ count: 'exact', head: true })
  })

  it('o 5º é aceito e cria o duelo com as vagas: A1 minha aceita, B1 aberta sem token nem prazo', async () => {
    for (let i = 0; i < 4; i++) addDuel(`p${i}`, 'pending_seats')
    const r = await createDuel(createInput({ ranked: false, scoringKey: 'set6', whenWhere: '  Sábado 9h, Arena Sul  ' }))
    expect(r.error).toBeUndefined()
    const d = db.duels.find((x) => x.id === r.duelId)!
    expect(d).toMatchObject({
      sport: 'beach_tennis',
      format: 'singles',
      ranked: false,
      scoring_mode: 'set',
      scoring_target: 6,
      when_where: 'Sábado 9h, Arena Sul',
      created_by: ME,
      status: 'pending_seats',
      expires_at: IN_72H,
    })
    const seats = db.duel_seats.filter((s) => s.duel_id === r.duelId)
    expect(seats).toHaveLength(2)
    const a1 = seats.find((s) => s.side === 'A' && s.seat === 1)!
    const b1 = seats.find((s) => s.side === 'B' && s.seat === 1)!
    expect(a1).toMatchObject({ role: 'captain', profile_id: ME, status: 'accepted' })
    expect(b1).toMatchObject({ role: 'captain', profile_id: null, status: 'open' })
    expect(b1.invite_token ?? null).toBeNull()
    expect(b1.expires_at ?? null).toBeNull()
    // a tela convida em seguida pela vaga do adversário, então ela volta junto
    expect(r.opponentSeatId).toBe(b1.id)
  })

  it('sem "quando e onde", grava nulo', async () => {
    const r = await createDuel(createInput())
    expect(db.duels.find((x) => x.id === r.duelId)!.when_where).toBeNull()
  })

  it('se as vagas não gravam, apaga o duelo (sem duelo órfão) e devolve erro', async () => {
    fails.push({ table: 'duel_seats', op: 'insert', message: 'boom' })
    const r = await createDuel(createInput())
    expect(r.error).toBeTruthy()
    expect(r.duelId).toBeUndefined()
    expect(db.duels).toHaveLength(0)
    expect(Sentry.captureException).toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------

describe('inviteSeatBySearch', () => {
  beforeEach(() => addProfile(OPP))

  it('convida: vaga invited com o alvo, quem convidou, quando e prazo de 72h, e avisa o alvo', async () => {
    const seat = openDuel()
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })
    expect(r.error).toBeUndefined()
    expect(seat).toMatchObject({
      profile_id: OPP,
      status: 'invited',
      invited_by: ME,
      invited_at: NOW.toISOString(),
      expires_at: IN_72H,
      reminded_at: null,
    })
    expect(notifyDuel).toHaveBeenCalledWith(fakeAdmin, { userIds: [OPP], kind: 'challenge_received', duelId: uid('duel-1') })
  })

  it('o 21º convite do dia é recusado (os de ontem em BRT não contam)', async () => {
    const seat = openDuel()
    invitesToday(20)
    // 02:59 UTC de hoje = 23:59 BRT de ontem: não conta
    invitesToday(5, '2026-12-15T02:59:00Z')
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })
    expect(r.error).toMatch(/20 convites/)
    expect(seat.status).toBe('open')
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('o 20º convite do dia passa', async () => {
    const seat = openDuel()
    invitesToday(19)
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })
    expect(r.error).toBeUndefined()
    expect(seat.status).toBe('invited')
  })

  it('conta os convites com count/head', async () => {
    const seat = openDuel()
    await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })
    const counts = selectCalls.filter((c) => c.table === 'duel_seats' && c.opts?.count)
    expect(counts.length).toBeGreaterThan(0)
    for (const c of counts) expect(c.opts).toEqual({ count: 'exact', head: true })
  })

  it('recusa alvo sem perfil ativo, que saiu, de termos antigos ou sem o esporte do duelo', async () => {
    const seat = openDuel()
    const opp = db.duel_profiles.find((p) => p.profile_id === OPP)!
    opp.left_at = '2026-12-10T00:00:00Z'
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toBeTruthy()
    opp.left_at = null
    opp.terms_version = 'antiga'
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toBeTruthy()
    opp.terms_version = DUEL_TERMS_VERSION
    opp.sports = ['padel']
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toBeTruthy()
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: 'ninguem' })).error).toBeTruthy()
    expect(seat.status).toBe('open')
  })

  it('recusa alvo dependente ou com conta apagada', async () => {
    const seat = openDuel()
    db.memberships.push({ id: 'm1', user_id: OPP, is_dependent: true })
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toBeTruthy()
    db.memberships = []
    db.profiles.find((p) => p.id === OPP)!.deleted_at = '2026-12-01T00:00:00Z'
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toBeTruthy()
    expect(seat.status).toBe('open')
  })

  it('recusa bloqueio nos dois sentidos', async () => {
    const seat = openDuel()
    db.duel_blocks.push({ blocker_id: OPP, blocked_id: ME })
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toBeTruthy()
    db.duel_blocks = [{ blocker_id: ME, blocked_id: OPP }]
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toBeTruthy()
    expect(seat.status).toBe('open')
  })

  it('recusa convidar a si mesmo', async () => {
    const seat = openDuel()
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: ME })
    expect(r.error).toBeTruthy()
    expect(seat.status).toBe('open')
  })

  it('só o criador convida, e só em duelo aguardando jogadores', async () => {
    const seat = openDuel()
    vi.mocked(getAuthUser).mockResolvedValue({ id: OTHER } as never)
    addProfile(OTHER)
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toBeTruthy()
    vi.mocked(getAuthUser).mockResolvedValue({ id: ME } as never)
    db.duels[0].status = 'cancelled'
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toBeTruthy()
    expect(seat.status).toBe('open')
  })

  it('recusa sem o meu perfil ativo', async () => {
    const seat = openDuel()
    db.duel_profiles.find((p) => p.profile_id === ME)!.left_at = '2026-12-10T00:00:00Z'
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toMatch(/Entre nos Duelos/)
  })

  it('vaga já ocupada, minha vaga ou vaga de outro duelo: recusa', async () => {
    const seat = openDuel()
    seat.profile_id = OTHER
    seat.status = 'invited'
    seat.expires_at = IN_72H // convite por busca ainda no prazo
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toMatch(/ocupada/)
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: uid(`${uid('duel-1')}-A1`), playerId: OPP })).error).toBeTruthy()
    addDuel(uid('duel-2'))
    addSeat(uid('duel-2'), 'B', null, 'open')
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: uid(`${uid('duel-2')}-B1`), playerId: OPP })).error).toBeTruthy()
    expect(seat.profile_id).toBe(OTHER)
    expect(db.duel_seats.find((s) => s.id === uid(`${uid('duel-2')}-B1`))!.status).toBe('open')
  })

  it('o aviso que falha vai para o Sentry e não desfaz o convite', async () => {
    const seat = openDuel()
    vi.mocked(notifyDuel).mockRejectedValue(new Error('push caiu'))
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })
    expect(r.error).toBeUndefined()
    expect(seat.status).toBe('invited')
    expect(Sentry.captureException).toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------

describe('createSeatLink', () => {
  it('devolve URL terminada em token de 64 hex e o link do WhatsApp com o texto codificado', async () => {
    const seat = openDuel()
    const r = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(r.error).toBeUndefined()
    expect(r.url).toMatch(/\/duelo\/[0-9a-f]{64}$/)
    const token = r.url!.split('/').pop()
    expect(seat).toMatchObject({ invite_token: token, invited_by: ME, invited_at: NOW.toISOString(), expires_at: IN_72H, reminded_at: null, status: 'open', profile_id: null })
    // só o primeiro nome de quem desafia, o esporte e o link
    const expected = `Carla te desafiou para um duelo de Beach Tennis no ArenaOrbi. Aceite pelo link (vale por 72 horas): ${r.url}`
    expect(r.whatsappUrl).toBe('https://wa.me/?text=' + encodeURIComponent(expected))
  })

  it('reenviar gera token novo e conta uma vez só no dia', async () => {
    const seat = openDuel()
    const first = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    invitesToday(19) // com a vaga deste link, 20 no dia
    const second = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(second.error).toBeUndefined()
    expect(second.url).not.toBe(first.url)
    expect(seat.invite_token).toBe(second.url!.split('/').pop())
  })

  it('o 21º convite do dia é recusado', async () => {
    const seat = openDuel()
    invitesToday(20)
    const r = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(r.error).toMatch(/20 convites/)
    expect(seat.invite_token).toBeNull()
  })

  it('vaga convidada por busca (com jogador) ou aceita não ganha link', async () => {
    const seat = openDuel()
    seat.profile_id = OPP
    seat.status = 'invited'
    seat.expires_at = IN_72H // convite por busca ainda no prazo (vencido, a vaga reabre)
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })).error).toBeTruthy()
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: uid(`${uid('duel-1')}-A1`) })).error).toBeTruthy()
    expect(seat.invite_token).toBeNull()
  })

  it('só o criador gera link, em duelo aguardando jogadores e com perfil ativo', async () => {
    const seat = openDuel()
    vi.mocked(getAuthUser).mockResolvedValue({ id: OTHER } as never)
    addProfile(OTHER)
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })).error).toBeTruthy()
    vi.mocked(getAuthUser).mockResolvedValue({ id: ME } as never)
    db.duels[0].status = 'scheduled'
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })).error).toBeTruthy()
    db.duels[0].status = 'pending_seats'
    db.duel_profiles.find((p) => p.profile_id === ME)!.left_at = '2026-12-10T00:00:00Z'
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })).error).toMatch(/Entre nos Duelos/)
    expect(seat.invite_token).toBeNull()
  })

  it('token repetido (unique) tenta de novo uma vez com token novo', async () => {
    const seat = openDuel()
    const clash = 'a'.repeat(64)
    db.duel_seats.push({ id: 'x', duel_id: 'other', profile_id: null, status: 'open', invite_token: clash })
    vi.mocked(randomBytes).mockImplementationOnce((() => Buffer.from(clash, 'hex')) as never)
    const r = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(r.error).toBeUndefined()
    expect(seat.invite_token).toMatch(/^[0-9a-f]{64}$/)
    expect(seat.invite_token).not.toBe(clash)
    expect(randomBytes).toHaveBeenCalledTimes(2)
  })

  it('duas colisões seguidas desistem com erro, sem gravar token', async () => {
    const seat = openDuel()
    const clash = 'b'.repeat(64)
    db.duel_seats.push({ id: 'x', duel_id: 'other', profile_id: null, status: 'open', invite_token: clash })
    const same = (() => Buffer.from(clash, 'hex')) as never
    vi.mocked(randomBytes).mockImplementationOnce(same).mockImplementationOnce(same)
    const r = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(r.error).toBeTruthy()
    expect(seat.invite_token).toBeNull()
    expect(randomBytes).toHaveBeenCalledTimes(2)
    const logged = JSON.stringify([vi.mocked(console.error).mock.calls, vi.mocked(Sentry.captureException).mock.calls])
    expect(logged).not.toContain(clash)
  })

  it('nunca põe o token no log', async () => {
    const seat = openDuel()
    fails.push({ table: 'rpc:duel_invite_seat', op: 'update', message: 'boom' })
    const r = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(r.error).toBeTruthy()
    const logged = JSON.stringify([vi.mocked(console.error).mock.calls, vi.mocked(Sentry.captureException).mock.calls])
    const tokens = vi.mocked(randomBytes).mock.results.map((x) => (x.value as Buffer).toString('hex'))
    expect(tokens.length).toBeGreaterThan(0)
    for (const t of tokens) expect(logged).not.toContain(t)
  })
})

// ---------------------------------------------------------------------------

describe('vaga recusada reabre', () => {
  beforeEach(() => addProfile(OPP))

  /** Duelo pendente meu com B1 recusada por OTHER, convidada ontem com link antigo. */
  function declinedDuel() {
    const seat = openDuel()
    Object.assign(seat, {
      profile_id: OTHER,
      status: 'declined',
      invite_token: 'c'.repeat(64),
      invited_by: ME,
      invited_at: '2026-12-14T12:00:00Z',
      expires_at: '2026-12-17T12:00:00Z',
      // o convite anterior já foi lembrado pelo cron: o novo convite tem de ganhar o seu lembrete
      reminded_at: '2026-12-16T13:00:00Z',
    })
    return seat
  }

  it('createSeatLink reabre a vaga recusada: aberta, sem dono, token novo e prazo novo', async () => {
    const seat = declinedDuel()
    const r = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(r.error).toBeUndefined()
    const token = r.url!.match(/\/duelo\/([0-9a-f]{64})$/)![1]
    expect(token).not.toBe('c'.repeat(64))
    expect(seat).toMatchObject({
      status: 'open',
      profile_id: null,
      invite_token: token,
      invited_by: ME,
      invited_at: NOW.toISOString(),
      expires_at: IN_72H,
      reminded_at: null,
    })
    expect(r.whatsappUrl).toContain(encodeURIComponent(r.url!))
  })

  it('inviteSeatBySearch reabre a vaga recusada para o novo alvo e o avisa', async () => {
    const seat = declinedDuel()
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })
    expect(r.error).toBeUndefined()
    expect(seat).toMatchObject({
      status: 'invited',
      profile_id: OPP,
      invited_by: ME,
      invited_at: NOW.toISOString(),
      expires_at: IN_72H,
      reminded_at: null,
    })
    expect(notifyDuel).toHaveBeenCalledWith(fakeAdmin, { userIds: [OPP], kind: 'challenge_received', duelId: uid('duel-1') })
  })

  it('reabrir vale como convite novo: limite de 20 no dia e perfil do criador', async () => {
    const seat = declinedDuel()
    invitesToday(20)
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })).error).toMatch(/20 convites/)
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toMatch(/20 convites/)
    db.duel_seats = db.duel_seats.filter((x) => !String(x.id).startsWith('old-'))
    db.duel_profiles.find((p) => p.profile_id === ME)!.left_at = '2026-12-10T00:00:00Z'
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })).error).toMatch(/Entre nos Duelos/)
    expect(seat.status).toBe('declined')
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('vaga aceita continua recusada nos dois caminhos', async () => {
    const seat = openDuel()
    seat.profile_id = OTHER
    seat.status = 'accepted'
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })).error).toBeTruthy()
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toBeTruthy()
    expect(seat).toMatchObject({ status: 'accepted', profile_id: OTHER })
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('vaga expirada reabre por link: aberta, sem dono, token novo e prazo novo', async () => {
    const seat = openDuel()
    Object.assign(seat, { status: 'expired', invite_token: 'd'.repeat(64), expires_at: '2026-12-14T00:00:00Z' })
    const r = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(r.error).toBeUndefined()
    const token = r.url!.split('/').pop()
    expect(token).not.toBe('d'.repeat(64))
    expect(seat).toMatchObject({ status: 'open', profile_id: null, invite_token: token, expires_at: IN_72H, reminded_at: null })
  })

  it('vaga expirada reabre por busca para o novo alvo', async () => {
    const seat = openDuel()
    Object.assign(seat, { status: 'expired', expires_at: '2026-12-14T00:00:00Z' })
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })
    expect(r.error).toBeUndefined()
    expect(seat).toMatchObject({ status: 'invited', profile_id: OPP, expires_at: IN_72H })
  })

  it('convite por busca vencido (ainda `invited`, antes do cron) reabre para outra pessoa', async () => {
    const seat = openDuel()
    Object.assign(seat, { status: 'invited', profile_id: OTHER, expires_at: '2026-12-15T14:00:00Z' })
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })
    expect(r.error).toBeUndefined()
    expect(seat).toMatchObject({ status: 'invited', profile_id: OPP })
  })

  it('convite por busca ainda no prazo não reabre', async () => {
    const seat = openDuel()
    Object.assign(seat, { status: 'invited', profile_id: OTHER, expires_at: IN_72H })
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })).error).toBeTruthy()
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })).error).toMatch(/ocupada/)
    expect(seat.profile_id).toBe(OTHER)
    expect(rpcCalls).toHaveLength(0)
  })

  it('a escrita da vaga passa pela RPC que trava o duelo, com a pessoa da sessão como quem convida', async () => {
    const seat = declinedDuel()
    await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })
    await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(rpcCalls.map((c) => c.fn)).toEqual(['duel_invite_seat'])
    expect(rpcCalls[0].args).toEqual({ p_seat: seat.id, p_actor: ME, p_profile: OPP, p_token: null, p_now: NOW.toISOString() })
  })

  it('corrida perdida (a vaga mudou entre ler e gravar): erro em português e nenhum aviso', async () => {
    const seat = declinedDuel()
    // outra escrita toma a vaga entre a leitura da action e a RPC, que decide com o duelo travado
    beforeRpc = () => {
      seat.status = 'accepted'
      seat.profile_id = uid('user-quem-pegou')
    }
    const viaSearch = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: OPP })
    expect(viaSearch.error).toMatch(/ocupada/)
    Object.assign(seat, { status: 'declined', profile_id: OTHER })
    const viaLink = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(viaLink.error).toMatch(/ocupada/)
    expect(viaLink.url).toBeUndefined()
    expect(seat).toMatchObject({ status: 'accepted', profile_id: uid('user-quem-pegou') })
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('o duelo cancelado entre a leitura e a RPC: NOT_JOINABLE vira o texto de duelo que não espera jogadores', async () => {
    const seat = openDuel()
    beforeRpc = () => {
      db.duels[0].status = 'cancelled'
    }
    const r = await createSeatLink({ duelId: uid('duel-1'), seatId: seat.id as string })
    expect(r.error).toBe('Este duelo não está mais aguardando jogadores.')
    expect(seat.invite_token).toBeNull()
  })
})

// ---------------------------------------------------------------------------

describe('dupla e mista: quem convida cada vaga', () => {
  const PARTNER = uid('user-partner')
  beforeEach(() => {
    addProfile(OPP)
    addProfile(OTHER)
    addProfile(PARTNER)
    db.profiles.push({ id: OTHER, full_name: 'Olga Reis', deleted_at: null })
    db.profiles.push({ id: PARTNER, full_name: 'Paula Melo', deleted_at: null })
  })

  it('o criador convida o próprio parceiro (A2) por busca', async () => {
    const { a2 } = doublesDuel()
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: a2.id as string, playerId: OTHER })
    expect(r.error).toBeUndefined()
    expect(a2).toMatchObject({ profile_id: OTHER, status: 'invited', invited_by: ME })
  })

  it('mista: na vaga que precisa de mulher, convidar um homem é recusado', async () => {
    const { a2 } = doublesDuel('mixed')
    setGender(ME, 'M')
    setGender(OTHER, 'M')
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: a2.id as string, playerId: OTHER })
    expect(r.error).toMatch(/jogadora/)
    expect(a2.status).toBe('open')
    expect(rpcCalls).toHaveLength(0)
  })

  it('mista: alvo sem gênero é recusado; com o gênero que falta, convida', async () => {
    const { a2 } = doublesDuel('mixed')
    setGender(ME, 'M')
    setGender(OTHER, null)
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: a2.id as string, playerId: OTHER })).error).toMatch(/gênero/)
    setGender(OTHER, 'F')
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: a2.id as string, playerId: OTHER })).error).toBeUndefined()
    expect(a2).toMatchObject({ profile_id: OTHER, status: 'invited' })
  })

  it('mista: o capitão adversário (B1) pode ser de qualquer gênero', async () => {
    const { b1 } = doublesDuel('mixed')
    setGender(ME, 'M')
    setGender(OPP, 'M')
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: b1.id as string, playerId: OPP })).error).toBeUndefined()
  })

  it('mista: capitão adversário sem gênero é recusado (a mista exige os quatro com gênero)', async () => {
    const { b1 } = doublesDuel('mixed')
    setGender(ME, 'M')
    setGender(OPP, null)
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: b1.id as string, playerId: OPP })).error).toMatch(/gênero/)
  })

  it('o criador não convida o parceiro do adversário (B2)', async () => {
    const { b1, b2 } = doublesDuel()
    Object.assign(b1, { profile_id: OPP, status: 'accepted' })
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: b2.id as string, playerId: OTHER })
    expect(r.error).toMatch(/capitão/)
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: b2.id as string })).error).toMatch(/capitão/)
    expect(b2).toMatchObject({ status: 'open', profile_id: null, invite_token: null })
    expect(rpcCalls).toHaveLength(0)
  })

  it('B2 não abre antes de B1 aceitar', async () => {
    const { b1, b2 } = doublesDuel()
    Object.assign(b1, { profile_id: OPP, status: 'invited', expires_at: IN_72H })
    vi.mocked(getAuthUser).mockResolvedValue({ id: OPP } as never)
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: b2.id as string, playerId: PARTNER })
    expect(r.error).toMatch(/depois que o capitão/)
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: b2.id as string })).error).toMatch(/depois que o capitão/)
    expect(b2).toMatchObject({ status: 'open', profile_id: null, invite_token: null })
  })

  it('o capitão adversário, com B1 aceita, convida o próprio parceiro por busca; o convite conta para ele', async () => {
    const { b1, b2 } = doublesDuel()
    Object.assign(b1, { profile_id: OPP, status: 'accepted' })
    vi.mocked(getAuthUser).mockResolvedValue({ id: OPP } as never)
    const r = await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: b2.id as string, playerId: PARTNER })
    expect(r.error).toBeUndefined()
    expect(b2).toMatchObject({ profile_id: PARTNER, status: 'invited', invited_by: OPP, expires_at: IN_72H })
    expect(rpcCalls[0].args).toMatchObject({ p_actor: OPP, p_profile: PARTNER })
    expect(notifyDuel).toHaveBeenCalledWith(fakeAdmin, { userIds: [PARTNER], kind: 'challenge_received', duelId: uid('duel-1') })
  })

  it('o capitão adversário gera o link do parceiro; o texto chama para fazer dupla', async () => {
    const { b1, b2 } = doublesDuel()
    Object.assign(b1, { profile_id: OPP, status: 'accepted' })
    vi.mocked(getAuthUser).mockResolvedValue({ id: OPP } as never)
    const r = await createSeatLink({ duelId: uid('duel-1'), seatId: b2.id as string })
    expect(r.error).toBeUndefined()
    expect(b2).toMatchObject({ status: 'open', profile_id: null, invited_by: OPP, invite_token: r.url!.split('/').pop() })
    const text = decodeURIComponent(r.whatsappUrl!.replace('https://wa.me/?text=', ''))
    expect(text).toMatch(/^Bruno te chamou para fazer dupla num duelo de Beach Tennis/)
  })

  it('mista: o capitão adversário só convida o gênero que falta no lado dele', async () => {
    const { b1, b2 } = doublesDuel('mixed')
    Object.assign(b1, { profile_id: OPP, status: 'accepted' })
    setGender(OPP, 'M')
    setGender(PARTNER, 'M')
    vi.mocked(getAuthUser).mockResolvedValue({ id: OPP } as never)
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: b2.id as string, playerId: PARTNER })).error).toMatch(/jogadora/)
    setGender(PARTNER, 'F')
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: b2.id as string, playerId: PARTNER })).error).toBeUndefined()
  })

  it('B2 recusada reabre pelo capitão adversário', async () => {
    const { b1, b2 } = doublesDuel()
    Object.assign(b1, { profile_id: OPP, status: 'accepted' })
    Object.assign(b2, { profile_id: PARTNER, status: 'declined', invited_by: OPP, invited_at: '2026-12-14T12:00:00Z', expires_at: '2026-12-17T12:00:00Z' })
    vi.mocked(getAuthUser).mockResolvedValue({ id: OPP } as never)
    const r = await createSeatLink({ duelId: uid('duel-1'), seatId: b2.id as string })
    expect(r.error).toBeUndefined()
    expect(b2).toMatchObject({ status: 'open', profile_id: null, invited_by: OPP, expires_at: IN_72H })
  })

  it('quem não joga o duelo não convida nenhuma vaga', async () => {
    const { a2, b2 } = doublesDuel()
    vi.mocked(getAuthUser).mockResolvedValue({ id: OTHER } as never)
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: a2.id as string, playerId: PARTNER })).error).toBeTruthy()
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: b2.id as string })).error).toBeTruthy()
    expect(rpcCalls).toHaveLength(0)
  })
})

describe('respondToSeat em dupla: quem é avisado', () => {
  const PARTNER = uid('user-partner')

  it('o parceiro do adversário recusa: avisa o capitão que convidou (não o criador)', async () => {
    const { b1, b2 } = doublesDuel()
    Object.assign(b1, { profile_id: OPP, status: 'accepted' })
    Object.assign(b2, { profile_id: PARTNER, status: 'declined', invited_by: OPP })
    vi.mocked(getAuthUser).mockResolvedValue({ id: PARTNER } as never)
    rpcResult = { data: [{ duel_id: uid('duel-1'), scheduled: false }], error: null }
    await respondToSeat(b2.id as string, false)
    expect(notifyDuel).toHaveBeenCalledTimes(1)
    expect(notifyDuel).toHaveBeenCalledWith(fakeAdmin, { userIds: [OPP], kind: 'seat_declined', duelId: uid('duel-1') })
  })

  it('o parceiro do adversário aceita: avisa o capitão que convidou e o criador', async () => {
    const { b1, b2 } = doublesDuel()
    Object.assign(b1, { profile_id: OPP, status: 'accepted' })
    Object.assign(b2, { profile_id: PARTNER, status: 'accepted', invited_by: OPP })
    vi.mocked(getAuthUser).mockResolvedValue({ id: PARTNER } as never)
    rpcResult = { data: [{ duel_id: uid('duel-1'), scheduled: false }], error: null }
    await respondToSeat(b2.id as string, true)
    expect(notifyDuel).toHaveBeenCalledWith(fakeAdmin, { userIds: [ME, OPP], kind: 'seat_accepted', duelId: uid('duel-1') })
  })
})

describe('respondToSeat na mista: o gênero de quem aceita', () => {
  /** Mista minha (eu homem na A1) com a A2 convidada por busca para OTHER, ainda no prazo. */
  function mixedInvite(otherGender: 'M' | 'F' | null) {
    const { a2 } = doublesDuel('mixed')
    Object.assign(a2, { profile_id: OTHER, status: 'invited', invited_by: ME, expires_at: IN_72H })
    setGender(ME, 'M')
    setGender(OTHER, otherGender)
    vi.mocked(getAuthUser).mockResolvedValue({ id: OTHER } as never)
    rpcResult = { data: [{ duel_id: uid('duel-1'), scheduled: false }], error: null }
    return a2
  }

  it('aceitar com o gênero errado é recusado antes da RPC', async () => {
    const a2 = mixedInvite('M')
    const r = await respondToSeat(a2.id as string, true)
    expect(r.error).toMatch(/jogadora/)
    expect(rpcCalls).toHaveLength(0)
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('aceitar sem gênero pede para preencher', async () => {
    const a2 = mixedInvite(null)
    expect((await respondToSeat(a2.id as string, true)).error).toBe('Preencha o gênero para jogar mista.')
    expect(rpcCalls).toHaveLength(0)
  })

  it('com o gênero que falta, aceita pela RPC', async () => {
    const a2 = mixedInvite('F')
    expect((await respondToSeat(a2.id as string, true)).error).toBeUndefined()
    expect(rpcCalls.map((c) => c.fn)).toEqual(['duel_respond_seat'])
  })

  it('recusar não confere gênero', async () => {
    const a2 = mixedInvite('M')
    expect((await respondToSeat(a2.id as string, false)).error).toBeUndefined()
    expect(rpcCalls).toHaveLength(1)
  })

  it('leitura que falha recusa o aceite (falha fechada), sem chamar a RPC', async () => {
    const a2 = mixedInvite('F')
    fails.push({ table: 'profiles', op: 'select', message: 'boom' })
    expect((await respondToSeat(a2.id as string, true)).error).toBeTruthy()
    expect(rpcCalls).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------

describe('respondToSeat', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: OPP } as never)
    addDuel(uid('duel-1'), 'pending_seats', ME)
  })

  it('chama a RPC com a pessoa da sessão e avisa o criador do aceite', async () => {
    rpcResult = { data: [{ duel_id: uid('duel-1'), scheduled: true }], error: null }
    const r = await respondToSeat(uid('seat-9'), true)
    expect(r.error).toBeUndefined()
    expect(rpcCalls).toEqual([{ fn: 'duel_respond_seat', args: { p_seat: uid('seat-9'), p_profile: OPP, p_accept: true } }])
    expect(notifyDuel).toHaveBeenCalledWith(fakeAdmin, { userIds: [ME], kind: 'seat_accepted', duelId: uid('duel-1') })
  })

  it('recusa avisa seat_declined', async () => {
    rpcResult = { data: [{ duel_id: uid('duel-1'), scheduled: false }], error: null }
    await respondToSeat(uid('seat-9'), false)
    expect(rpcCalls[0].args.p_accept).toBe(false)
    expect(notifyDuel).toHaveBeenCalledWith(fakeAdmin, { userIds: [ME], kind: 'seat_declined', duelId: uid('duel-1') })
  })

  it('traduz o código da RPC e não avisa ninguém', async () => {
    rpcResult = { data: null, error: { message: 'DUEL_SEAT_EXPIRED' } }
    const r = await respondToSeat(uid('seat-9'), true)
    expect(r.error).toBe(DUEL_ERROR_MESSAGES.DUEL_SEAT_EXPIRED)
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('resposta que não é booleano não chega à RPC', async () => {
    const r = await respondToSeat(uid('seat-9'), 'sim' as never)
    expect(r.error).toBeTruthy()
    expect(rpcCalls).toHaveLength(0)
  })

  it('sem login recusa sem chamar a RPC', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    expect((await respondToSeat(uid('seat-9'), true)).error).toBeTruthy()
    expect(rpcCalls).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------

describe('cancelDuel', () => {
  it('cancelDuel por quem não joga é recusado', async () => {
    openDuel()
    vi.mocked(getAuthUser).mockResolvedValue({ id: OTHER } as never)
    const r = await cancelDuel(uid('duel-1'))
    expect(r.error).toBeTruthy()
    expect(db.duels[0].status).toBe('pending_seats')
  })

  it('convidado que ainda não aceitou não cancela', async () => {
    const seat = openDuel()
    seat.profile_id = OPP
    seat.status = 'invited'
    vi.mocked(getAuthUser).mockResolvedValue({ id: OPP } as never)
    expect((await cancelDuel(uid('duel-1'))).error).toBeTruthy()
    expect(db.duels[0].status).toBe('pending_seats')
  })

  it('duelo com placar lançado não cancela', async () => {
    addDuel(uid('duel-1'), 'awaiting_confirmation')
    addSeat(uid('duel-1'), 'A', ME, 'accepted')
    addSeat(uid('duel-1'), 'B', OPP, 'accepted')
    const r = await cancelDuel(uid('duel-1'))
    expect(r.error).toMatch(/placar/i)
    expect(db.duels[0].status).toBe('awaiting_confirmation')
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('criador cancela o pendente e avisa quem foi convidado', async () => {
    const seat = openDuel()
    seat.profile_id = OPP
    seat.status = 'invited'
    const r = await cancelDuel(uid('duel-1'))
    expect(r.error).toBeUndefined()
    expect(db.duels[0].status).toBe('cancelled')
    expect(notifyDuel).toHaveBeenCalledWith(fakeAdmin, { userIds: [OPP], kind: 'cancelled', duelId: uid('duel-1') })
  })

  it('jogador com vaga aceita cancela o agendado e avisa o criador', async () => {
    addDuel(uid('duel-1'), 'scheduled')
    addSeat(uid('duel-1'), 'A', ME, 'accepted')
    addSeat(uid('duel-1'), 'B', OPP, 'accepted')
    vi.mocked(getAuthUser).mockResolvedValue({ id: OPP } as never)
    const r = await cancelDuel(uid('duel-1'))
    expect(r.error).toBeUndefined()
    expect(db.duels[0].status).toBe('cancelled')
    expect(notifyDuel).toHaveBeenCalledWith(fakeAdmin, { userIds: [ME], kind: 'cancelled', duelId: uid('duel-1') })
  })

  it('duelo já cancelado ou inexistente: erro', async () => {
    addDuel(uid('duel-1'), 'cancelled')
    addSeat(uid('duel-1'), 'A', ME, 'accepted')
    expect((await cancelDuel(uid('duel-1'))).error).toBeTruthy()
    expect((await cancelDuel(uid('nao-existe'))).error).toBeTruthy()
    expect(notifyDuel).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------

describe('searchPlayers', () => {
  it('busca como a pessoa da sessão', async () => {
    vi.mocked(searchDuelPlayers).mockResolvedValue([{ id: OPP, name: 'Bruno', avatarUrl: null, city: null, sports: [], arenas: [], rank: null }])
    const r = await searchPlayers({ sport: 'beach_tennis', format: 'singles', term: 'bru' })
    expect(r.players).toHaveLength(1)
    expect(vi.mocked(searchDuelPlayers).mock.calls[0][0]).toMatchObject({ viewerId: ME, sport: 'beach_tennis', format: 'singles', term: 'bru' })
  })

  it('sem o meu perfil ativo não busca', async () => {
    db.duel_profiles = []
    const r = await searchPlayers({ sport: 'beach_tennis', format: 'singles', term: 'bru' })
    expect(r.error).toMatch(/Entre nos Duelos/)
    expect(searchDuelPlayers).not.toHaveBeenCalled()
  })

  it('esporte, formato ou gênero inválido não busca', async () => {
    expect((await searchPlayers({ sport: 'golfe', format: 'singles', term: 'bru' })).error).toBeTruthy()
    expect((await searchPlayers({ sport: 'beach_tennis', format: 'x' as never, term: 'bru' })).error).toBeTruthy()
    expect((await searchPlayers({ sport: 'beach_tennis', format: 'singles', term: 'bru', needGender: 'X' as never })).error).toBeTruthy()
    expect(searchDuelPlayers).not.toHaveBeenCalled()
  })

  it('a busca que falha fechado vira mensagem e vai para o Sentry', async () => {
    vi.mocked(searchDuelPlayers).mockRejectedValue(new Error('blocks caiu'))
    const r = await searchPlayers({ sport: 'beach_tennis', format: 'singles', term: 'bru' })
    expect(r.error).toBe('Não foi possível buscar agora. Tente de novo.')
    expect(r.players).toBeUndefined()
    expect(Sentry.captureException).toHaveBeenCalled()
  })
})

describe('ids que não são uuid', () => {
  // Sem a conferência, o Postgres responderia 22P02 e a action devolveria o erro genérico e mandaria
  // ao Sentry um "erro" que é só lixo na entrada. A resposta é a de id inexistente, sem banco.
  const BAD = ['duel-1', 'x', '00000000-0000-0000-0000-00000000000', "1' or '1'='1"]

  it.each(BAD)('%j: "não encontrado" sem tocar no banco nem no Sentry', async (bad) => {
    const from = vi.spyOn(fakeAdmin, 'from')
    const rpc = vi.spyOn(fakeAdmin, 'rpc')
    const seat = openDuel()
    expect((await cancelDuel(bad)).error).toBe('Duelo não encontrado.')
    expect((await respondToSeat(bad, true)).error).toBe(DUEL_ERROR_MESSAGES.DUEL_SEAT_NOT_FOUND)
    expect((await inviteSeatBySearch({ duelId: bad, seatId: seat.id as string, playerId: OPP })).error).toBe('Duelo não encontrado.')
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: bad, playerId: OPP })).error).toBe('Vaga não encontrada.')
    expect((await createSeatLink({ duelId: bad, seatId: seat.id as string })).error).toBe('Duelo não encontrado.')
    expect((await createSeatLink({ duelId: uid('duel-1'), seatId: bad })).error).toBe('Vaga não encontrada.')
    expect(from).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
    expect(Sentry.captureException).not.toHaveBeenCalled()
    from.mockRestore()
    rpc.mockRestore()
  })

  it.each(BAD)('%j como jogador ou parceiro: recusa sem tocar no banco', async (bad) => {
    const seat = openDuel()
    const from = vi.spyOn(fakeAdmin, 'from')
    const rpc = vi.spyOn(fakeAdmin, 'rpc')
    expect((await inviteSeatBySearch({ duelId: uid('duel-1'), seatId: seat.id as string, playerId: bad })).error).toBe(
      'Este jogador não está disponível para duelos neste esporte.',
    )
    expect((await createDuel(createInput({ format: 'doubles', partnerId: bad }))).error).toBe(
      'Este jogador não está disponível para duelos neste esporte.',
    )
    expect(from).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
    expect(Sentry.captureException).not.toHaveBeenCalled()
    from.mockRestore()
    rpc.mockRestore()
  })
})
