// features/duelos/profileActions.test.ts
// Entrar e sair dos Duelos. O cliente do Supabase é um banco em memória (filtros de verdade: eq, in,
// is, neq), para provar o que as consultas realmente fazem: qual duelo é cancelado, qual é deixado
// em paz e quem recebe o aviso. A identidade vem de `getAuthUser` (mock), nunca da entrada.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

type Row = Record<string, unknown>
type DbError = { message: string }

interface Fail {
  table: string
  op: 'select' | 'update' | 'upsert'
  message: string
}

const db: Record<string, Row[]> = {}
let fail: Fail | null
let onUpsert: Array<{ table: string; row: Row; options: unknown }>

function resetDb() {
  db.memberships = []
  db.duel_profiles = []
  db.duels = []
  db.duel_seats = []
  fail = null
  onUpsert = []
}

function project(row: Row, cols: string | undefined): Row {
  if (!cols || cols.trim() === '*') return { ...row }
  const out: Row = {}
  for (const c of cols.split(',').map((s) => s.trim())) out[c] = row[c]
  return out
}

function makeBuilder(table: string) {
  let op: 'select' | 'update' | 'upsert' = 'select'
  let payload: Row = {}
  let upsertOptions: { onConflict?: string } | undefined
  let cols: string | undefined
  let returning = false
  let max = Infinity
  let maybe = false
  const filters: Array<(r: Row) => boolean> = []

  const run = (): { data: Row[] | Row | null; error: DbError | null } => {
    if (fail && fail.table === table && fail.op === op) {
      return { data: null, error: { message: fail.message } }
    }
    const rows = (db[table] ??= [])
    if (op === 'select') {
      const found = rows.filter((r) => filters.every((f) => f(r))).slice(0, max).map((r) => project(r, cols))
      return { data: maybe ? (found[0] ?? null) : found, error: null }
    }
    if (op === 'update') {
      const hit = rows.filter((r) => filters.every((f) => f(r)))
      for (const r of hit) Object.assign(r, payload)
      return { data: returning ? hit.map((r) => project(r, cols)) : null, error: null }
    }
    const key = upsertOptions?.onConflict ?? 'id'
    onUpsert.push({ table, row: { ...payload }, options: upsertOptions })
    const existing = rows.find((r) => r[key] === payload[key])
    if (existing) Object.assign(existing, payload)
    else rows.push({ ...payload })
    return { data: null, error: null }
  }

  const b = {
    select(c?: string) {
      if (op === 'select') cols = c
      else {
        returning = true
        cols = c
      }
      return b
    },
    update(p: Row) { op = 'update'; payload = p; return b },
    upsert(p: Row, o?: { onConflict?: string }) { op = 'upsert'; payload = p; upsertOptions = o; return b },
    eq(col: string, v: unknown) { filters.push((r) => r[col] === v); return b },
    neq(col: string, v: unknown) { filters.push((r) => r[col] !== v); return b },
    in(col: string, vs: unknown[]) { filters.push((r) => vs.includes(r[col])); return b },
    is(col: string, v: unknown) { filters.push((r) => (r[col] ?? null) === v); return b },
    // nulo nunca é maior que nada (como no Postgres): vaga sem prazo não passa
    gt(col: string, v: string) { filters.push((r) => r[col] != null && String(r[col]) > v); return b },
    limit(n: number) { max = n; return b },
    maybeSingle() { maybe = true; return b },
    then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
      try { return Promise.resolve(run()).then(resolve, reject) } catch (e) { return Promise.reject(e).then(resolve, reject) }
    },
  }
  return b
}

const fakeAdmin = { from: (table: string) => makeBuilder(table) }

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => fakeAdmin,
  getAuthUser: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/features/duelos/notify', () => ({ notifyDuel: vi.fn() }))

import * as Sentry from '@sentry/nextjs'
import * as actions from './profileActions'
import { enterDuelos, leaveDuelos, getMyDuelProfile } from './profileActions'
import { getAuthUser } from '@/lib/supabase/server'
import { notifyDuel } from '@/features/duelos/notify'
import { DUEL_TERMS_VERSION, DUEL_PUBLIC_FIELDS } from '@/lib/duelos/consent'

