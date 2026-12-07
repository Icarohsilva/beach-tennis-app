// features/organizations/createAcademy.test.ts
//
// O que se testa aqui é a semeadura da Liga em academia nova e, principalmente,
// QUANDO ela acontece.
//
// A Liga nasce ligada só para quem é criado daqui para a frente. Não dá para
// inverter o default de DEFAULT_LIGA_SETTINGS porque a leitura é estrita
// (`liga_enabled === 'true'`): inverter ligaria retroativamente toda academia que
// nunca gravou a chave, inclusive quem desligou de propósito.
//
// E a gravação tem de ficar DEPOIS do createUser. system_settings.organization_id
// referencia organizations(id) sem on delete cascade (20260616000100), então uma
// linha gravada antes faria o rollback (`delete from organizations`) falhar por FK,
// deixando academia órfã com o owner_document consumido — e ele é único global, o
// que impediria a pessoa de recadastrar com o mesmo CPF/CNPJ para sempre. É um
// estrago silencioso e difícil de achar, por isso a ordem é testada e não só
// comentada.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
  getStaffContext: vi.fn(),
  getCurrentOrgId: vi.fn(),
}))
vi.mock('@/lib/org/identifiers', () => ({
  generateUniqueSlug: vi.fn(async () => 'arena-teste'),
  generateUniqueInviteCode: vi.fn(async () => 'ABC123'),
}))
vi.mock('@/lib/billing/subscriptionEvents', () => ({
  recordSubscriptionEvent: vi.fn(async () => undefined),
}))
vi.mock('@/features/checkin/actions', () => ({ setStudentType: vi.fn() }))
vi.mock('@/features/legal/actions', () => ({
  acceptLegalDocuments: vi.fn(async () => ({})),
}))
vi.mock('@/features/liga/extraPoints', () => ({ checkProfileComplete: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createAcademy } from './actions'
import { createAdminClient } from '@/lib/supabase/server'

const ORG_ID = 'org-nova'
/** CPF válido no dígito verificador — isValidDocument é o real, não está mockado. */
const CPF = '52998224725'

interface Call {
  table: string
  op: string
  payload?: unknown
}

function buildAdmin(opts: { userFails?: boolean }) {
  const calls: Call[] = []

  function builder(table: string) {
    const b: Record<string, unknown> = {}
    for (const op of ['select', 'update', 'delete', 'eq']) {
      b[op] = vi.fn(() => {
        calls.push({ table, op })
        return b
      })
    }
    for (const op of ['insert', 'upsert']) {
      b[op] = vi.fn((payload: unknown) => {
        calls.push({ table, op, payload })
        return b
      })
    }
    // A org nasce do insert().select('id').single(); a busca por owner_document
    // usa maybeSingle e precisa devolver "ninguém usa este documento".
    b.single = vi.fn(async () => ({ data: { id: ORG_ID }, error: null }))
    b.maybeSingle = vi.fn(async () => ({ data: null, error: null }))
    // Thenable: as escritas sem .single() são aguardadas direto na action.
    b.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ data: null, error: null }).then(resolve)
    return b
  }

  const admin = {
    from: vi.fn((table: string) => builder(table)),
    auth: {
      admin: {
        createUser: vi.fn(async () => {
          calls.push({ table: '__auth__', op: 'createUser' })
          return opts.userFails
            ? { data: null, error: { message: 'boom' } }
            : { data: { user: { id: 'user-1' } }, error: null }
        }),
      },
    },
  }
  return { admin, calls }
}

const INPUT = {
  academyName: 'Arena Teste',
  fullName: 'Dona da Arena',
  email: 'dona@arena.test',
  password: 'senha-forte-123',
  document: CPF,
}

describe('createAcademy — a Liga em academia nova', () => {
  beforeEach(() => vi.clearAllMocks())

  it('liga a Liga gravando liga_enabled = true', async () => {
    const { admin, calls } = buildAdmin({})
    vi.mocked(createAdminClient).mockReturnValue(admin as never)

    const res = await createAcademy(INPUT)
    expect(res.error).toBeUndefined()

    const liga = calls.find((c) => c.table === 'system_settings' && c.op === 'upsert')
    expect(liga).toBeDefined()
    expect(liga?.payload).toEqual({
      organization_id: ORG_ID,
      key: 'liga_enabled',
      value: 'true',
    })
  })

  it('grava a Liga DEPOIS do createUser, fora da janela de rollback', async () => {
    const { admin, calls } = buildAdmin({})
    vi.mocked(createAdminClient).mockReturnValue(admin as never)

    await createAcademy(INPUT)

    const iUser = calls.findIndex((c) => c.op === 'createUser')
    const iLiga = calls.findIndex((c) => c.table === 'system_settings')
    expect(iUser).toBeGreaterThanOrEqual(0)
    expect(iLiga).toBeGreaterThan(iUser)
  })

  it('não grava nada em system_settings quando a criação do usuário falha', async () => {
    // Se gravasse, o `delete from organizations` do rollback bateria na FK sem
    // cascade e a academia órfã prenderia o CPF/CNPJ para sempre.
    const { admin, calls } = buildAdmin({ userFails: true })
    vi.mocked(createAdminClient).mockReturnValue(admin as never)

    const res = await createAcademy(INPUT)

    expect(res.error).toBeTruthy()
    expect(calls.some((c) => c.table === 'system_settings')).toBe(false)
    expect(calls.some((c) => c.table === 'organizations' && c.op === 'delete')).toBe(true)
  })
})
