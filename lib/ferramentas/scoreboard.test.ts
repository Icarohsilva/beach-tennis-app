import { describe, it, expect } from 'vitest'
import { addPoint, pointLabel, resetScoreboard, type ScoreboardState } from './scoreboard'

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
    const almostSet: ScoreboardState = { points: [0, 0], games: [5, 0], sets: [0, 0], server: 0 }
    let s = almostSet
    for (let i = 0; i < 4; i++) s = addPoint(s, 0) // fecha o 6º game
    expect(s.games).toEqual([0, 0])
    expect(s.sets).toEqual([1, 0])
  })
})