const ME = 'user-me'
const OPP = 'user-opp'
const OTHER = 'user-other'

const validInput = () => ({
  sports: ['beach_tennis', 'padel'],
  birthDate: '1990-05-20',
  acceptedTermsVersion: DUEL_TERMS_VERSION,
})

function seat(duelId: string, profileId: string | null, status = 'accepted', n = 1): Row {
  return { id: `${duelId}-${profileId}-${n}`, duel_id: duelId, profile_id: profileId, status, side: n === 1 ? 'A' : 'B', seat: 1 }
}

function duel(id: string, status: string, createdBy: string | null): Row {
  return { id, status, created_by: createdBy }
}

const statusOf = (id: string) => db.duels.find((d) => d.id === id)?.status

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  resetDb()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-15T15:00:00Z'))
  vi.mocked(getAuthUser).mockResolvedValue({ id: ME } as never)
  vi.mocked(notifyDuel).mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('consent.ts', () => {
  it('expõe a versão do aceite e os campos públicos do texto do aceite', () => {
    expect(DUEL_TERMS_VERSION).toBe('2026-12-15-rascunho')
    expect(DUEL_PUBLIC_FIELDS.length).toBe(6)
    // nada que a busca nunca pode expor aparece como campo público
    expect(DUEL_PUBLIC_FIELDS.join(' ').toLowerCase()).not.toMatch(/telefone|e-?mail|nascimento|saúde|whatsapp/)
  })
})

describe('profileActions: só exporta ações assíncronas', () => {
  it('tudo exportado do arquivo use server é função (vira endpoint)', () => {
    for (const [name, value] of Object.entries(actions)) {
      expect(typeof value, name).toBe('function')
    }
    expect(Object.keys(actions).sort()).toEqual(['enterDuelos', 'getMyDuelProfile', 'leaveDuelos'])
  })
})

