// features/duelos/rankingQueries.test.ts
// Ranking, temporada e retrospecto. Mesmo banco em memória de searchQueries.test.ts (cópia, com as
// tabelas de duelo e o operador `lt`). Original: busca de adversários no banco. O cliente do Supabase é um banco em memória com o comportamento
// que importa aqui: filtros de verdade (eq, neq, is, in, contains, gt, ilike com o escape do
// Postgres), embed `tabela!inner(...)` com filtro na coluna embutida, projeção só do que o select
// pede, `order`/`range` e o corte de 1.000 linhas do PostgREST (que o `fetchAllPages` tem de
// atravessar). Cada select pedido fica registrado para provar que telefone, e-mail e data de
// nascimento nunca são lidos.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
type DbError = { message: string }

const db: Record<string, Row[]> = {}
let selects: Array<{ table: string; cols: string }>
let tableCalls: string[]
let failTables: Set<string>
let failWhen: ((table: string, cols: string) => boolean) | null

const MAX_ROWS = 1000 // `max_rows` do PostgREST hospedado: corta em silêncio

// Relações que o PostgREST resolve pela FK: `tabela.nomeDoEmbed` -> coluna local e tabela de destino.
const EMBEDS: Record<string, { fk: string; table: string }> = {
  'duel_profiles.profiles': { fk: 'profile_id', table: 'profiles' },
  'memberships.organizations': { fk: 'organization_id', table: 'organizations' },
  'duel_seats.duels': { fk: 'duel_id', table: 'duels' },
}

function resetDb() {
  for (const t of ['profiles', 'duel_profiles', 'duel_blocks', 'memberships', 'organizations', 'duel_seasons', 'duel_standings', 'duels', 'duel_seats', 'duel_results']) {
    db[t] = []
  }
  selects = []
  tableCalls = []
  failTables = new Set()
  failWhen = null
}

function splitTop(s: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      out.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

function parseSelect(cols: string) {
  const plain: string[] = []
  const embeds: Array<{ name: string; inner: boolean; cols: string[] }> = []
  for (const tok of splitTop(cols)) {
    const m = tok.match(/^(\w+)(!inner)?\(([\s\S]*)\)$/)
    if (m) embeds.push({ name: m[1], inner: !!m[2], cols: splitTop(m[3]) })
    else plain.push(tok)
  }
  return { plain, embeds }
}

function pick(row: Row | null, cols: string[]): Row | null {
  if (!row) return null
  const out: Row = {}
  for (const c of cols) out[c] = row[c]
  return out
}

function get(ctx: Row, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, k) => (acc == null ? undefined : (acc as Row)[k]), ctx)
}

