import { describe, it, expect } from 'vitest'
import { MEDAL_BY_KEY, MEDALS, type MedalStats } from './medals'
import {
  MEDAL_FAMILIES,
  MIN_RARITY_BASE,
  familyProgress,
  rarityPercent,
  rarityText,
  familyOfKey,
  familyValues,
} from './medalTiers'

function zero(): MedalStats {
  return {
    attendanceCount: 0, streakWeeks: 0, tournamentEntries: 0, tournamentWins: 0, division: 'bronze',
    monthsSinceJoined: 0, earlyClassCount: 0, kudosGiven: 0, kudosReceived: 0,
  }
}

describe('famílias de medalha', () => {
  it('toda chave de família existe no catálogo e aparece em uma família só', () => {
    const seen = new Set<string>()
    for (const f of MEDAL_FAMILIES) {
      for (const t of f.tiers) {
        expect(MEDAL_BY_KEY.has(t.key), t.key).toBe(true)
        expect(seen.has(t.key), `${t.key} repetida`).toBe(false)
        seen.add(t.key)
      }
    }
  })

  it('o corte da família é o MESMO que o check da medalha (uma fonte só de verdade)', () => {
    for (const f of MEDAL_FAMILIES) {
      for (const t of f.tiers) {
        const def = MEDAL_BY_KEY.get(t.key)!
        const at = { ...zero(), [f.metric]: t.target }
        const below = { ...zero(), [f.metric]: t.target - 1 }
        expect(def.check(at), `${t.key} em ${t.target}`).toBe(true)
        expect(def.check(below), `${t.key} em ${t.target - 1}`).toBe(false)
      }
    }
  })

  it('cortes crescem dentro da família e o escopo bate com o das medalhas', () => {
    for (const f of MEDAL_FAMILIES) {
      const targets = f.tiers.map((t) => t.target)
      expect([...targets].sort((a, b) => a - b)).toEqual(targets)
      for (const t of f.tiers) expect(MEDAL_BY_KEY.get(t.key)!.scope).toBe(f.scope)
    }
    expect(MEDALS.length).toBeGreaterThan(0)
  })

  it('familyOfKey acha a família da medalha e devolve null para medalha solta', () => {
    expect(familyOfKey('aulas_50')?.id).toBe('aulas')
    expect(familyOfKey('madrugador')).toBeNull()
  })
})

describe('familyProgress', () => {
  const aulas = MEDAL_FAMILIES.find((f) => f.id === 'aulas')!

  it('sem nada: nível 0 e a primeira medalha como próxima', () => {
    const p = familyProgress(aulas, 0)
    expect(p.level).toBe(0)
    expect(p.total).toBe(4)
    expect(p.current).toBeNull()
    expect(p.next).toEqual({ key: 'aulas_10', target: 10, remaining: 10 })
    expect(p.pct).toBe(0)
  })

  it('entre dois níveis: nível atual e quanto falta para o seguinte', () => {
    const p = familyProgress(aulas, 38)
    expect(p.level).toBe(1)
    expect(p.current?.key).toBe('aulas_10')
    expect(p.next).toEqual({ key: 'aulas_50', target: 50, remaining: 12 })
    // A barra mede o trecho ENTRE os níveis (10→50), não o total desde zero.
    expect(p.pct).toBe(70)
  })

  it('exatamente no corte já conta o nível', () => {
    expect(familyProgress(aulas, 50).level).toBe(2)
  })

  it('no topo: sem próxima e barra cheia', () => {
    const p = familyProgress(aulas, 900)
    expect(p.level).toBe(4)
    expect(p.next).toBeNull()
    expect(p.pct).toBe(100)
  })
})

describe('raridade', () => {
  it('abaixo do piso de alunos não mostra percentual (4 pessoas enganam)', () => {
    expect(rarityPercent(2, MIN_RARITY_BASE - 1)).toBeNull()
    expect(rarityPercent(2, 0)).toBeNull()
  })

  it('arredonda, limita a 100 e nunca mostra 0 para quem tem a medalha', () => {
    expect(rarityPercent(5, 20)).toBe(25)
    expect(rarityPercent(30, 20)).toBe(100)
    expect(rarityPercent(1, 400)).toBe(1)
  })

  it('texto fala em "dos alunos" e some quando não há percentual', () => {
    expect(rarityText(25)).toBe('25% dos alunos da arena têm esta medalha')
    expect(rarityText(1)).toBe('Só 1% dos alunos da arena têm esta medalha')
    expect(rarityText(null)).toBeNull()
  })
})

describe('familyValues', () => {
  it('família de esporte lê a modalidade e a global lê a academia; sem modalidade vira 0', () => {
    const sport = { ...zero(), attendanceCount: 12, streakWeeks: 3 }
    const global = { ...zero(), monthsSinceJoined: 7, kudosGiven: 2 }
    const v = familyValues(sport, global)
    expect(v).toMatchObject({ aulas: 12, streak: 3, casa: 7, elogios_dados: 2, elogios_recebidos: 0 })
    expect(familyValues(null, global).aulas).toBe(0)
  })
})