describe('enterDuelos', () => {
  it('sem login recusa e não grava', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    const r = await enterDuelos(validInput())
    expect(r.error).toBeTruthy()
    expect(onUpsert).toHaveLength(0)
  })

  it('recusa versão antiga do aceite', async () => {
    const r = await enterDuelos({ ...validInput(), acceptedTermsVersion: '2026-01-01-antiga' })
    expect(r.error).toMatch(/termos/i)
    expect(onUpsert).toHaveLength(0)
  })

  it('recusa esporte fora da lista', async () => {
    const r = await enterDuelos({ ...validInput(), sports: ['beach_tennis', 'golfe'] })
    expect(r.error).toMatch(/esporte/i)
    expect(onUpsert).toHaveLength(0)
  })

  it('recusa lista de esportes vazia', async () => {
    const r = await enterDuelos({ ...validInput(), sports: [] })
    expect(r.error).toMatch(/esporte/i)
    expect(onUpsert).toHaveLength(0)
  })

  it('esportes que não é lista devolve erro em vez de lançar', async () => {
    const r = await enterDuelos({ ...validInput(), sports: 'padel' } as never)
    expect(r.error).toMatch(/esporte/i)
    expect(onUpsert).toHaveLength(0)
  })

  it('entrada que nem é objeto devolve erro em vez de lançar', async () => {
    const r = await enterDuelos(undefined as never)
    expect(r.error).toBeTruthy()
    expect(onUpsert).toHaveLength(0)
  })

  it('recusa data de nascimento no futuro', async () => {
    const r = await enterDuelos({ ...validInput(), birthDate: '2027-01-01' })
    expect(r.error).toMatch(/nascimento/i)
    expect(onUpsert).toHaveLength(0)
  })

  it('recusa data de nascimento de hoje (em BRT) e aceita a de ontem', async () => {
    // 15/12/2026 15:00 UTC = 12:00 em Brasília, ainda dia 15
    expect((await enterDuelos({ ...validInput(), birthDate: '2026-12-15' })).error).toMatch(/nascimento/i)
    expect(onUpsert).toHaveLength(0)
    expect((await enterDuelos({ ...validInput(), birthDate: '2026-12-14' })).error).toBeUndefined()
  })

  it('recusa data que não existe ou fora do formato ISO', async () => {
    for (const birthDate of ['2000-02-30', '1990-13-01', '20/05/1990', '1990-5-2', '', 'amanhã', '1800-01-01']) {
      const r = await enterDuelos({ ...validInput(), birthDate })
      expect(r.error, birthDate).toMatch(/nascimento/i)
    }
    expect(onUpsert).toHaveLength(0)
  })

  it('recusa quem tem vínculo de dependente e não grava', async () => {
    db.memberships = [{ id: 'm1', user_id: ME, organization_id: 'org-1', is_dependent: true }]
    const r = await enterDuelos(validInput())
    expect(r.error).toMatch(/dependente/i)
    expect(onUpsert).toHaveLength(0)
  })

  it('só olha os vínculos da própria pessoa: dependente de outra conta não barra', async () => {
    db.memberships = [
      { id: 'm1', user_id: OTHER, organization_id: 'org-1', is_dependent: true },
      { id: 'm2', user_id: ME, organization_id: 'org-1', is_dependent: false },
    ]
    const r = await enterDuelos(validInput())
    expect(r).toEqual({})
    expect(onUpsert).toHaveLength(1)
  })

  it('falha ao consultar os vínculos recusa (falha fechada)', async () => {
    fail = { table: 'memberships', op: 'select', message: 'boom' }
    const r = await enterDuelos(validInput())
    expect(r.error).toBeTruthy()
    expect(onUpsert).toHaveLength(0)
  })

  it('caso válido grava o perfil de duelo da sessão, com aceite e sem saída', async () => {
    const r = await enterDuelos(validInput())
    expect(r).toEqual({})
    expect(onUpsert).toEqual([
      {
        table: 'duel_profiles',
        row: {
          profile_id: ME,
          sports: ['beach_tennis', 'padel'],
          birth_date: '1990-05-20',
          consented_at: '2026-12-15T15:00:00.000Z',
          terms_version: DUEL_TERMS_VERSION,
          left_at: null,
        },
        options: { onConflict: 'profile_id' },
      },
    ])
  })

  it('a identidade vem da sessão: id mandado na entrada é ignorado', async () => {
    await enterDuelos({ ...validInput(), profileId: OTHER, userId: OTHER, profile_id: OTHER } as never)
    expect(onUpsert).toHaveLength(1)
    expect(onUpsert[0].row.profile_id).toBe(ME)
    expect(db.duel_profiles.map((r) => r.profile_id)).toEqual([ME])
  })

  it('esporte repetido entra uma vez só', async () => {
    await enterDuelos({ ...validInput(), sports: ['padel', 'padel', 'tenis'] })
    expect(onUpsert[0].row.sports).toEqual(['padel', 'tenis'])
  })

  it('voltar depois de sair reativa o perfil e renova o aceite', async () => {
    db.duel_profiles = [
      {
        profile_id: ME,
        sports: ['tenis'],
        birth_date: '1990-05-20',
        consented_at: '2026-01-01T00:00:00.000Z',
        terms_version: 'antiga',
        left_at: '2026-06-01T00:00:00.000Z',
      },
    ]
    const r = await enterDuelos({ ...validInput(), sports: ['futevolei'] })
    expect(r).toEqual({})
    expect(db.duel_profiles).toHaveLength(1)
    expect(db.duel_profiles[0]).toMatchObject({
      sports: ['futevolei'],
      left_at: null,
      terms_version: DUEL_TERMS_VERSION,
      consented_at: '2026-12-15T15:00:00.000Z',
    })
  })

  it('erro do banco volta como mensagem em português e vai para o Sentry', async () => {
    fail = { table: 'duel_profiles', op: 'upsert', message: 'violates foreign key' }
    const r = await enterDuelos(validInput())
    expect(r.error).toBeTruthy()
    expect(r.error).not.toMatch(/foreign key/)
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
  })
})

