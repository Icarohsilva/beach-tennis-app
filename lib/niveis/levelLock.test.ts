import { describe, it, expect } from 'vitest'
import { checkLevelLock, parseLevelLock, LEVEL_LOCKS } from './levelLock'

const base = { tournamentLevel: 'C' as const, sport: 'beach_tennis' }

describe('parseLevelLock', () => {
  it('aceita os quatro valores e cai em none para o resto', () => {
    for (const v of LEVEL_LOCKS) expect(parseLevelLock(v)).toBe(v)
    expect(parseLevelLock('xyz')).toBe('none')
    expect(parseLevelLock(null)).toBe('none')
    expect(parseLevelLock(undefined)).toBe('none')
  })
})

describe('checkLevelLock', () => {
  it('none deixa passar qualquer um, até quem não tem nível', () => {
    expect(checkLevelLock({ ...base, lock: 'none', playerLevel: null }).ok).toBe(true)
    expect(checkLevelLock({ ...base, lock: 'none', playerLevel: 'A' }).ok).toBe(true)
  })

  it('exact só aceita o mesmo nível', () => {
    expect(checkLevelLock({ ...base, lock: 'exact', playerLevel: 'C' }).ok).toBe(true)
    expect(checkLevelLock({ ...base, lock: 'exact', playerLevel: 'B' }).ok).toBe(false)
    expect(checkLevelLock({ ...base, lock: 'exact', playerLevel: 'D' }).ok).toBe(false)
  })

  it('at_or_below barra quem é mais forte que a categoria', () => {
    expect(checkLevelLock({ ...base, lock: 'at_or_below', playerLevel: 'D' }).ok).toBe(true)
    expect(checkLevelLock({ ...base, lock: 'at_or_below', playerLevel: 'C' }).ok).toBe(true)
    expect(checkLevelLock({ ...base, lock: 'at_or_below', playerLevel: 'B' }).ok).toBe(false)
  })

  it('at_or_above barra quem ainda não chegou à categoria', () => {
    expect(checkLevelLock({ ...base, lock: 'at_or_above', playerLevel: 'A' }).ok).toBe(true)
    expect(checkLevelLock({ ...base, lock: 'at_or_above', playerLevel: 'C' }).ok).toBe(true)
    expect(checkLevelLock({ ...base, lock: 'at_or_above', playerLevel: 'D' }).ok).toBe(false)
  })

  it('a mensagem nomeia o nível exigido e o do aluno com o rótulo da modalidade', () => {
    const r = checkLevelLock({ ...base, lock: 'at_or_below', playerLevel: 'A' })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toContain('Nível C')
      expect(r.reason).toContain('Nível A')
      expect(r.reason).toContain('arena')
    }
  })

  it('modalidade fora da raquete usa os rótulos gerais', () => {
    const r = checkLevelLock({ tournamentLevel: 'C', sport: 'futebol', lock: 'exact', playerLevel: 'B' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('Intermediário')
  })

  it('sem nível conhecido, torneio travado barra e pede para a arena definir', () => {
    const r = checkLevelLock({ ...base, lock: 'exact', playerLevel: null, who: 'Maria' })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toContain('Maria')
      expect(r.reason).toMatch(/n[ií]vel/i)
    }
  })

  it('quem é o barrado entra na mensagem quando é o parceiro', () => {
    const r = checkLevelLock({ ...base, lock: 'exact', playerLevel: 'A', who: 'João' })
    if (r.ok) throw new Error('devia barrar')
    expect(r.reason).toContain('João')
  })
})
