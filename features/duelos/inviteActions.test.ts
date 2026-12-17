// features/duelos/inviteActions.test.ts
// Página pública do convite: prévia (sem expor dado pessoal) e aceite. O Supabase é um banco em
// memória mínimo (eq/in/maybeSingle) e a RPC `duel_claim_seat` é falsa; o que se prova é a leitura
// do token (inclusive a marca `used:`), o que a prévia devolve, a ordem enterDuelos → RPC, a
// tradução dos erros e que falha de aviso não derruba um aceite já gravado.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

type Row = Record<string, unknown>
const db: Record<string, Row[]> = {}
let dbError: string | null
let rpcCalls: Array<{ fn: string; args: Row }>
let rpcResult: { data: unknown; error: { message: string } | null }
const order: string[] = []

function builder(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  const b = {
    select() { return b },
    eq(c: string, v: unknown) { filters.push((r) => r[c] === v); return b },
    in(c: string, vs: unknown[]) { filters.push((r) => vs.includes(r[c])); return b },
    limit() { return b },
    maybeSingle() {
      if (dbError) return Promise.resolve({ data: null, error: { message: dbError } })
      const hit = (db[table] ?? []).filter((r) => filters.every((f) => f(r)))
      return Promise.resolve({ data: hit[0] ?? null, error: null })
    },
    then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
      const out = dbError
        ? { data: null, error: { message: dbError } }
        : { data: (db[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null }
      return Promise.resolve(out).then(resolve, reject)
    },
  }
  return b
}

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => ({
    from: (t: string) => builder(t),
    rpc: (fn: string, args: Row) => {
      order.push('rpc')
      rpcCalls.push({ fn, args })
      return Promise.resolve(rpcResult)
    },
  }),
  getAuthUser: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/features/duelos/notify', () => ({ notifyDuel: vi.fn() }))
vi.mock('@/features/duelos/profileActions', () => ({ enterDuelos: vi.fn(), getMyDuelProfile: vi.fn() }))

import * as Sentry from '@sentry/nextjs'
import { getInvitePreview, acceptInvite } from './inviteActions'
import { getAuthUser } from '@/lib/supabase/server'
import { notifyDuel } from '@/features/duelos/notify'
import { enterDuelos, getMyDuelProfile } from '@/features/duelos/profileActions'
import { DUEL_TERMS_VERSION } from '@/lib/duelos/consent'

const NOW = new Date('2026-12-15T15:00:00Z')
const FUTURE = new Date(NOW.getTime() + 3600_000).toISOString()
const PAST = new Date(NOW.getTime() - 3600_000).toISOString()
const TOKEN = 'a'.repeat(64)
const ME = 'user-me'
const CREATOR = 'user-creator'

function seed(seat: Row = {}, duel: Row = {}) {
  db.duel_seats = [{ id: 's1', duel_id: 'd1', profile_id: null, status: 'open', invite_token: TOKEN, expires_at: FUTURE, ...seat }]
  db.duels = [{ id: 'd1', sport: 'beach_tennis', format: 'singles', ranked: true, when_where: 'Sábado, 9h', status: 'pending_seats', created_by: CREATOR, ...duel }]
  db.profiles = [{ id: CREATOR, full_name: 'Maria Souza Lima', phone: '31999990000', email: 'm@x.com' }]
}

const input = { token: TOKEN, sports: ['beach_tennis'], birthDate: '1990-01-01', acceptedTermsVersion: DUEL_TERMS_VERSION }

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const k of Object.keys(db)) delete db[k]
  dbError = null
  rpcCalls = []
  order.length = 0
  rpcResult = { data: [{ duel_id: 'd1', seat_id: 's1', scheduled: true }], error: null }
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  seed()
  vi.mocked(getAuthUser).mockResolvedValue({ id: ME } as never)
  vi.mocked(getMyDuelProfile).mockResolvedValue({ sports: ['beach_tennis'], consentedAt: 'x' })
  vi.mocked(enterDuelos).mockImplementation(async () => { order.push('enter'); return {} })
  vi.mocked(notifyDuel).mockResolvedValue(undefined)
})
afterEach(() => vi.useRealTimers())