describe('leaveDuelos', () => {
  beforeEach(() => {
    db.duel_profiles = [
      { profile_id: ME, sports: ['padel'], birth_date: '1990-05-20', consented_at: 'x', terms_version: 'v', left_at: null },
    ]
  })

  it('sem login recusa e não mexe em nada', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    db.duels = [duel('d1', 'scheduled', OPP)]
    db.duel_seats = [seat('d1', ME), seat('d1', OPP, 'accepted', 2)]
    const r = await leaveDuelos()
    expect(r.error).toBeTruthy()
    expect(db.duel_profiles[0].left_at).toBeNull()
    expect(statusOf('d1')).toBe('scheduled')
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('define left_at e cancela o duelo agendado em que tem vaga, avisando o adversário (Review Focus 5)', async () => {
    db.duels = [duel('d1', 'scheduled', OPP)]
    db.duel_seats = [seat('d1', ME, 'accepted', 2), seat('d1', OPP, 'accepted', 1)]

    const r = await leaveDuelos()

    expect(r).toEqual({})
    expect(db.duel_profiles[0].left_at).toBe('2026-12-15T15:00:00.000Z')
    expect(statusOf('d1')).toBe('cancelled')
    expect(notifyDuel).toHaveBeenCalledTimes(1)
    const [, input] = vi.mocked(notifyDuel).mock.calls[0]
    expect(input.kind).toBe('cancelled')
    expect(input.duelId).toBe('d1')
    expect(input.userIds).toEqual([OPP])
  })

  it('cancela o duelo em pending_seats que a pessoa criou e avisa quem já aceitou', async () => {
    db.duels = [duel('d2', 'pending_seats', ME)]
    db.duel_seats = [seat('d2', ME, 'accepted', 1), seat('d2', OPP, 'accepted', 2), seat('d2', null, 'open', 3)]

    await leaveDuelos()

    expect(statusOf('d2')).toBe('cancelled')
    const [, input] = vi.mocked(notifyDuel).mock.calls[0]
    expect(input.userIds).toEqual([OPP])
  })

  it('duelo criado por ela sem nenhuma vaga dela ainda é cancelado (o criador sai)', async () => {
    db.duels = [duel('d2', 'pending_seats', ME)]
    db.duel_seats = [seat('d2', OPP, 'invited', 2)]

    await leaveDuelos()

    expect(statusOf('d2')).toBe('cancelled')
    expect(vi.mocked(notifyDuel).mock.calls[0][1].userIds).toEqual([OPP])
  })

  it('convite pendente (invited) conta como vaga: o duelo cancela e o criador é avisado', async () => {
    db.duels = [duel('d3', 'pending_seats', OPP)]
    db.duel_seats = [
      seat('d3', OPP, 'accepted', 1),
      { ...seat('d3', ME, 'invited', 2), expires_at: '2026-12-16T15:00:00.000Z' },
    ]

    await leaveDuelos()

    expect(statusOf('d3')).toBe('cancelled')
    expect(vi.mocked(notifyDuel).mock.calls[0][1].userIds).toEqual([OPP])
  })

  it('convite VENCIDO (invited fora do prazo, ou sem prazo) não é vaga: o duelo dos outros fica', async () => {
    db.duels = [duel('d3', 'pending_seats', OPP), duel('d6', 'pending_seats', OTHER)]
    db.duel_seats = [
      seat('d3', OPP, 'accepted', 1),
      { ...seat('d3', ME, 'invited', 2), expires_at: '2026-12-15T14:59:00.000Z' },
      seat('d6', OTHER, 'accepted', 1),
      { ...seat('d6', ME, 'invited', 2), expires_at: null },
    ]

    const r = await leaveDuelos()

    expect(r).toEqual({})
    expect(statusOf('d3')).toBe('pending_seats')
    expect(statusOf('d6')).toBe('pending_seats')
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('duelo aguardando confirmação do placar fica como está (spec §7: sem cancelar depois do placar)', async () => {
    db.duels = [duel('d4', 'awaiting_confirmation', OPP), duel('d5', 'awaiting_confirmation', ME)]
    db.duel_seats = [seat('d4', ME, 'accepted', 2), seat('d4', OPP), seat('d5', ME), seat('d5', OPP, 'accepted', 2)]

    const r = await leaveDuelos()

    expect(r).toEqual({})
    expect(db.duel_profiles[0].left_at).toBeTruthy()
    expect(statusOf('d4')).toBe('awaiting_confirmation')
    expect(statusOf('d5')).toBe('awaiting_confirmation')
    expect(db.duel_seats.filter((s) => s.profile_id === ME)).toHaveLength(2)
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('duelos já encerrados e de outras pessoas ficam intactos', async () => {
    db.duels = [
      duel('f1', 'finished', ME),
      duel('f2', 'contested', OPP),
      duel('f3', 'expired', ME),
      duel('f4', 'cancelled', ME),
      duel('x1', 'scheduled', OTHER),
    ]
    db.duel_seats = [seat('f1', ME), seat('f2', ME, 'accepted', 2), seat('x1', OTHER), seat('x1', OPP, 'accepted', 2)]

    await leaveDuelos()

    expect(['f1', 'f2', 'f3', 'f4', 'x1'].map(statusOf)).toEqual(['finished', 'contested', 'expired', 'cancelled', 'scheduled'])
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('vaga que ela recusou não puxa o duelo dos outros para o cancelamento', async () => {
    db.duels = [duel('d6', 'pending_seats', OPP)]
    db.duel_seats = [seat('d6', OPP, 'accepted', 1), seat('d6', ME, 'declined', 2)]

    await leaveDuelos()

    expect(statusOf('d6')).toBe('pending_seats')
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('cada duelo cancelado recebe o seu aviso, só com os outros jogadores, sem repetir ninguém', async () => {
    db.duels = [duel('d7', 'scheduled', ME), duel('d8', 'pending_seats', OTHER)]
    db.duel_seats = [
      seat('d7', ME, 'accepted', 1),
      seat('d7', OPP, 'accepted', 2),
      seat('d8', OTHER, 'accepted', 1),
      seat('d8', ME, 'accepted', 2),
    ]

    await leaveDuelos()

    const calls = vi.mocked(notifyDuel).mock.calls.map(([, i]) => i)
    expect(calls).toHaveLength(2)
    const byDuel = Object.fromEntries(calls.map((i) => [i.duelId, i]))
    expect(byDuel.d7.userIds).toEqual([OPP])
    expect(byDuel.d8.userIds).toEqual([OTHER])
    for (const c of calls) {
      expect(c.kind).toBe('cancelled')
      expect(c.userIds).not.toContain(ME)
    }
  })

  it('as vagas dela nos duelos cancelados ficam como estão', async () => {
    db.duels = [duel('d1', 'scheduled', OPP)]
    db.duel_seats = [seat('d1', ME, 'accepted', 2), seat('d1', OPP)]
    const before = JSON.stringify(db.duel_seats)

    await leaveDuelos()

    expect(JSON.stringify(db.duel_seats)).toBe(before)
  })

  it('falha do aviso não vira erro: o cancelamento já foi gravado e o erro vai para o Sentry', async () => {
    db.duels = [duel('d1', 'scheduled', OPP)]
    db.duel_seats = [seat('d1', ME, 'accepted', 2), seat('d1', OPP)]
    vi.mocked(notifyDuel).mockRejectedValue(new Error('push caiu'))

    const r = await leaveDuelos()

    expect(r).toEqual({})
    expect(statusOf('d1')).toBe('cancelled')
    expect(db.duel_profiles[0].left_at).toBeTruthy()
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
  })

  it('erro ao marcar a saída devolve mensagem e não cancela nada', async () => {
    db.duels = [duel('d1', 'scheduled', OPP)]
    db.duel_seats = [seat('d1', ME, 'accepted', 2), seat('d1', OPP)]
    fail = { table: 'duel_profiles', op: 'update', message: 'boom' }

    const r = await leaveDuelos()

    expect(r.error).toBeTruthy()
    expect(statusOf('d1')).toBe('scheduled')
    expect(notifyDuel).not.toHaveBeenCalled()
    expect(Sentry.captureException).toHaveBeenCalled()
  })

  it('erro ao cancelar devolve mensagem para tentar de novo e nada é avisado', async () => {
    db.duels = [duel('d1', 'scheduled', OPP)]
    db.duel_seats = [seat('d1', ME, 'accepted', 2), seat('d1', OPP)]
    fail = { table: 'duels', op: 'update', message: 'boom' }

    const r = await leaveDuelos()

    expect(r.error).toMatch(/tente de novo/i)
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('é seguro repetir: segunda chamada mantém o left_at e ainda cancela o que sobrou', async () => {
    db.duel_profiles[0].left_at = '2026-12-01T00:00:00.000Z'
    db.duels = [duel('d1', 'scheduled', OPP)]
    db.duel_seats = [seat('d1', ME, 'accepted', 2), seat('d1', OPP)]

    const r = await leaveDuelos()

    expect(r).toEqual({})
    expect(db.duel_profiles[0].left_at).toBe('2026-12-01T00:00:00.000Z')
    expect(statusOf('d1')).toBe('cancelled')
    expect(notifyDuel).toHaveBeenCalledTimes(1)
  })

  it('sem duelo aberto só marca a saída, sem aviso', async () => {
    const r = await leaveDuelos()
    expect(r).toEqual({})
    expect(db.duel_profiles[0].left_at).toBe('2026-12-15T15:00:00.000Z')
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('a identidade vem da sessão: só o perfil da própria pessoa recebe left_at', async () => {
    db.duel_profiles.push({ profile_id: OPP, sports: ['padel'], left_at: null })
    await leaveDuelos()
    expect(db.duel_profiles.find((p) => p.profile_id === OPP)?.left_at).toBeNull()
  })
})

describe('getMyDuelProfile', () => {
  const activeProfile = (over: Row = {}): Row => ({
    profile_id: ME,
    sports: ['padel', 'tenis'],
    birth_date: '1990-05-20',
    consented_at: '2026-12-01T10:00:00.000Z',
    terms_version: DUEL_TERMS_VERSION,
    left_at: null,
    ...over,
  })

  it('devolve esportes e data do aceite de quem está nos Duelos', async () => {
    db.duel_profiles = [activeProfile()]
    expect(await getMyDuelProfile(ME)).toEqual({ sports: ['padel', 'tenis'], consentedAt: '2026-12-01T10:00:00.000Z' })
  })

  it('nunca devolve a data de nascimento', async () => {
    db.duel_profiles = [activeProfile()]
    expect(Object.keys((await getMyDuelProfile(ME)) ?? {}).sort()).toEqual(['consentedAt', 'sports'])
  })

  it('sem perfil, ou depois de sair, devolve null', async () => {
    expect(await getMyDuelProfile(ME)).toBeNull()
    db.duel_profiles = [activeProfile({ left_at: '2026-12-10T00:00:00.000Z' })]
    expect(await getMyDuelProfile(ME)).toBeNull()
  })

  it('aceite de versão antiga não vale: volta para o aceite (perfil não é achável sem ele)', async () => {
    db.duel_profiles = [activeProfile({ terms_version: 'antiga' })]
    expect(await getMyDuelProfile(ME)).toBeNull()
  })

  it('esporte fora da lista gravado no passado é descartado', async () => {
    db.duel_profiles = [activeProfile({ sports: ['padel', 'golfe'] })]
    expect((await getMyDuelProfile(ME))?.sports).toEqual(['padel'])
  })

  it('é endpoint: id de outra pessoa não lê perfil alheio, nem sem login', async () => {
    db.duel_profiles = [activeProfile({ profile_id: OPP })]
    expect(await getMyDuelProfile(OPP)).toBeNull()
    vi.mocked(getAuthUser).mockResolvedValue(null)
    expect(await getMyDuelProfile(OPP)).toBeNull()
  })

  it('erro de leitura devolve null (a tela cai no convite para entrar) e vai para o Sentry', async () => {
    db.duel_profiles = [activeProfile()]
    fail = { table: 'duel_profiles', op: 'select', message: 'boom' }
    expect(await getMyDuelProfile(ME)).toBeNull()
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
  })
})
