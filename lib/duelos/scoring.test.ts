// lib/duelos/scoring.test.ts
import { describe, it, expect } from 'vitest'
import { TIEBREAK_POINTS } from '@/lib/torneios/matchScore'
import { DUEL_SCORING_PRESETS, duelScoreHint, duelScoringLabel, duelScoreRule, validateDuelScore } from './scoring'

const SUPER10 = { scoring_mode: 'tiebreak', scoring_target: 10 } as const
const SET6 = { scoring_mode: 'set', scoring_target: 6 } as const
const GAMES5 = { scoring_mode: 'fixed_games', scoring_target: 5 } as const

describe('DUEL_SCORING_PRESETS', () => {
  it('são cinco: super 7, 10 e 15 em tie-break, set de 6 e 5 games corridos', () => {
    expect(
      DUEL_SCORING_PRESETS.map((p) => [p.key, p.mode, p.target]),
    ).toEqual([
      ['super7', 'tiebreak', 7],
      ['super10', 'tiebreak', 10],
      ['super15', 'tiebreak', 15],
      ['set6', 'set', 6],
      ['games5', 'fixed_games', 5],
    ])
  })

  it('chaves únicas e rótulos preenchidos', () => {
    const keys = DUEL_SCORING_PRESETS.map((p) => p.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const p of DUEL_SCORING_PRESETS) expect(p.label.trim().length).toBeGreaterThan(0)
  })

  it('os super tie-breaks usam os pontos que o torneio aceita', () => {
    for (const p of DUEL_SCORING_PRESETS.filter((x) => x.mode === 'tiebreak')) {
      expect(TIEBREAK_POINTS as readonly number[]).toContain(p.target)
    }
  })

  it('o duelo gravado com um preset cria uma regra de placar do mesmo modo e alvo', () => {
    for (const p of DUEL_SCORING_PRESETS) {
      const rule = duelScoreRule({ scoring_mode: p.mode, scoring_target: p.target })
      expect(rule.mode).toBe(p.mode)
      expect(rule.games).toBe(p.target)
    }
  })
})

describe('duelScoreRule', () => {
  it('lê o modo e o alvo do duelo', () => {
    expect(duelScoreRule(SUPER10)).toMatchObject({ mode: 'tiebreak', games: 10 })
    expect(duelScoreRule(SET6)).toMatchObject({ mode: 'set', games: 6 })
    expect(duelScoreRule(GAMES5)).toMatchObject({ mode: 'fixed_games', games: 5 })
  })
})

describe('validateDuelScore', () => {
  describe('tiebreak (super 10)', () => {
    it('10x8 vale', () => {
      expect(validateDuelScore(SUPER10, 10, 8).ok).toBe(true)
    })
    it('10x9 não acabou (falta abrir 2)', () => {
      const r = validateDuelScore(SUPER10, 10, 9)
      expect(r.ok).toBe(false)
      expect(r.error).toBeTruthy()
    })
    it('9x9 é empate', () => {
      expect(validateDuelScore(SUPER10, 9, 9).ok).toBe(false)
    })
    it('vale para os dois lados e com prorrogação', () => {
      expect(validateDuelScore(SUPER10, 8, 10).ok).toBe(true)
      expect(validateDuelScore(SUPER10, 12, 10).ok).toBe(true)
      expect(validateDuelScore(SUPER10, 13, 10).ok).toBe(false)
    })
  })

  describe('set (alvo 6)', () => {
    it('6x4 vale', () => {
      expect(validateDuelScore(SET6, 6, 4).ok).toBe(true)
    })
    it('4x3: ninguém chegou ao alvo, set não terminou', () => {
      const r = validateDuelScore(SET6, 4, 3)
      expect(r.ok).toBe(false)
      expect(r.error).toBeTruthy()
    })
    it('7x5 vale', () => {
      expect(validateDuelScore(SET6, 7, 5).ok).toBe(true)
    })
    it('o vencedor pode ser o lado B', () => {
      expect(validateDuelScore(SET6, 3, 6).ok).toBe(true)
      expect(validateDuelScore(SET6, 3, 4).ok).toBe(false)
    })
    it('6x0 vale e 6x6 e 0x0 são empate', () => {
      expect(validateDuelScore(SET6, 6, 0).ok).toBe(true)
      expect(validateDuelScore(SET6, 6, 6).ok).toBe(false)
      expect(validateDuelScore(SET6, 0, 0).ok).toBe(false)
    })
  })

  describe('fixed_games (5 games)', () => {
    it('3x2 vale', () => {
      expect(validateDuelScore(GAMES5, 3, 2).ok).toBe(true)
    })
    it('3x3 é recusado (soma errada e empate)', () => {
      expect(validateDuelScore(GAMES5, 3, 3).ok).toBe(false)
    })
    it('soma diferente do total é recusada', () => {
      expect(validateDuelScore(GAMES5, 3, 1).ok).toBe(false)
    })
    it('empate com soma certa (total par) também é recusado', () => {
      const r = validateDuelScore({ scoring_mode: 'fixed_games', scoring_target: 4 }, 2, 2)
      expect(r.ok).toBe(false)
      expect(r.error).toBeTruthy()
    })
  })

  describe('empate é recusado em todos os modos', () => {
    it.each([
      ['tiebreak', SUPER10, 10, 10],
      ['set', SET6, 6, 6],
      ['fixed_games', { scoring_mode: 'fixed_games', scoring_target: 4 } as const, 2, 2],
    ])('%s', (_name, d, a, b) => {
      const r = validateDuelScore(d, a, b)
      expect(r.ok).toBe(false)
      expect(r.error).toBeTruthy()
    })
  })

  it('recusa placar negativo, decimal ou NaN em qualquer modo', () => {
    for (const d of [SUPER10, SET6, GAMES5]) {
      expect(validateDuelScore(d, -1, 6).ok).toBe(false)
      expect(validateDuelScore(d, 6.5, 4).ok).toBe(false)
      expect(validateDuelScore(d, Number.NaN, 4).ok).toBe(false)
    }
  })
})

describe('duelScoreHint e duelScoringLabel', () => {
  it('dica do modo do duelo, lembrando que não há empate', () => {
    expect(duelScoreHint(SUPER10)).toMatch(/Tie-break até 10 pontos/)
    expect(duelScoreHint(SET6)).toMatch(/Set até 6 games/)
    expect(duelScoreHint(GAMES5)).toMatch(/Vence quem fizer 3/)
    for (const d of [SUPER10, SET6, GAMES5]) expect(duelScoreHint(d)).toMatch(/não termina empatado/)
  })
  it('rótulo é o do preset quando existe', () => {
    expect(duelScoringLabel(SUPER10)).toBe('Super tie-break de 10 pontos')
    expect(duelScoringLabel({ scoring_mode: 'set', scoring_target: 4 })).toBe('4 games por set com tiebreak')
  })
})
