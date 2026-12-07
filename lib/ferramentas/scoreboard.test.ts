import { describe, it, expect } from 'vitest'
import {
  addPoint,
  displayPoint,
  isGoldenPoint,
  pointLabel,
  resetScoreboard,
  SPORT_RULES,
  type ScoreboardState,
  type ScoreRules,
} from './scoreboard'

describe('pointLabel', () => {
  it('mostra 0/15/30/40 conforme os pontos', () => {
    expect(pointLabel(0, 0)).toBe('0')
    expect(pointLabel(1, 0)).toBe('15')
    expect(pointLabel(2, 0)).toBe('30')
    expect(pointLabel(3, 0)).toBe('40')
  })

  it('mostra "Van" só para quem está na frente a partir de 3 pontos', () => {
    expect(pointLabel(4, 3)).toBe('Van')
    expect(pointLabel(3, 4)).toBe('40')
  })

  it('mostra 40-40 como deuce (os dois em "40")', () => {
    expect(pointLabel(3, 3)).toBe('40')
  })
})

describe('addPoint', () => {
  const initial = resetScoreboard()

  it('soma ponto sem fechar o game', () => {
    const s = addPoint(initial, 0)
    expect(s.points).toEqual([1, 0])
    expect(s.games).toEqual([0, 0])
  })

  it('fecha o game quando abre 2 pontos de diferença a partir de 40', () => {
    let s = initial
    for (let i = 0; i < 4; i++) s = addPoint(s, 0)
    expect(s.points).toEqual([0, 0])
    expect(s.games).toEqual([1, 0])
    expect(s.server).toBe(1) // o saque trocou de lado
  })

  it('em 40-40 só fecha abrindo 2 pontos (vantagem não fecha sozinha)', () => {
    let s = initial
    for (let i = 0; i < 3; i++) { s = addPoint(s, 0); s = addPoint(s, 1) }
    s = addPoint(s, 0) // vantagem pro lado 0
    expect(s.games).toEqual([0, 0])
    s = addPoint(s, 0) // 2 de vantagem: fecha
    expect(s.games).toEqual([1, 0])
  })

  it('fecha o set ao abrir 2 games de diferença com pelo menos 6', () => {
    const almostSet: ScoreboardState = { ...resetScoreboard(), games: [5, 0] }
    let s = almostSet
    for (let i = 0; i < 4; i++) s = addPoint(s, 0) // fecha o 6º game
    expect(s.games).toEqual([0, 0])
    expect(s.sets).toEqual([1, 0])
  })
})

// ---------------------------------------------------------------------------
// Regras por modalidade: ponto de ouro, tie-break e fim de partida.
// ---------------------------------------------------------------------------

function play(state: ScoreboardState, sides: (0 | 1)[], rules?: ScoreRules): ScoreboardState {
  return sides.reduce((s, side) => addPoint(s, side, rules), state)
}

/** Dois lados alternando até chegar a (a, b) em points, sem fechar game. */
const at = (over: Partial<ScoreboardState>): ScoreboardState => ({ ...resetScoreboard(), ...over })

describe('ponto de ouro (beach tennis e padel)', () => {
  const rules = SPORT_RULES['beach-tennis']

  it('no 40-40 o próximo ponto decide o game, sem vantagem', () => {
    let s = play(resetScoreboard(), [0, 0, 0, 1, 1, 1], rules)
    expect(s.points).toEqual([3, 3])
    expect(isGoldenPoint(s, rules)).toBe(true)
    s = addPoint(s, 1, rules)
    expect(s.games).toEqual([0, 1])
    expect(s.points).toEqual([0, 0])
  })

  it('com vantagem (tênis) o 40-40 continua até abrir dois pontos', () => {
    const tenis = SPORT_RULES.tenis
    let s = play(resetScoreboard(), [0, 0, 0, 1, 1, 1, 0], tenis)
    expect(s.games).toEqual([0, 0])
    expect(isGoldenPoint(s, tenis)).toBe(false)
    s = addPoint(s, 0, tenis)
    expect(s.games).toEqual([1, 0])
  })
})

describe('tie-break', () => {
  const rules = SPORT_RULES['beach-tennis']

  it('aos 6 games iguais o game seguinte é um tie-break', () => {
    const s = addPoint(at({ games: [5, 6], points: [3, 0] }), 0, rules)
    expect(s.games).toEqual([6, 6])
    expect(s.tiebreak).toBe(true)
  })

  it('sem a regra de tie-break, 6-6 segue como game normal', () => {
    const s = addPoint(at({ games: [5, 6], points: [3, 0] }), 0)
    expect(s.tiebreak).toBe(false)
  })

  it('o tie-break vai a 7 pontos, com dois de vantagem', () => {
    let s = at({ games: [6, 6], tiebreak: true, points: [6, 6] })
    s = addPoint(s, 0, rules)
    expect(s.sets).toEqual([0, 0]) // 7-6 ainda não fecha
    s = addPoint(s, 0, rules)
    expect(s.sets).toEqual([1, 0])
    expect(s.games).toEqual([0, 0])
    expect(s.tiebreak).toBe(false)
  })

  it('o saque no tie-break: 1 ponto, depois 2 para cada lado', () => {
    let s = at({ games: [6, 6], tiebreak: true, tbServer: 0, server: 0 })
    const served: number[] = [s.server]
    for (let i = 0; i < 6; i++) {
      s = addPoint(s, i % 2 === 0 ? 0 : 1, rules) // alterna para não fechar
      served.push(s.server)
    }
    expect(served).toEqual([0, 1, 1, 0, 0, 1, 1])
  })

  it('quem recebeu primeiro no tie-break saca o game seguinte', () => {
    const s = addPoint(at({ games: [6, 6], tiebreak: true, tbServer: 0, points: [6, 5] }), 0, rules)
    expect(s.server).toBe(1)
  })
})

describe('set e partida', () => {
  const rules = SPORT_RULES['beach-tennis'] // melhor de 3 sets

  it('6-5 não fecha o set; 7-5 fecha', () => {
    let s = addPoint(at({ games: [5, 5], points: [3, 0] }), 0, rules)
    expect(s.sets).toEqual([0, 0])
    s = addPoint({ ...s, points: [3, 0] }, 0, rules)
    expect(s.sets).toEqual([1, 0])
  })

  it('quem chega ao número de sets vence a partida e o placar trava', () => {
    const s = addPoint(at({ sets: [1, 0], games: [5, 0], points: [3, 0] }), 0, rules)
    expect(s.winner).toBe(0)
    expect(addPoint(s, 1, rules)).toBe(s)
  })

  it('sem número de sets (regra antiga) a partida não termina', () => {
    const s = addPoint(at({ sets: [5, 0], games: [5, 0], points: [3, 0] }), 0)
    expect(s.winner).toBeNull()
  })
})

describe('displayPoint', () => {
  it('no tie-break mostra o número cru', () => {
    const s = at({ tiebreak: true, points: [5, 3] })
    expect(displayPoint(s, 0, SPORT_RULES['beach-tennis'])).toBe('5')
  })

  it('no ponto de ouro nunca mostra "Van"', () => {
    const s = at({ points: [3, 3] })
    expect(displayPoint(s, 0, SPORT_RULES['beach-tennis'])).toBe('40')
  })

  it('com vantagem mostra "Van" para quem está na frente', () => {
    const s = at({ points: [4, 3] })
    expect(displayPoint(s, 0, SPORT_RULES.tenis)).toBe('Van')
  })
})