describe('getInvitePreview', () => {
  it('token válido: ok, só com nome curto, esporte, formato, valendo e quando/onde', async () => {
    const p = await getInvitePreview(TOKEN)
    expect(p).toEqual({
      state: 'ok', challengerName: 'Maria L.', sport: 'beach_tennis', format: 'singles', ranked: true, whenWhere: 'Sábado, 9h',
      asPartner: false,
    })
    expect(JSON.stringify(p)).not.toMatch(/31999990000|m@x\.com|birth/)
  })

  it.each([['lixo'], [''], ['   '], [null], [undefined], [42], [{}], ['x'.repeat(500)]])('entrada %j → not_found sem lançar', async (t) => {
    expect(await getInvitePreview(t as never)).toEqual({ state: 'not_found' })
  })

  it('token que não existe → not_found', async () => {
    expect(await getInvitePreview('b'.repeat(64))).toEqual({ state: 'not_found' })
  })

  it('vaga vencida, sem prazo ou duelo morto → expired', async () => {
    seed({ expires_at: PAST })
    expect((await getInvitePreview(TOKEN))?.state).toBe('expired')
    seed({ expires_at: null })
    expect((await getInvitePreview(TOKEN))?.state).toBe('expired')
    seed({}, { status: 'cancelled' })
    expect((await getInvitePreview(TOKEN))?.state).toBe('expired')
  })

  it('token já usado (used:<token>) ou vaga aceita/recusada → taken', async () => {
    seed({ invite_token: 'used:' + TOKEN, status: 'accepted', profile_id: 'someone' })
    expect(await getInvitePreview(TOKEN)).toEqual({ state: 'taken' })
    seed({ status: 'accepted', profile_id: 'someone' })
    expect((await getInvitePreview(TOKEN))?.state).toBe('taken')
  })

  it('o próprio prefixo used: digitado na URL não abre nada', async () => {
    seed({ invite_token: 'used:' + TOKEN })
    expect(await getInvitePreview('used:' + TOKEN)).toEqual({ state: 'not_found' })
  })

  it('quem tomou a vaga reabrindo o link: already_in com o duelo; outra pessoa: taken', async () => {
    seed({ invite_token: 'used:' + TOKEN, status: 'accepted', profile_id: ME })
    expect(await getInvitePreview(TOKEN)).toEqual({ state: 'already_in', duelId: 'd1' })
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'user-other' } as never)
    expect(await getInvitePreview(TOKEN)).toEqual({ state: 'taken' })
    vi.mocked(getAuthUser).mockResolvedValue(null as never)
    expect(await getInvitePreview(TOKEN)).toEqual({ state: 'taken' })
  })

  it('quem vê vem da sessão, não de um argumento (a action é endpoint público)', async () => {
    seed({ invite_token: 'used:' + TOKEN, status: 'accepted', profile_id: ME })
    vi.mocked(getAuthUser).mockResolvedValue(null as never)
    // um segundo argumento forjado com o id de quem aceitou não revela o duelo
    expect(await (getInvitePreview as (...a: unknown[]) => Promise<unknown>)(TOKEN, ME)).toEqual({ state: 'taken' })
    expect(getAuthUser).toHaveBeenCalled()
  })

  it('vaga recusada → unavailable (texto neutro, nunca "outra pessoa aceitou")', async () => {
    seed({ status: 'declined' })
    expect(await getInvitePreview(TOKEN)).toEqual({ state: 'unavailable' })
  })

  it('vaga gravada como expired num duelo ainda pendente não vira ok (m1)', async () => {
    seed({ status: 'expired', expires_at: FUTURE })
    expect((await getInvitePreview(TOKEN))?.state).toBe('expired')
  })

  it('vaga de parceiro: asPartner e o nome de quem convidou (o capitão do lado), não o do criador', async () => {
    seed({ side: 'B', seat: 2, invited_by: 'user-b1' }, { format: 'doubles' })
    db.profiles.push({ id: 'user-b1', full_name: 'Bruno Alves' })
    expect(await getInvitePreview(TOKEN)).toMatchObject({ state: 'ok', asPartner: true, challengerName: 'Bruno A.' })
    seed({ side: 'A', seat: 2, invited_by: CREATOR }, { format: 'mixed' })
    expect(await getInvitePreview(TOKEN)).toMatchObject({ state: 'ok', asPartner: true, challengerName: 'Maria L.' })
  })

  it('falha de leitura → null (e vai para o log)', async () => {
    dbError = 'boom'
    expect(await getInvitePreview(TOKEN)).toBeNull()
    expect(Sentry.captureException).toHaveBeenCalled()
  })
})

