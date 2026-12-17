import { describe, it, expect } from 'vitest'
import { rankStandings, championEligible, pointsToNext } from './ranking'
import { DUEL_LIMITS } from './rules'

const r = (id: string, points: number, wins: number, losses: number) => ({ id, points, wins, losses })

describe('rankStandings', () => {
  it('lista vazia devolve lista vazia', () => {
    expect(rankStandings([])).toEqual([])
  })

  it('ordena por pontos, depois vitórias (mais), depois derrotas (menos)', () => {
    const out = rankStandings([r('c', 20, 1, 0), r('a', 30, 2, 1), r('b', 20, 2, 5), r('d', 20, 2, 1)])
    expect(out.map((x) => x.id)).toEqual(['a', 'd', 'b', 'c'])
    expect(out.map((x) => x.position)).toEqual([1, 2, 3, 4])
  })

  it('só empata nos três critérios: posição igual e a seguinte pula (1, 1, 3)', () => {
    const out = rankStandings([r('x', 10, 1, 1), r('y', 30, 2, 0), r('z', 30, 2, 0), r('w', 5, 0, 1)])
    expect(out.map((x) => x.position)).toEqual([1, 1, 3, 4])
  })

  it('mesmos pontos e vitórias, derrotas diferentes: NÃO empata', () => {
    const out = rankStandings([r('a', 15, 1, 2), r('b', 15, 1, 1)])
    expect(out.map((x) => [x.id, x.position])).toEqual([['b', 1], ['a', 2]])
  })

  it('não altera a entrada', () => {
    const input = [r('a', 1, 0, 0), r('b', 2, 0, 0)]
    rankStandings(input)
    expect(input.map((x) => x.id)).toEqual(['a', 'b'])
  })
})

describe('championEligible', () => {
  it('4 não, 5 sim, e o limiar vem da constante', () => {
    expect(DUEL_LIMITS.championMinDuels).toBe(5)
    expect(championEligible(4)).toBe(false)
    expect(championEligible(5)).toBe(true)
    expect(championEligible(0)).toBe(false)
  })
})

describe('pointsToNext', () => {
  const ranked = rankStandings([r('a', 30, 2, 0), r('b', 20, 1, 0), r('c', 20, 1, 0), r('d', 12, 1, 0)])
  it('líder e quem não está na lista: null', () => {
    expect(pointsToNext(ranked, (x) => x.id === 'a')).toBeNull()
    expect(pointsToNext(ranked, (x) => x.id === 'zz')).toBeNull()
  })
  it('precisa passar quem está acima: diferença + 1', () => {
    expect(pointsToNext(ranked, (x) => x.id === 'd')).toBe(9)
    expect(pointsToNext(ranked, (x) => x.id === 'b')).toBe(11)
  })
  it('empatado: olha o grupo de cima, não o colega de empate', () => {
    expect(pointsToNext(ranked, (x) => x.id === 'c')).toBe(11)
  })
  it('empate de pontos com desempate perdido pede 1', () => {
    const t = rankStandings([r('a', 20, 3, 0), r('b', 20, 1, 0)])
    expect(pointsToNext(t, (x) => x.id === 'b')).toBe(1)
  })
})
