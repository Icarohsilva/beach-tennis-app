// features/duelos/searchQueries.test.ts
// Busca de adversários no banco. O cliente do Supabase é um banco em memória com o comportamento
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
}

function resetDb() {
  for (const t of ['profiles', 'duel_profiles', 'duel_blocks', 'memberships', 'organizations', 'duel_seasons', 'duel_standings']) {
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
import { searchDuelPlayers } from './searchQueries'
import { DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { DUEL_LIMITS } from '@/lib/duelos/rules'

const VIEWER = 'p-viewer'
const SEASON = 'season-q4'

interface PlayerOpts {
  sports?: string[]
  left?: boolean
  terms?: string
  gender?: 'M' | 'F' | null
  city?: string | null
  avatar?: string | null
  deleted?: boolean
}

function addPlayer(id: string, name: string, o: PlayerOpts = {}) {
  db.profiles.push({
    id,
    full_name: name,
    avatar_url: o.avatar ?? null,
    city: o.city ?? null,
    gender: o.gender === undefined ? 'F' : o.gender,
    phone: '(11) 99999-0000',
    email: `${id}@exemplo.com`,
    deleted_at: o.deleted ? '2026-01-01T00:00:00Z' : null,
  })
  db.duel_profiles.push({
    profile_id: id,
    sports: o.sports ?? ['beach_tennis'],
    birth_date: '1990-01-01',
    consented_at: '2026-12-01T00:00:00Z',
    terms_version: o.terms ?? DUEL_TERMS_VERSION,
    left_at: o.left ? '2026-12-10T00:00:00Z' : null,
  })
}

function addOrg(id: string, name: string, o: { listed?: boolean; status?: string } = {}) {
  db.organizations.push({ id, name, is_listed: o.listed ?? true, status: o.status ?? 'active' })
}

function addMember(userId: string, orgId: string, o: { archived?: boolean; dependent?: boolean } = {}) {
  db.memberships.push({
    id: `m-${db.memberships.length}`,
    user_id: userId,
    organization_id: orgId,
    archived_at: o.archived ? '2026-11-01T00:00:00Z' : null,
    is_dependent: o.dependent ?? false,
  })
}

function addStanding(profileId: string, points: number, o: { season?: string; sport?: string; format?: string } = {}) {
  db.duel_standings.push({
    season_id: o.season ?? SEASON,
    profile_id: profileId,
    sport: o.sport ?? 'beach_tennis',
    format: o.format ?? 'singles',
    points,
    wins: 0,
    losses: 0,
  })
}

const search = (term: string, extra: Partial<Parameters<typeof searchDuelPlayers>[0]> = {}) =>
  searchDuelPlayers({ viewerId: VIEWER, sport: 'beach_tennis', format: 'singles', term, ...extra })

const ids = (cards: Array<{ id: string }>) => cards.map((c) => c.id)

beforeEach(() => {
  resetDb()
  vi.mocked(Sentry.captureException).mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // 15/12/2026 12:00 em Brasília: o 4º trimestre, que começa em 2026-10-01.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-15T15:00:00Z'))
  addPlayer(VIEWER, 'Eu Mesmo Ana')
  db.duel_seasons.push({ id: SEASON, starts_on: '2026-10-01', ends_on: '2026-12-31', status: 'active' })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('sem busca, sem banco', () => {
  it('termo curto demais devolve [] e NÃO toca o banco: não há como listar gente digitando pouco', async () => {
    addPlayer('p-1', 'Ana Silva')
    for (const term of ['', 'a', 'an', '  an  ', '***', '   ']) {
      expect(await search(term)).toEqual([])
    }
    expect(tableCalls).toEqual([])
  })

  it('esporte fora da lista devolve [] sem tocar o banco', async () => {
    addPlayer('p-1', 'Ana Silva', { sports: ['golfe'] })
    expect(await search('Ana', { sport: 'golfe' as never })).toEqual([])
    expect(tableCalls).toEqual([])
  })

  it('needGender que não é M nem F devolve [] sem tocar o banco', async () => {
    addPlayer('p-1', 'Ana Silva')
    expect(await search('Ana', { needGender: 'X' as never })).toEqual([])
    expect(tableCalls).toEqual([])
  })

  it('viewerId vazio devolve [] sem tocar o banco', async () => {
    addPlayer('p-1', 'Ana Silva')
    expect(await search('Ana', { viewerId: '' })).toEqual([])
    expect(tableCalls).toEqual([])
  })
})

describe('quem aparece', () => {
  it('só perfil ativo, com o esporte pedido e com o aceite da versão corrente', async () => {
    addPlayer('p-ok', 'Ana Ativa')
    addPlayer('p-saiu', 'Ana Saiu', { left: true })
    addPlayer('p-padel', 'Ana Padel', { sports: ['padel'] })
    addPlayer('p-velho', 'Ana Termo Velho', { terms: '2025-01-01-antigo' })
    addPlayer('p-dois', 'Ana Dois Esportes', { sports: ['padel', 'beach_tennis'] })

    const out = await search('Ana')
    expect(ids(out).sort()).toEqual(['p-dois', 'p-ok'])
  })

  it('o esporte vem do argumento: a mesma pessoa só aparece onde aceitou duelo', async () => {
    addPlayer('p-1', 'Ana Padel', { sports: ['padel'] })
    expect(await search('Ana')).toEqual([])
    expect(ids(await search('Ana', { sport: 'padel' }))).toEqual(['p-1'])
  })

  it('não devolve a própria pessoa, mesmo que o nome case', async () => {
    addPlayer('p-1', 'Ana Silva')
    expect(ids(await search('Ana'))).toEqual(['p-1'])
  })

  it('identidade apagada (deleted_at) não é achada', async () => {
    addPlayer('p-1', 'Ana Silva')
    addPlayer('p-2', 'Ana Apagada', { deleted: true })
    expect(ids(await search('Ana'))).toEqual(['p-1'])
  })

  it('casa por parte do nome, sem diferenciar maiúscula', async () => {
    addPlayer('p-1', 'Maria Luiza Souza')
    addPlayer('p-2', 'Bruno Costa')
    expect(ids(await search('LUIZA'))).toEqual(['p-1'])
  })

  it('o escape vale: "50%" procura o texto 50%, não "50" seguido de qualquer coisa', async () => {
    addPlayer('p-1', 'Zé 50% Silva')
    addPlayer('p-2', 'Zeca 500 Silva')
    addPlayer('p-3', 'Zita 50_ Silva')
    expect(ids(await search('50%'))).toEqual(['p-1'])
    expect(ids(await search('50_'))).toEqual(['p-3'])
  })
})

describe('bloqueio nos dois sentidos', () => {
  it('some quem eu bloqueei e quem me bloqueou; bloqueio entre outras pessoas não conta', async () => {
    addPlayer('p-eu-bloqueei', 'Ana Bloqueada')
    addPlayer('p-me-bloqueou', 'Ana Me Bloqueou')
    addPlayer('p-livre', 'Ana Livre')
    addPlayer('p-x', 'Ana X')
    db.duel_blocks.push(
      { blocker_id: VIEWER, blocked_id: 'p-eu-bloqueei' },
      { blocker_id: 'p-me-bloqueou', blocked_id: VIEWER },
      { blocker_id: 'p-livre', blocked_id: 'p-x' },
    )
    expect(ids(await search('Ana')).sort()).toEqual(['p-livre', 'p-x'])
  })

  it('falha ao ler os bloqueios NÃO vira lista sem filtro: a busca falha fechada', async () => {
    addPlayer('p-1', 'Ana Silva')
    failTables.add('duel_blocks')
    await expect(search('Ana')).rejects.toThrow(/duel_blocks|bloque/i)
  })
})

describe('dependentes', () => {
  it('quem tem vínculo de dependente em qualquer academia, ativo ou não, fica de fora', async () => {
    addOrg('org-1', 'Arena Um')
    addPlayer('p-dep', 'Ana Dependente')
    addPlayer('p-dep-arquivado', 'Ana Dep Arquivada')
    addPlayer('p-adulta', 'Ana Adulta')
    addMember('p-dep', 'org-1', { dependent: true })
    addMember('p-dep-arquivado', 'org-1', { dependent: true, archived: true })
    addMember('p-adulta', 'org-1')
    expect(ids(await search('Ana'))).toEqual(['p-adulta'])
  })

  it('a checagem anda por lotes até juntar o teto: 210 dependentes na frente não escondem os demais', async () => {
    addOrg('org-1', 'Arena Um')
    // Os dependentes vêm primeiro na ordem alfabética ("Ana A...") e passam do lote de 200.
    for (let i = 0; i < 210; i++) {
      const id = `p-dep-${String(i).padStart(3, '0')}`
      addPlayer(id, `Ana A Dep ${String(i).padStart(3, '0')}`)
      addMember(id, 'org-1', { dependent: true })
    }
    for (let i = 0; i < 5; i++) addPlayer(`p-ok-${i}`, `Ana Z Ok ${i}`)

    const out = await search('Ana')
    expect(ids(out)).toEqual(['p-ok-0', 'p-ok-1', 'p-ok-2', 'p-ok-3', 'p-ok-4'])
    const depQueries = selects.filter((s) => s.table === 'memberships' && s.cols === 'user_id')
    expect(depQueries.length).toBe(2)
  })

  it('juntou o teto no primeiro lote: não consulta o segundo', async () => {
    for (let i = 0; i < 230; i++) addPlayer(`p-${String(i).padStart(3, '0')}`, `Ana ${String(i).padStart(3, '0')}`)
    const out = await search('Ana')
    expect(out.length).toBe(DUEL_LIMITS.searchMaxResults)
    const depQueries = selects.filter((s) => s.table === 'memberships' && s.cols === 'user_id')
    expect(depQueries.length).toBe(1)
  })

  it('falha ao ler dependentes não deixa passar ninguém: a busca falha fechada', async () => {
    addPlayer('p-1', 'Ana Silva')
    failTables.add('memberships')
    await expect(search('Ana')).rejects.toThrow(/memberships|dependent/i)
  })
})

describe('filtro de gênero (mista)', () => {
  beforeEach(() => {
    addPlayer('p-m', 'Ana Homem', { gender: 'M' })
    addPlayer('p-f', 'Ana Mulher', { gender: 'F' })
    addPlayer('p-sem', 'Ana Sem Gênero', { gender: null })
  })

  it('needGender M devolve só homens; sem gênero fica de fora', async () => {
    expect(ids(await search('Ana', { needGender: 'M' }))).toEqual(['p-m'])
  })

  it('needGender F devolve só mulheres', async () => {
    expect(ids(await search('Ana', { needGender: 'F' }))).toEqual(['p-f'])
  })

  it('sem needGender entra todo mundo, inclusive sem gênero', async () => {
    expect(ids(await search('Ana')).sort()).toEqual(['p-f', 'p-m', 'p-sem'])
  })
})

describe('teto de 20 resultados e ordem', () => {
  it('devolve no máximo 20, e os melhores primeiro (nome que começa com o termo)', async () => {
    for (let i = 0; i < 30; i++) addPlayer(`p-${String(i).padStart(2, '0')}`, `Beatriz Ana ${String(i).padStart(2, '0')}`)
    addPlayer('p-zz', 'Ana Primeira')
    const out = await search('Ana')
    expect(out.length).toBe(20)
    expect(out[0].id).toBe('p-zz')
  })

  it('atravessa o corte de 1.000 linhas do PostgREST: quem está depois da página 1 também é achado', async () => {
    for (let i = 0; i < 1040; i++) addPlayer(`p-${String(i).padStart(4, '0')}`, `Beatriz Ana ${i}`)
    addPlayer('p-9999', 'Ana Melhor') // id depois de todos os outros
    const out = await search('Ana')
    expect(out.length).toBe(20)
    expect(out[0].id).toBe('p-9999')
  })
})

describe('o que o cartão mostra, e o que nunca sai', () => {
  it('traz nome, foto, cidade e esportes, e só isso', async () => {
    addPlayer('p-1', 'Ana Silva', { city: 'Fortaleza', avatar: 'https://cdn.exemplo/ana.png', sports: ['beach_tennis', 'padel'] })
    const [card] = await search('Ana')
    expect(card).toEqual({
      id: 'p-1',
      name: 'Ana Silva',
      avatarUrl: 'https://cdn.exemplo/ana.png',
      city: 'Fortaleza',
      sports: ['beach_tennis', 'padel'],
      arenas: [],
      rank: null,
    })
    expect(Object.keys(card).sort()).toEqual(['arenas', 'avatarUrl', 'city', 'id', 'name', 'rank', 'sports'])
  })

  it('telefone, e-mail e nascimento existem no banco e NÃO estão em nenhum cartão', async () => {
    addPlayer('p-1', 'Ana Silva')
    const json = JSON.stringify(await search('Ana'))
    expect(json).not.toContain('99999-0000')
    expect(json).not.toContain('@exemplo.com')
    expect(json).not.toContain('1990-01-01')
    expect(json).not.toMatch(/phone|email|birth/i)
  })

  it('nenhum select pedido ao banco cita telefone, e-mail ou nascimento', async () => {
    addOrg('org-1', 'Arena Um')
    addPlayer('p-1', 'Ana Silva')
    addMember('p-1', 'org-1')
    addStanding('p-1', 12)
    await search('Ana')
    expect(selects.length).toBeGreaterThan(4)
    for (const s of selects) {
      expect(s.cols, `select de ${s.table}`).not.toMatch(/phone|email|birth_date|whatsapp/i)
    }
  })
})

describe('arenas', () => {
  it('só vínculo ativo em arena listada e ativa; sem repetir e em ordem alfabética', async () => {
    addOrg('org-b', 'Beta Arena')
    addOrg('org-a', 'Alfa Arena')
    addOrg('org-oculta', 'Arena Oculta', { listed: false })
    addOrg('org-suspensa', 'Arena Suspensa', { status: 'suspended' })
    addOrg('org-saiu', 'Arena Que Saiu')
    addPlayer('p-1', 'Ana Silva')
    addMember('p-1', 'org-b')
    addMember('p-1', 'org-a')
    addMember('p-1', 'org-oculta')
    addMember('p-1', 'org-suspensa')
    addMember('p-1', 'org-saiu', { archived: true })

    const [card] = await search('Ana')
    expect(card.arenas).toEqual(['Alfa Arena', 'Beta Arena'])
  })

  it('arena de outra pessoa não vaza para o cartão', async () => {
    addOrg('org-a', 'Alfa Arena')
    addPlayer('p-1', 'Ana Silva')
    addPlayer('p-2', 'Ana Souza')
    addMember('p-2', 'org-a')
    const out = await search('Ana')
    expect(out.find((c) => c.id === 'p-1')?.arenas).toEqual([])
    expect(out.find((c) => c.id === 'p-2')?.arenas).toEqual(['Alfa Arena'])
  })

  it('falha ao ler as arenas é enfeite perdido: o cartão sai sem arenas e o erro vai para o Sentry', async () => {
    addOrg('org-a', 'Alfa Arena')
    addPlayer('p-1', 'Ana Silva')
    addMember('p-1', 'org-a')
    // Derruba só a leitura das arenas (o select com embed de organizations); a checagem de
    // dependentes, que também lê memberships, segue funcionando.
    failWhen = (table, cols) => table === 'memberships' && cols.includes('organizations')
    const out = await search('Ana')
    expect(out.map((c) => c.id)).toEqual(['p-1'])
    expect(out[0].arenas).toEqual([])
    expect(Sentry.captureException).toHaveBeenCalled()
  })
})

describe('ranking da temporada corrente', () => {
  it('traz pontos e posição: 1 + quantos têm MAIS pontos no esporte e formato', async () => {
    addPlayer('p-1', 'Ana Primeira')
    addPlayer('p-2', 'Ana Segunda')
    addPlayer('p-3', 'Ana Terceira')
    addStanding('p-1', 40)
    addStanding('p-2', 30)
    addStanding('p-3', 12)
    const out = await search('Ana')
    const byId = Object.fromEntries(out.map((c) => [c.id, c.rank]))
    expect(byId).toEqual({
      'p-1': { position: 1, points: 40 },
      'p-2': { position: 2, points: 30 },
      'p-3': { position: 3, points: 12 },
    })
  })

  it('quem não está na busca também ocupa posição: a conta é sobre o ranking inteiro', async () => {
    addPlayer('p-1', 'Ana Silva')
    addPlayer('p-fora', 'Bruno Costa') // não casa com "Ana", mas está à frente no ranking
    addStanding('p-fora', 99)
    addStanding('p-1', 15)
    const [card] = await search('Ana')
    expect(card.rank).toEqual({ position: 2, points: 15 })
  })

  it('empate de pontos divide a posição', async () => {
    addPlayer('p-1', 'Ana Um')
    addPlayer('p-2', 'Ana Dois')
    addPlayer('p-3', 'Ana Tres')
    addStanding('p-1', 30)
    addStanding('p-2', 30)
    addStanding('p-3', 12)
    const byId = Object.fromEntries((await search('Ana')).map((c) => [c.id, c.rank]))
    expect(byId['p-1']).toEqual({ position: 1, points: 30 })
    expect(byId['p-2']).toEqual({ position: 1, points: 30 })
    expect(byId['p-3']).toEqual({ position: 3, points: 12 })
  })

  it('só conta o esporte e o formato do duelo, e só a temporada corrente', async () => {
    addPlayer('p-1', 'Ana Silva')
    addStanding('p-1', 12)
    addStanding('p-x1', 99, { sport: 'padel' })
    addStanding('p-x2', 99, { format: 'doubles' })
    addStanding('p-x3', 99, { season: 'season-q3' })
    db.duel_seasons.push({ id: 'season-q3', starts_on: '2026-07-01', ends_on: '2026-09-30', status: 'closed' })
    const [card] = await search('Ana')
    expect(card.rank).toEqual({ position: 1, points: 12 })
  })

  it('a posição segue o formato pedido, não o do cartão: dupla lê as linhas de dupla', async () => {
    addPlayer('p-1', 'Ana Silva')
    addStanding('p-1', 12) // singles
    addStanding('p-1', 40, { format: 'doubles' })
    const [card] = await search('Ana', { format: 'doubles' })
    expect(card.rank).toEqual({ position: 1, points: 40 })
  })

  it('sem linha no ranking, rank é null', async () => {
    addPlayer('p-1', 'Ana Silva')
    const [card] = await search('Ana')
    expect(card.rank).toBeNull()
  })

  it('sem temporada do trimestre corrente, rank é null para todos e ninguém quebra', async () => {
    db.duel_seasons.length = 0
    db.duel_seasons.push({ id: 'season-q3', starts_on: '2026-07-01', ends_on: '2026-09-30', status: 'closed' })
    addPlayer('p-1', 'Ana Silva')
    addStanding('p-1', 12, { season: 'season-q3' })
    const [card] = await search('Ana')
    expect(card.rank).toBeNull()
  })

  it('a temporada é a do dia em BRT: 23:30 de 31/03 ainda é o 1º trimestre', async () => {
    db.duel_seasons.push({ id: 'season-q1', starts_on: '2026-01-01', ends_on: '2026-03-31', status: 'active' })
    vi.setSystemTime(new Date('2026-04-01T02:30:00Z')) // 23:30 de 31/03 em Brasília
    addPlayer('p-1', 'Ana Silva')
    addStanding('p-1', 21, { season: 'season-q1' })
    const [card] = await search('Ana')
    expect(card.rank).toEqual({ position: 1, points: 21 })
  })

  it('falha ao ler o ranking é enfeite perdido: rank null e o erro vai para o Sentry', async () => {
    addPlayer('p-1', 'Ana Silva')
    addStanding('p-1', 12)
    failTables.add('duel_standings')
    const [card] = await search('Ana')
    expect(card.rank).toBeNull()
    expect(Sentry.captureException).toHaveBeenCalled()
  })
})