describe('acceptInvite', () => {
  it('sem sessão: pede login e não toca no banco', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null as never)
    const r = await acceptInvite(input)
    expect(r.error).toMatch(/login|conta/i)
    expect(rpcCalls).toHaveLength(0)
  })

  it('aceita pela RPC com o token e a identidade da sessão, devolve o duelo e avisa o criador', async () => {
    const r = await acceptInvite(input)
    expect(r).toEqual({ duelId: 'd1' })
    expect(rpcCalls).toEqual([{ fn: 'duel_claim_seat', args: { p_token: TOKEN, p_profile: ME } }])
    expect(enterDuelos).not.toHaveBeenCalled()
    expect(notifyDuel).toHaveBeenCalledWith(expect.anything(), { userIds: [CREATOR], kind: 'seat_accepted', duelId: 'd1' })
  })

  it('sem perfil de duelo: entra nos Duelos ANTES da RPC', async () => {
    vi.mocked(getMyDuelProfile).mockResolvedValue(null)
    await acceptInvite(input)
    expect(enterDuelos).toHaveBeenCalledWith({ sports: input.sports, birthDate: input.birthDate, acceptedTermsVersion: input.acceptedTermsVersion })
    expect(order).toEqual(['enter', 'rpc'])
  })

  it('entrada recusada (ex.: data inválida) devolve o erro e não chama a RPC', async () => {
    vi.mocked(getMyDuelProfile).mockResolvedValue(null)
    vi.mocked(enterDuelos).mockResolvedValue({ error: 'Informe uma data de nascimento válida.' })
    expect(await acceptInvite(input)).toEqual({ error: 'Informe uma data de nascimento válida.' })
    expect(rpcCalls).toHaveLength(0)
  })

  it('DUEL_SEAT_TAKEN → "Outra pessoa já aceitou este desafio."', async () => {
    rpcResult = { data: null, error: { message: 'DUEL_SEAT_TAKEN' } }
    expect(await acceptInvite(input)).toEqual({ error: 'Outra pessoa já aceitou este desafio.' })
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('o criador abrindo o próprio link recebe a mensagem de DUEL_SELF_CHALLENGE', async () => {
    rpcResult = { data: null, error: { message: 'DUEL_SELF_CHALLENGE' } }
    expect(await acceptInvite(input)).toEqual({ error: 'Você não pode aceitar o próprio desafio.' })
  })

  it('erro desconhecido vira o texto genérico, sem vazar a mensagem', async () => {
    rpcResult = { data: null, error: { message: 'connection reset at 10.0.0.1' } }
    const r = await acceptInvite(input)
    expect(r.error).not.toMatch(/10\.0\.0\.1/)
    expect(r.error).toBeTruthy()
  })

  it('DUEL_ALREADY_IN de quem já está no duelo devolve o duelId (reabriu o link)', async () => {
    seed({ invite_token: 'used:' + TOKEN, status: 'accepted', profile_id: ME })
    rpcResult = { data: null, error: { message: 'DUEL_ALREADY_IN' } }
    expect(await acceptInvite(input)).toEqual({ duelId: 'd1' })
    expect(notifyDuel).not.toHaveBeenCalled()
  })

  it('DUEL_ALREADY_IN de quem NÃO está aceito no duelo segue como erro', async () => {
    rpcResult = { data: null, error: { message: 'DUEL_ALREADY_IN' } }
    expect(await acceptInvite(input)).toEqual({ error: 'Você já está neste duelo.' })
  })

  it('falha no aviso NÃO derruba o aceite já gravado', async () => {
    vi.mocked(notifyDuel).mockRejectedValue(new Error('push fora do ar'))
    expect(await acceptInvite(input)).toEqual({ duelId: 'd1' })
    expect(Sentry.captureException).toHaveBeenCalled()
  })

  describe('mista: o gênero de quem aceita contra a vaga', () => {
    /** Mista com o criador (homem) na A1 e a A2 (parceira dele) aberta pelo link. */
    function mixedSeed(myGender: string | null) {
      seed({ side: 'A', seat: 2, invited_by: CREATOR }, { format: 'mixed' })
      db.duel_seats.push({ id: 's0', duel_id: 'd1', side: 'A', seat: 1, profile_id: CREATOR, status: 'accepted', invite_token: null })
      db.profiles[0].gender = 'M'
      db.profiles.push({ id: ME, full_name: 'Eu Mesmo', gender: myGender })
    }

    it('um homem na vaga que precisa de mulher é recusado, sem entrar nos Duelos nem chamar a RPC', async () => {
      mixedSeed('M')
      vi.mocked(getMyDuelProfile).mockResolvedValue(null)
      const r = await acceptInvite(input)
      expect(r.error).toMatch(/jogadora/)
      expect(rpcCalls).toHaveLength(0)
      expect(enterDuelos).not.toHaveBeenCalled()
    })

    it('sem gênero: pede para preencher', async () => {
      mixedSeed(null)
      expect(await acceptInvite(input)).toEqual({ error: 'Preencha o gênero para jogar mista.' })
      expect(rpcCalls).toHaveLength(0)
    })

    it('com o gênero que falta: aceita pela RPC', async () => {
      mixedSeed('F')
      expect(await acceptInvite(input)).toEqual({ duelId: 'd1' })
      expect(rpcCalls).toHaveLength(1)
    })

    it('capitão adversário (B1) de qualquer gênero aceita; sem gênero, não', async () => {
      mixedSeed('M')
      db.duel_seats[0] = { ...db.duel_seats[0], side: 'B', seat: 1 }
      expect(await acceptInvite(input)).toEqual({ duelId: 'd1' })
      db.profiles.find((p) => p.id === ME)!.gender = null
      expect((await acceptInvite(input)).error).toBe('Preencha o gênero para jogar mista.')
    })

    it('leitura que falha recusa (falha fechada), sem chamar a RPC', async () => {
      mixedSeed('F')
      dbError = 'boom'
      expect((await acceptInvite(input)).error).toBeTruthy()
      expect(rpcCalls).toHaveLength(0)
    })
  })

  it('aceite da vaga de parceiro avisa quem convidou e o criador', async () => {
    seed({ side: 'B', seat: 2, invited_by: 'user-b1' }, { format: 'doubles' })
    expect(await acceptInvite(input)).toEqual({ duelId: 'd1' })
    expect(notifyDuel).toHaveBeenCalledWith(expect.anything(), { userIds: [CREATOR, 'user-b1'], kind: 'seat_accepted', duelId: 'd1' })
  })

  it('token vazio ou não-texto: erro sem chamar a RPC', async () => {
    expect((await acceptInvite({ ...input, token: '' })).error).toBeTruthy()
    expect((await acceptInvite({ ...input, token: 7 as never })).error).toBeTruthy()
    expect(rpcCalls).toHaveLength(0)
  })
})
