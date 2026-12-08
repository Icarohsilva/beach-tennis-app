import { describe, it, expect } from 'vitest'
import {
  toMinutes, toHHMM, snapMinutes, isTap, clampStart, columnIndexAtEdges, dropTarget, sameSpot,
} from './agendaDrag'

describe('minutos <-> HH:MM', () => {
  it('converte e volta, inclusive 24:00', () => {
    expect(toMinutes('00:00')).toBe(0)
    expect(toMinutes('18:30')).toBe(1110)
    expect(toMinutes('24:00')).toBe(1440)
    expect(toHHMM(1110)).toBe('18:30')
    expect(toHHMM(1440)).toBe('24:00')
    expect(toHHMM(0)).toBe('00:00')
    expect(toHHMM(toMinutes('07:05'))).toBe('07:05')
  })
})

describe('snapMinutes', () => {
  it('encaixa no múltiplo de 30 mais próximo', () => {
    expect(snapMinutes(1110)).toBe(1110)
    expect(snapMinutes(1124)).toBe(1110)
    expect(snapMinutes(1126)).toBe(1140)
    expect(snapMinutes(-14)).toBe(0)
  })
})

describe('isTap', () => {
  it('abaixo de 6px é toque, a partir disso é arrasto', () => {
    expect(isTap(2, 3)).toBe(true)
    expect(isTap(0, 5.9)).toBe(true)
    expect(isTap(0, 6)).toBe(false)
    expect(isTap(-5, -5)).toBe(false)
  })
})

describe('clampStart', () => {
  const rs = toMinutes('08:00')
  const re = toMinutes('22:00')
  it('mantém quando cabe', () => expect(clampStart(600, 60, rs, re)).toBe(600))
  it('prende no início da faixa', () => expect(clampStart(100, 60, rs, re)).toBe(rs))
  it('prende no fim: o bloco inteiro cabe', () => expect(clampStart(1300, 60, rs, re)).toBe(re - 60))
  it('duração maior que a faixa cola no início', () => expect(clampStart(700, 900, rs, re)).toBe(rs))
  it('faixa que termina em 24:00', () => expect(clampStart(1500, 60, rs, 1440)).toBe(1380))
})

describe('columnIndexAtEdges', () => {
  const edges: Array<[number, number]> = [[-235, 25], [25, 155], [155, 285], [285, 415]]
  it('colunas de larguras diferentes: o caso reproduzido', () => {
    expect(columnIndexAtEdges(140, edges)).toBe(1)
    expect(columnIndexAtEdges(-100, edges)).toBe(0)
    expect(columnIndexAtEdges(200, edges)).toBe(2)
    expect(columnIndexAtEdges(300, edges)).toBe(3)
  })
  it('bordas: o limite pertence à coluna da direita', () => {
    expect(columnIndexAtEdges(25, edges)).toBe(1)
    expect(columnIndexAtEdges(24.9, edges)).toBe(0)
    expect(columnIndexAtEdges(155, edges)).toBe(2)
  })
  it('fora da grade cola na primeira ou na última', () => {
    expect(columnIndexAtEdges(-999, edges)).toBe(0)
    expect(columnIndexAtEdges(999, edges)).toBe(3)
    expect(columnIndexAtEdges(415, edges)).toBe(3)
  })
  it('vão entre colunas: a mais perto', () => {
    const gap: Array<[number, number]> = [[0, 100], [120, 220]]
    expect(columnIndexAtEdges(105, gap)).toBe(0)
    expect(columnIndexAtEdges(115, gap)).toBe(1)
  })
  it('sem colunas devolve 0', () => expect(columnIndexAtEdges(10, [])).toBe(0))
})

describe('dropTarget', () => {
  const from = { spaceNumber: 1, start: '18:00', end: '19:30' }
  const range: [string, string] = ['08:00', '22:00']
  it('mantém a duração e encaixa a 30 min', () => {
    expect(dropTarget(from, 2, 70, range)).toEqual({ spaceNumber: 2, start: '19:00', end: '20:30' })
  })
  it('prende dentro da faixa, em cima e embaixo', () => {
    expect(dropTarget(from, 1, -9999, range)).toEqual({ spaceNumber: 1, start: '08:00', end: '09:30' })
    expect(dropTarget(from, 1, 9999, range)).toEqual({ spaceNumber: 1, start: '20:30', end: '22:00' })
  })
  it('faixa até 24:00: o fim nunca passa de 23:30', () => {
    expect(dropTarget(from, 1, 9999, ['08:00', '24:00'])).toEqual({ spaceNumber: 1, start: '22:00', end: '23:30' })
    expect(dropTarget({ spaceNumber: 1, start: '10:00', end: '10:30' }, 1, 9999, ['08:00', '24:00']))
      .toEqual({ spaceNumber: 1, start: '23:00', end: '23:30' })
  })
  it('sem deslocamento no mesmo espaço é o mesmo lugar', () => {
    expect(sameSpot(from, dropTarget(from, 1, 10, range))).toBe(true)
    expect(sameSpot(from, dropTarget(from, 2, 0, range))).toBe(false)
  })
})