// LIKE do Postgres: `%` e `_` são curingas, a barra invertida escapa o próximo caractere.
function likeToRegex(pattern: string): RegExp {
  let src = ''
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]
    if (ch === '\\' && i + 1 < pattern.length) {
      src += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    } else if (ch === '%') src += '.*'
    else if (ch === '_') src += '.'
    else src += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${src}$`, 'is')
}

function makeBuilder(table: string) {
  tableCalls.push(table)
  let cols = '*'
  let countMode = false
  let head = false
  let maybe = false
  let range: [number, number] | null = null
  let max = Infinity
  const orders: Array<{ col: string; asc: boolean }> = []
  const filters: Array<(ctx: Row) => boolean> = []

  const run = (): { data: unknown; error: DbError | null; count: number | null } => {
    if (failTables.has(table) || failWhen?.(table, cols)) return { data: null, error: { message: `falha em ${table}` }, count: null }

    const sel = parseSelect(cols)
    let rows: Array<{ ctx: Row }> = (db[table] ?? []).map((r) => ({ ctx: { ...r } }))
    for (const e of sel.embeds) {
      const def = EMBEDS[`${table}.${e.name}`]
      if (!def) throw new Error(`embed sem relação cadastrada no fake: ${table}.${e.name}`)
      rows = rows.flatMap(({ ctx }) => {
        const rel = (db[def.table] ?? []).find((r) => r.id === ctx[def.fk]) ?? null
        if (!rel && e.inner) return [] // !inner: sem par, a linha de cima cai
        return [{ ctx: { ...ctx, [e.name]: rel } }]
      })
    }
    rows = rows.filter(({ ctx }) => filters.every((f) => f(ctx)))
    for (const o of [...orders].reverse()) {
      rows.sort((a, b) => {
        const x = get(a.ctx, o.col) as string | number
        const y = get(b.ctx, o.col) as string | number
        return (x < y ? -1 : x > y ? 1 : 0) * (o.asc ? 1 : -1)
      })
    }
    const total = rows.length
    if (range) rows = rows.slice(range[0], range[1] + 1)
    rows = rows.slice(0, Math.min(max, MAX_ROWS))

    const out = rows.map(({ ctx }) => {
      const o: Row = sel.plain.length === 1 && sel.plain[0] === '*' ? { ...ctx } : (pick(ctx, sel.plain) as Row)
      for (const e of sel.embeds) o[e.name] = pick(ctx[e.name], e.cols)
      return o
    })
    if (head) return { data: null, error: null, count: total }
    return { data: maybe ? (out[0] ?? null) : out, error: null, count: countMode ? total : null }
  }

  const b = {
    select(c?: string, opts?: { count?: string; head?: boolean }) {
      cols = c ?? '*'
      selects.push({ table, cols })
      countMode = !!opts?.count
      head = !!opts?.head
      return b
    },
    eq(col: string, v: unknown) { filters.push((r) => get(r, col) === v); return b },
    neq(col: string, v: unknown) { filters.push((r) => get(r, col) !== v); return b },
    lt(col: string, v: number) { filters.push((r) => (get(r, col) as number) < v); return b },
    gt(col: string, v: number) { filters.push((r) => (get(r, col) as number) > v); return b },
    is(col: string, v: null) { filters.push((r) => (get(r, col) ?? null) === v); return b },
    in(col: string, vs: unknown[]) { filters.push((r) => vs.includes(get(r, col))); return b },
    contains(col: string, vs: unknown[]) {
      filters.push((r) => {
        const val = get(r, col)
        return Array.isArray(val) && vs.every((x) => val.includes(x))
      })
      return b
    },
    ilike(col: string, pattern: string) {
      const re = likeToRegex(pattern)
      filters.push((r) => typeof get(r, col) === 'string' && re.test(get(r, col) as string))
      return b
    },
    order(col: string, o?: { ascending?: boolean }) { orders.push({ col, asc: o?.ascending !== false }); return b },
    range(from: number, to: number) { range = [from, to]; return b },
    limit(n: number) { max = n; return b },
    maybeSingle() { maybe = true; return b },
    then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
      try { return Promise.resolve(run()).then(resolve, reject) } catch (e) { return Promise.reject(e).then(resolve, reject) }
    },
  }
  return b
}

const fakeAdmin = { from: (table: string) => makeBuilder(table) }

vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => fakeAdmin }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import * as Sentry from '@sentry/nextjs'
import { getDuelStandings, getMyDuelSeason, getDuelHistory, getHeadToHead, getSeasonChampions } from './rankingQueries'
import { DUEL_TERMS_VERSION } from '@/lib/duelos/consent'

const SEASON = 'season-q4'
const OLD_SEASON = 'season-q3'

function addPlayer(id: string, name: string, o: { left?: boolean; terms?: string; city?: string | null; deleted?: boolean } = {}) {
  db.profiles.push({
    id,
    full_name: name,
    avatar_url: null,
    city: o.city ?? null,
    phone: '(11) 99999-0000',
    email: `${id}@exemplo.com`,
    deleted_at: o.deleted ? '2026-01-01T00:00:00Z' : null,
  })
  db.duel_profiles.push({
    profile_id: id,
    sports: ['beach_tennis'],
    birth_date: '1990-01-01',
    terms_version: o.terms ?? DUEL_TERMS_VERSION,
    left_at: o.left ? '2026-12-10T00:00:00Z' : null,
  })
}

function addStanding(profileId: string, points: number, wins = 0, losses = 0, o: { season?: string; sport?: string; format?: string } = {}) {
  db.duel_standings.push({
    season_id: o.season ?? SEASON,
    profile_id: profileId,
    sport: o.sport ?? 'beach_tennis',
    format: o.format ?? 'singles',
    points,
    wins,
    losses,
  })
}

let duelSeq = 0
/** Duelo simples confirmado: `a` e `b` são os ids dos lados A e B; `scoreA > scoreB` => A vence. */
function addDuel(a: string | null, b: string | null, scoreA: number, scoreB: number, o: { ranked?: boolean; status?: string; result?: string } = {}) {
  const id = `d-${++duelSeq}`
  db.duels.push({ id, status: o.status ?? 'finished', ranked: o.ranked ?? true })
  db.duel_seats.push(
    { id: `${id}-a`, duel_id: id, side: 'A', seat: 1, profile_id: a, status: 'accepted' },
    { id: `${id}-b`, duel_id: id, side: 'B', seat: 1, profile_id: b, status: 'accepted' },
  )
  db.duel_results.push({ duel_id: id, score_a: scoreA, score_b: scoreB, status: o.result ?? 'confirmed' })
  return id
}

beforeEach(() => {
  resetDb()
  duelSeq = 0
  vi.mocked(Sentry.captureException).mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-15T15:00:00Z'))
  db.duel_seasons.push(
    { id: SEASON, starts_on: '2026-10-01', ends_on: '2026-12-31', status: 'active' },
    { id: OLD_SEASON, starts_on: '2026-07-01', ends_on: '2026-09-30', status: 'closed' },
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('getDuelStandings', () => {
  it('ordena por pontos, vitórias e derrotas, com posição de empate (1, 1, 3)', async () => {
    for (const [id, n] of [['p-a', 'Ana'], ['p-b', 'Bia'], ['p-c', 'Cris'], ['p-d', 'Dani']]) addPlayer(id, n)
    addStanding('p-a', 24, 2, 0)
    addStanding('p-b', 24, 2, 0)
    addStanding('p-c', 12, 1, 0)
    addStanding('p-d', 30, 2, 1)
    const out = await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' } })
    expect(out.map((c) => [c.id, c.rank?.position])).toEqual([['p-d', 1], ['p-a', 2], ['p-b', 2], ['p-c', 4]])
  })

  it('só jogadores ativos com o aceite corrente; quem saiu ou apagou a conta não ocupa posição', async () => {
    addPlayer('p-ok', 'Ok')
    addPlayer('p-saiu', 'Saiu', { left: true })
    addPlayer('p-velho', 'Velho', { terms: 'antigo' })
    addPlayer('p-apagado', 'Apagado', { deleted: true })
    for (const id of ['p-saiu', 'p-velho', 'p-apagado']) addStanding(id, 100, 5, 0)
    addStanding('p-ok', 12, 1, 0)
    const out = await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' } })
    expect(out.map((c) => [c.id, c.rank?.position])).toEqual([['p-ok', 1]])
  })

  it('só o esporte e formato pedidos, e a temporada pedida (padrão: a corrente)', async () => {
    addPlayer('p-1', 'Um')
    addStanding('p-1', 12, 1, 0)
    addStanding('p-1', 99, 9, 0, { sport: 'padel' })
    addStanding('p-1', 99, 9, 0, { format: 'doubles' })
    addStanding('p-1', 50, 4, 0, { season: OLD_SEASON })
    expect((await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' } }))[0].rank?.points).toBe(12)
    expect((await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' }, seasonId: OLD_SEASON }))[0].rank?.points).toBe(50)
  })

  it('sem temporada corrente devolve []', async () => {
    db.duel_seasons.length = 0
    expect(await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' } })).toEqual([])
  })

  it('cidade: só a cidade pedida, e a posição é dentro do recorte', async () => {
    addPlayer('p-a', 'Ana', { city: 'Recife' })
    addPlayer('p-b', 'Bia', { city: 'São Paulo' })
    addPlayer('p-c', 'Cris', { city: 'recife' })
    addStanding('p-a', 12, 1, 0)
    addStanding('p-b', 99, 5, 0)
    addStanding('p-c', 30, 2, 0)
    const out = await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'city', city: 'Recife' } })
    expect(out.map((c) => [c.id, c.rank?.position])).toEqual([['p-c', 1], ['p-a', 2]])
  })

  it('arena: só vínculo ativo em arena listada e ativa daquele orgId', async () => {
    db.organizations.push({ id: 'org-1', name: 'Arena Um', is_listed: true, status: 'active' }, { id: 'org-2', name: 'Oculta', is_listed: false, status: 'active' })
    for (const id of ['p-in', 'p-arquivado', 'p-outra', 'p-fora']) addPlayer(id, id)
    const m = (u: string, org: string, archived = false) =>
      db.memberships.push({ id: `m-${db.memberships.length}`, user_id: u, organization_id: org, archived_at: archived ? '2026-01-01' : null, is_dependent: false })
    m('p-in', 'org-1')
    m('p-arquivado', 'org-1', true)
    m('p-outra', 'org-2')
    for (const id of ['p-in', 'p-arquivado', 'p-outra', 'p-fora']) addStanding(id, 12, 1, 0)
    const out = await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'arena', orgId: 'org-1' } })
    expect(out.map((c) => c.id)).toEqual(['p-in'])
    expect(out[0].arenas).toEqual(['Arena Um'])
    expect(await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'arena', orgId: 'org-2' } })).toEqual([])
  })

  it('limit corta depois de ordenar', async () => {
    for (let i = 0; i < 5; i++) {
      addPlayer(`p-${i}`, `P${i}`)
      addStanding(`p-${i}`, i * 10, 1, 0)
    }
    const out = await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' }, limit: 2 })
    expect(out.map((c) => c.id)).toEqual(['p-4', 'p-3'])
  })

  it('atravessa o corte de 1.000 linhas do PostgREST', async () => {
    for (let i = 0; i < 1100; i++) {
      const id = `p-${String(i).padStart(4, '0')}`
      addPlayer(id, id)
      addStanding(id, i, 1, 0)
    }
    const out = await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' }, limit: 100 })
    expect(out[0].id).toBe('p-1099')
  })

  it('falha de leitura lança (fail-closed), não devolve lista sem filtro', async () => {
    addPlayer('p-1', 'Um')
    addStanding('p-1', 12, 1, 0)
    failTables.add('duel_profiles')
    await expect(getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' } })).rejects.toThrow()
  })
})

describe('getMyDuelSeason', () => {
  beforeEach(() => {
    for (const [id, pts, w, l] of [['p-a', 30, 2, 0], ['p-me', 15, 1, 1], ['p-c', 12, 1, 0]] as const) {
      addPlayer(id, id)
      addStanding(id, pts, w, l)
    }
  })

  it('posição, total, números e pontos para passar quem está acima', async () => {
    expect(await getMyDuelSeason('p-me', 'beach_tennis', 'singles')).toEqual({ position: 2, total: 3, points: 15, wins: 1, losses: 1, pointsToNext: 16 })
  })

  it('o líder não tem próximo', async () => {
    expect((await getMyDuelSeason('p-a', 'beach_tennis', 'singles')).pointsToNext).toBeNull()
  })

  it('sem linha no ranking: position null, zeros e o total do campo', async () => {
    addPlayer('p-novo', 'Novo')
    expect(await getMyDuelSeason('p-novo', 'beach_tennis', 'singles')).toEqual({ position: null, total: 3, points: 0, wins: 0, losses: 0, pointsToNext: null })
  })

  it('quem saiu dos Duelos não ocupa posição de ninguém', async () => {
    addPlayer('p-fantasma', 'Fantasma', { left: true })
    addStanding('p-fantasma', 500, 9, 0)
    expect((await getMyDuelSeason('p-me', 'beach_tennis', 'singles')).position).toBe(2)
  })

  it('sem temporada corrente: tudo vazio', async () => {
    db.duel_seasons.length = 0
    expect((await getMyDuelSeason('p-me', 'beach_tennis', 'singles')).position).toBeNull()
  })
})

describe('getDuelHistory', () => {
  beforeEach(() => {
    addPlayer('me', 'Eu')
    addPlayer('ana', 'Ana')
    addPlayer('bia', 'Bia')
  })

  it('totais e por adversário; só duelos confirmados contam', async () => {
    addDuel('me', 'ana', 6, 3) // vitória
    addDuel('ana', 'me', 6, 2) // derrota (eu sou B)
    addDuel('me', 'bia', 6, 0, { ranked: false }) // vitória amistoso
    addDuel('me', 'bia', 6, 0, { status: 'expired', result: 'expired' }) // fora
    addDuel('me', 'bia', 6, 0, { status: 'contested', result: 'contested' }) // fora
    const h = await getDuelHistory('me')
    expect(h.wins).toBe(2)
    expect(h.losses).toBe(1)
    expect(h.ranked).toBe(2)
    expect(h.friendly).toBe(1)
    expect(h.ranked + h.friendly).toBe(h.wins + h.losses)
    expect(h.byOpponent).toEqual([
      { opponentId: 'ana', name: 'Ana', avatarUrl: null, wins: 1, losses: 1 },
      { opponentId: 'bia', name: 'Bia', avatarUrl: null, wins: 1, losses: 0 },
    ])
  })

  it('quem saiu dos Duelos, foi apagado ou perdeu a vaga vira "Jogador removido", sem id', async () => {
    addPlayer('saiu', 'Nome Real Saiu', { left: true })
    addPlayer('apagado', 'Nome Real Apagado', { deleted: true })
    addDuel('me', 'saiu', 6, 1)
    addDuel('me', 'apagado', 6, 1)
    addDuel('me', null, 1, 6)
    const h = await getDuelHistory('me')
    expect(h.byOpponent).toEqual([{ opponentId: null, name: 'Jogador removido', avatarUrl: null, wins: 2, losses: 1 }])
    expect(JSON.stringify(h)).not.toMatch(/Nome Real/)
  })

  it('em dupla, só quem está do lado oposto é adversário; o parceiro não conta', async () => {
    const id = addDuel('me', 'ana', 6, 2)
    db.duel_seats.push(
      { id: `${id}-a2`, duel_id: id, side: 'A', seat: 2, profile_id: 'bia', status: 'accepted' },
      { id: `${id}-b2`, duel_id: id, side: 'B', seat: 2, profile_id: 'carla', status: 'accepted' },
    )
    addPlayer('carla', 'Carla')
    const h = await getDuelHistory('me')
    expect(h.byOpponent.map((o) => o.opponentId).sort()).toEqual(['ana', 'carla'])
    expect(h.wins).toBe(1)
  })

  it('sem duelos: tudo zerado; atravessa o corte de 1.000 linhas', async () => {
    expect(await getDuelHistory('ninguem')).toEqual({ wins: 0, losses: 0, byOpponent: [], ranked: 0, friendly: 0 })
    for (let i = 0; i < 1050; i++) addDuel('me', 'ana', 6, 1)
    const h = await getDuelHistory('me')
    expect(h.wins).toBe(1050)
    expect(h.byOpponent).toEqual([{ opponentId: 'ana', name: 'Ana', avatarUrl: null, wins: 1050, losses: 0 }])
  })

  it('falha de leitura lança', async () => {
    failTables.add('duel_seats')
    await expect(getDuelHistory('me')).rejects.toThrow()
  })
})

describe('getHeadToHead', () => {
  beforeEach(() => {
    addPlayer('me', 'Eu')
    addPlayer('ana', 'Ana')
    addPlayer('bia', 'Bia')
  })

  it('placar do par e jogos do mais novo ao mais antigo, com os lados invertidos certos', async () => {
    const d1 = addDuel('me', 'ana', 6, 3) // vitória (eu A)
    const d2 = addDuel('ana', 'me', 6, 2) // derrota (eu B)
    const d3 = addDuel('me', 'ana', 6, 0, { ranked: false }) // vitória amistoso
    addDuel('me', 'bia', 6, 0) // outro par: fora
    for (const [id, at] of [[d1, '2026-11-01T10:00:00Z'], [d2, '2026-11-08T10:00:00Z'], [d3, '2026-11-15T10:00:00Z']]) {
      db.duel_results.find((r) => r.duel_id === id)!.resolved_at = at
    }
    const h = await getHeadToHead('me', 'ana')
    expect(h).not.toBeNull()
    expect(h!.opponent).toEqual({ id: 'ana', name: 'Ana', avatarUrl: null })
    expect([h!.wins, h!.losses]).toEqual([2, 1])
    expect(h!.games.map((g) => [g.duelId, g.won, g.mine, g.theirs, g.ranked])).toEqual([
      [d3, true, 6, 0, false],
      [d2, false, 2, 6, true],
      [d1, true, 6, 3, true],
    ])
  })

  it('só duelos confirmados contam', async () => {
    addDuel('me', 'ana', 6, 3)
    addDuel('me', 'ana', 6, 0, { status: 'expired', result: 'expired' })
    addDuel('me', 'ana', 6, 0, { status: 'contested', result: 'contested' })
    const h = await getHeadToHead('me', 'ana')
    expect([h!.wins, h!.losses]).toEqual([1, 0])
  })

  it('em dupla o parceiro não é adversário; o do lado oposto é', async () => {
    const id = addDuel('me', 'ana', 6, 2)
    db.duel_seats.push(
      { id: `${id}-a2`, duel_id: id, side: 'A', seat: 2, profile_id: 'bia', status: 'accepted' },
    )
    expect(await getHeadToHead('me', 'bia')).toBeNull() // bia jogou COM eu
    expect((await getHeadToHead('me', 'ana'))!.wins).toBe(1)
  })

  it('sem confronto confirmado ou adversário que saiu dos Duelos: null (a página vira 404)', async () => {
    expect(await getHeadToHead('me', 'ana')).toBeNull()
    addPlayer('saiu', 'Saiu', { left: true })
    addDuel('me', 'saiu', 6, 1)
    expect(await getHeadToHead('me', 'saiu')).toBeNull()
  })

  it('id que não é uuid-like vazio não toca o banco; falha de leitura lança', async () => {
    expect(await getHeadToHead('', 'ana')).toBeNull()
    expect(await getHeadToHead('me', '')).toBeNull()
    addDuel('me', 'ana', 6, 3)
    failTables.add('duel_results')
    await expect(getHeadToHead('me', 'ana')).rejects.toThrow()
  })

  it('corta nos últimos `limit` jogos, mas o placar conta todos', async () => {
    for (let i = 0; i < 25; i++) addDuel('me', 'ana', 6, 1)
    const h = await getHeadToHead('me', 'ana', 20)
    expect(h!.wins).toBe(25)
    expect(h!.games).toHaveLength(20)
  })
})

describe('getSeasonChampions', () => {
  it('só com >= 5 duelos valendo na temporada: 4 não, 5 sim', async () => {
    addPlayer('p-4', 'Quatro')
    addPlayer('p-5', 'Cinco')
    addStanding('p-4', 200, 4, 0) // líder de pontos, mas 4 duelos
    addStanding('p-5', 60, 3, 2)
    const out = await getSeasonChampions(SEASON)
    expect(out.map((c) => [c.sport, c.format, c.player.id])).toEqual([['beach_tennis', 'singles', 'p-5']])
  })

  it('um campeão por esporte × formato, em ordem estável', async () => {
    addPlayer('p-a', 'Ana')
    addPlayer('p-b', 'Bia')
    addStanding('p-a', 60, 5, 0, { sport: 'padel' })
    addStanding('p-b', 60, 5, 0, { sport: 'beach_tennis', format: 'doubles' })
    addStanding('p-a', 70, 5, 0)
    const out = await getSeasonChampions(SEASON)
    expect(out.map((c) => [c.sport, c.format, c.player.id])).toEqual([
      ['beach_tennis', 'doubles', 'p-b'],
      ['beach_tennis', 'singles', 'p-a'],
      ['padel', 'singles', 'p-a'],
    ])
  })

  it('empate total resolve pelo menor id; quem saiu dos Duelos não é campeão', async () => {
    addPlayer('p-z', 'Zé')
    addPlayer('p-b', 'Bia')
    addPlayer('p-fora', 'Fora', { left: true })
    addStanding('p-z', 60, 5, 0)
    addStanding('p-b', 60, 5, 0)
    addStanding('p-fora', 90, 7, 0)
    const out = await getSeasonChampions(SEASON)
    expect(out.map((c) => c.player.id)).toEqual(['p-b'])
  })

  it('temporada sem ninguém elegível devolve []', async () => {
    addPlayer('p-1', 'Um')
    addStanding('p-1', 12, 1, 0)
    expect(await getSeasonChampions(SEASON)).toEqual([])
  })
})

describe('privacidade', () => {
  it('nenhum select lê telefone, e-mail, nascimento ou saúde', async () => {
    addPlayer('me', 'Eu')
    addPlayer('ana', 'Ana')
    addStanding('me', 60, 5, 0)
    addDuel('me', 'ana', 6, 1)
    await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' } })
    await getMyDuelSeason('me', 'beach_tennis', 'singles')
    await getDuelHistory('me')
    await getSeasonChampions(SEASON)
    expect(selects.length).toBeGreaterThan(0)
    for (const s of selects) {
      expect(s.cols).not.toMatch(/phone|email|birth_date|health|saude|\*/i)
    }
  })
})

describe('dependentes ficam fora do ranking', () => {
  const dep = (id: string) =>
    db.memberships.push({ id: `m-${db.memberships.length}`, user_id: id, organization_id: 'org-x', archived_at: null, is_dependent: true })

  it('não aparece na tabela, não ocupa posição nem entra no total dos outros', async () => {
    addPlayer('p-dep', 'Dependente')
    addPlayer('p-a', 'Ana')
    addPlayer('p-me', 'Eu')
    addStanding('p-dep', 500, 9, 0)
    addStanding('p-a', 30, 2, 0)
    addStanding('p-me', 12, 1, 0)
    dep('p-dep')
    const table = await getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' } })
    expect(table.map((c) => c.id)).toEqual(['p-a', 'p-me'])
    const mine = await getMyDuelSeason('p-me', 'beach_tennis', 'singles')
    expect(mine.position).toBe(2)
    expect(mine.total).toBe(2)
    expect(mine.pointsToNext).toBe(19)
  })

  it('não é campeão, mesmo com mais pontos e com 5 ou mais duelos', async () => {
    addPlayer('p-dep', 'Dependente')
    addPlayer('p-a', 'Ana')
    addStanding('p-dep', 500, 9, 0)
    addStanding('p-a', 60, 5, 0)
    dep('p-dep')
    expect((await getSeasonChampions(SEASON)).map((c) => c.player.id)).toEqual(['p-a'])
  })

  it('adversário dependente no retrospecto vira "Jogador removido"', async () => {
    addPlayer('me', 'Eu')
    addPlayer('p-dep', 'Nome Dependente')
    addDuel('me', 'p-dep', 6, 1)
    dep('p-dep')
    const h = await getDuelHistory('me')
    expect(h.byOpponent).toEqual([{ opponentId: null, name: 'Jogador removido', avatarUrl: null, wins: 1, losses: 0 }])
  })

  it('erro ao ler dependentes lança (falha fechada)', async () => {
    addPlayer('p-1', 'Um')
    addStanding('p-1', 60, 5, 0)
    failTables.add('memberships')
    await expect(getDuelStandings({ sport: 'beach_tennis', format: 'singles', scope: { kind: 'br' } })).rejects.toThrow()
    await expect(getMyDuelSeason('p-1', 'beach_tennis', 'singles')).rejects.toThrow()
    await expect(getSeasonChampions(SEASON)).rejects.toThrow()
  })
})

describe('getDuelHistory: dupla com dois adversários removidos', () => {
  it('o duelo conta UMA vez na linha "Jogador removido"', async () => {
    addPlayer('me', 'Eu')
    addPlayer('s1', 'Saiu 1', { left: true })
    addPlayer('s2', 'Saiu 2', { left: true })
    const id = addDuel('me', 's1', 6, 2)
    db.duel_seats.push({ id: `${id}-b2`, duel_id: id, side: 'B', seat: 2, profile_id: 's2', status: 'accepted' })
    const h = await getDuelHistory('me')
    expect(h.wins).toBe(1)
    expect(h.byOpponent).toEqual([{ opponentId: null, name: 'Jogador removido', avatarUrl: null, wins: 1, losses: 0 }])
  })
})
