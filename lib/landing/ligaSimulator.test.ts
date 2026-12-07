import { describe, it, expect } from 'vitest'
import { simulateSeason, ladderCutNotes, SIMULATOR_LIMITS } from './ligaSimulator'
import {
  DEFAULT_LIGA_WEIGHTS,
  pointsForAttendance,
  pointsForStreakWeek,
  pointsForTournamentResult,
} from '@/lib/liga/points'
import { DEFAULT_DIVISION_CUTS } from '@/lib/liga/divisions'

const base = { classes: 0, streakWeeks: 0, tournaments: 0, wins: 0 }

describe('simulador da Liga da landing', () => {
  it('sem nada marcado, zero ponto e nenhuma medalha', () => {
    const r = simulateSeason(base)
    expect(r.total).toBe(0)
    expect(r.medals).toEqual([])
  })

  it('os pontos saem das funções reais do motor, não de conta própria', () => {
    const r = simulateSeason({ classes: 12, streakWeeks: 4, tournaments: 2, wins: 1 })
    const w = DEFAULT_LIGA_WEIGHTS
    const streak = [1, 2, 3, 4].reduce((acc, n) => acc + pointsForStreakWeek(n, w), 0)
    expect(r.total).toBe(
      12 * pointsForAttendance(w) + streak + 2 * w.tournamentEntry + pointsForTournamentResult(1, w),
    )
  })

  it('o bônus da sequência estabiliza no teto do motor', () => {
    const a = simulateSeason({ ...base, streakWeeks: 6 })
    const b = simulateSeason({ ...base, streakWeeks: 7 })
    // Depois do teto, cada semana nova vale o mesmo que a anterior.
    expect(b.total - a.total).toBe(a.total - simulateSeason({ ...base, streakWeeks: 5 }).total)
  })

  it('vitória não passa do número de torneios disputados', () => {
    const r = simulateSeason({ ...base, tournaments: 1, wins: 4 })
    expect(r.rows.find((x) => x.key === 'wins')?.count).toBe(1)
  })

  it('as medalhas vêm do catálogo real, pelo mesmo avaliador do app', () => {
    const r = simulateSeason({ classes: 10, streakWeeks: 4, tournaments: 1, wins: 1 })
    expect(r.medals).toEqual(
      expect.arrayContaining(['Pegando o ritmo']),
    )
    expect(simulateSeason({ ...base, classes: 9 }).medals).not.toContain('Pegando o ritmo')
  })

  it('valores fora da faixa são contidos', () => {
    const r = simulateSeason({ classes: 9999, streakWeeks: -3, tournaments: 99, wins: 99 })
    expect(r.rows.find((x) => x.key === 'classes')?.count).toBe(SIMULATOR_LIMITS.classes.max)
    expect(r.rows.find((x) => x.key === 'streak')?.count).toBe(0)
    expect(r.rows.find((x) => x.key === 'tournaments')?.count).toBe(SIMULATOR_LIMITS.tournaments.max)
  })

  it('a divisão é por posição no fechamento, nunca por nota de corte', () => {
    const notes = ladderCutNotes()
    expect(notes[0]).toContain(String(DEFAULT_DIVISION_CUTS.bronze.promote))
    for (const n of notes) expect(n).not.toMatch(/\d+\s*pontos? para/i)
  })
})
