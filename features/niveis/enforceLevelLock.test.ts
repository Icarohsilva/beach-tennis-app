import { describe, it, expect } from 'vitest'
import { enforceLevelLock } from './enforceLevelLock'

/** Cliente falso: devolve o torneio e as memberships combinados, e conta as consultas. */
function fake(tournament: Record<string, unknown> | null, levels: Record<string, string>) {
  const calls: string[] = []
  const admin = {
    from(table: string) {
      calls.push(table)
      const chain: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in']) chain[m] = () => chain
      chain.maybeSingle = async () => ({ data: tournament })
      chain.then = (resolve: (v: unknown) => void) =>
        resolve({ data: Object.entries(levels).map(([user_id, level]) => ({ user_id, level })) })
      return chain
    },
  }
  return { admin: admin as never, calls }
}

const base = { orgId: 'o', tournamentId: 't' }

describe('enforceLevelLock', () => {
  it('torneio sem trava não consulta membership nenhuma', async () => {
    const { admin, calls } = fake({ level: 'C', sport: 'beach_tennis', level_lock: 'none' }, {})
    expect(await enforceLevelLock(admin, { ...base, entrants: [{ userId: 'u1' }] })).toEqual({ ok: true })
    expect(calls).toEqual(['tournaments'])
  })

  it('linha antiga sem a coluna (null) conta como sem trava', async () => {
    const { admin } = fake({ level: 'C', sport: 'beach_tennis', level_lock: null }, {})
    expect((await enforceLevelLock(admin, { ...base, entrants: [{ userId: 'u1' }] })).ok).toBe(true)
  })

  it('barra o aluno de nível incompatível com a mensagem da trava', async () => {
    const { admin } = fake({ level: 'C', sport: 'beach_tennis', level_lock: 'at_or_below' }, { u1: 'A' })
    const r = await enforceLevelLock(admin, { ...base, entrants: [{ userId: 'u1' }] })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('Nível C ou abaixo')
  })

  it('em dupla os dois passam, e a mensagem nomeia quem foi barrado', async () => {
    const { admin } = fake({ level: 'C', sport: 'beach_tennis', level_lock: 'exact' }, { u1: 'C', u2: 'A' })
    const r = await enforceLevelLock(admin, { ...base, entrants: [{ userId: 'u1' }, { userId: 'u2', name: 'João' }] })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('João')
  })

  it('quem não tem membership é barrado em torneio travado', async () => {
    const { admin } = fake({ level: 'C', sport: 'beach_tennis', level_lock: 'exact' }, {})
    const r = await enforceLevelLock(admin, { ...base, entrants: [{ userId: 'avulso' }] })
    expect(r.ok).toBe(false)
  })

  it('todos compatíveis passam', async () => {
    const { admin } = fake({ level: 'C', sport: 'beach_tennis', level_lock: 'at_or_above' }, { u1: 'C', u2: 'A' })
    expect((await enforceLevelLock(admin, { ...base, entrants: [{ userId: 'u1' }, { userId: 'u2' }] })).ok).toBe(true)
  })
})
