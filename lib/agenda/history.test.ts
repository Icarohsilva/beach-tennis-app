import { describe, it, expect } from 'vitest'
import { groupHistoryByMonth, podiumOutcome, sortHistory, type HistoryItem } from './history'

function item(over: Partial<HistoryItem> & { id: string }): HistoryItem {
  return {
    kind: 'aula',
    date: '2026-12-10',
    start: '08:00:00',
    title: 'Beach tennis',
    subtitle: null,
    sport: null,
    outcome: 'Presente',
    href: null,
    ...over,
  }
}

describe('sortHistory', () => {
  it('põe o mais recente primeiro e desempata pela hora', () => {
    const out = sortHistory([
      item({ id: 'a', date: '2026-12-01' }),
      item({ id: 'b', date: '2026-12-10', start: '07:00:00' }),
      item({ id: 'c', date: '2026-12-10', start: '19:00:00' }),
    ])
    expect(out.map((i) => i.id)).toEqual(['c', 'b', 'a'])
  })

  it('item sem hora (torneio) fica ANTES das aulas do mesmo dia: o dia todo é mais recente que a manhã', () => {
    const out = sortHistory([
      item({ id: 'aula', date: '2026-12-10', start: '08:00:00' }),
      item({ id: 'torneio', kind: 'torneio', date: '2026-12-10', start: null }),
    ])
    expect(out.map((i) => i.id)).toEqual(['torneio', 'aula'])
  })
})

describe('groupHistoryByMonth', () => {
  it('agrupa por mês, do mais novo ao mais antigo, mantendo a ordem dentro do mês', () => {
    const groups = groupHistoryByMonth([
      item({ id: 'a', date: '2026-11-30' }),
      item({ id: 'b', date: '2026-12-10' }),
      item({ id: 'c', date: '2026-12-02' }),
    ])
    expect(groups.map((g) => g.month)).toEqual(['2026-12', '2026-11'])
    expect(groups[0].items.map((i) => i.id)).toEqual(['b', 'c'])
  })

  it('lista vazia não gera grupo', () => {
    expect(groupHistoryByMonth([])).toEqual([])
  })
})

describe('podiumOutcome', () => {
  it('nomeia o pódio e deixa o resto como participação', () => {
    expect(podiumOutcome(1)).toBe('Campeão')
    expect(podiumOutcome(2)).toBe('Vice-campeão')
    expect(podiumOutcome(3)).toBe('3º lugar')
    expect(podiumOutcome(null)).toBe('Participou')
  })
})
