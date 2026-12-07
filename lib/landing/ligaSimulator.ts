// lib/landing/ligaSimulator.ts
//
// Modelo do simulador da Liga da landing. Cada ponto e cada medalha saem das
// funções que o app roda (lib/liga/points.ts e lib/liga/medals.ts): mudar o
// peso ou o catálogo muda o simulador junto, sem este arquivo ficar para trás.
//
// A divisão NÃO é calculada aqui, de propósito. No sistema real a promoção é por
// POSIÇÃO no fechamento da temporada (sobem os N primeiros de cada divisão), e
// não por nota de corte em pontos. Um simulador que dissesse "faltam 85 pontos
// para o Ouro" mostraria uma regra que o app não tem.
import {
  DEFAULT_LIGA_WEIGHTS,
  pointsForAttendance,
  pointsForStreakWeek,
  pointsForTournamentResult,
} from '@/lib/liga/points'
import { evaluateMedals, MEDAL_BY_KEY } from '@/lib/liga/medals'
import { DEFAULT_DIVISION_CUTS, DIVISION_ORDER, promoteLimit } from '@/lib/liga/divisions'

export const SIMULATOR_LIMITS = {
  classes: { min: 0, max: 36 },
  streakWeeks: { min: 0, max: 12 },
  tournaments: { min: 0, max: 4 },
} as const

export interface SimulatorInput {
  /** Aulas com presença na temporada. */
  classes: number
  /** Semanas seguidas treinando. */
  streakWeeks: number
  /** Torneios disputados. */
  tournaments: number
  /** Torneios vencidos, entre os disputados. */
  wins: number
}

export interface SimulatorRow {
  key: 'classes' | 'streak' | 'tournaments' | 'wins'
  label: string
  count: number
  points: number
}

export interface SimulatorResult {
  total: number
  rows: SimulatorRow[]
  /** Rótulos das medalhas por modalidade que esse desempenho já conquista. */
  medals: string[]
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, Math.floor(n)))
}

export function simulateSeason(input: SimulatorInput): SimulatorResult {
  const w = DEFAULT_LIGA_WEIGHTS
  const classes = clamp(input.classes, SIMULATOR_LIMITS.classes.min, SIMULATOR_LIMITS.classes.max)
  const streakWeeks = clamp(input.streakWeeks, SIMULATOR_LIMITS.streakWeeks.min, SIMULATOR_LIMITS.streakWeeks.max)
  const tournaments = clamp(input.tournaments, SIMULATOR_LIMITS.tournaments.min, SIMULATOR_LIMITS.tournaments.max)
  const wins = clamp(input.wins, 0, tournaments)

  // Cada semana fechada da sequência paga o bônus daquela posição (com teto).
  let streakPoints = 0
  for (let n = 1; n <= streakWeeks; n++) streakPoints += pointsForStreakWeek(n, w)

  const rows: SimulatorRow[] = [
    { key: 'classes', label: 'Presença na aula', count: classes, points: classes * pointsForAttendance(w) },
    { key: 'streak', label: 'Semanas sem faltar', count: streakWeeks, points: streakPoints },
    { key: 'tournaments', label: 'Torneios disputados', count: tournaments, points: tournaments * w.tournamentEntry },
    { key: 'wins', label: 'Torneios vencidos', count: wins, points: wins * pointsForTournamentResult(1, w) },
  ]

  const medals = evaluateMedals(
    {
      attendanceCount: classes,
      streakWeeks,
      tournamentEntries: tournaments,
      tournamentWins: wins,
      division: DIVISION_ORDER[0],
      monthsSinceJoined: 0,
      earlyClassCount: 0,
      kudosGiven: 0,
      kudosReceived: 0,
    },
    'sport',
  ).map((key) => MEDAL_BY_KEY.get(key)?.label ?? key)

  return { total: rows.reduce((acc, r) => acc + r.points, 0), rows, medals }
}

/**
 * Como a escada anda, em palavras e na ordem da escada. Vem dos cortes de
 * fábrica (DEFAULT_DIVISION_CUTS); a academia pode ajustar os dela.
 */
export function ladderCutNotes(): string[] {
  return DIVISION_ORDER.slice(0, -1).map((division, i) => {
    const next = DIVISION_ORDER[i + 1]
    const n = promoteLimit(DEFAULT_DIVISION_CUTS, division)
    return `Os ${n} primeiros do ${cap(division)} sobem para o ${cap(next)}`
  })
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
