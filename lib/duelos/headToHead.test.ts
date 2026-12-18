import { describe, it, expect } from 'vitest'
import { leaderLabel, scoreLine, topOpponents } from './headToHead'

describe('headToHead', () => {
  it('scoreLine escreve "vitórias x derrotas"', () => {
    expect(scoreLine(5, 2)).toBe('5 x 2')
    expect(scoreLine(0, 0)).toBe('0 x 0')
  })

  it('leaderLabel diz quem lidera', () => {
    expect(leaderLabel(5, 2)).toEqual({ text: 'Você lidera', tone: 'ahead' })
    expect(leaderLabel(1, 4)).toEqual({ text: 'Ele lidera', tone: 'behind' })
    expect(leaderLabel(3, 3)).toEqual({ text: 'Empatados', tone: 'even' })
  })

  it('topOpponents devolve só quem tem id e corta em n, sem reordenar', () => {
    const list = [
      { opponentId: 'a', name: 'A', wins: 1, losses: 1 },
      { opponentId: null, name: 'Jogador removido', wins: 4, losses: 0 },
      { opponentId: 'b', name: 'B', wins: 1, losses: 0 },
      { opponentId: 'c', name: 'C', wins: 0, losses: 1 },
      { opponentId: 'd', name: 'D', wins: 0, losses: 1 },
    ]
    expect(topOpponents(list, 3).map((o) => o.opponentId)).toEqual(['a', 'b', 'c'])
  })
})
