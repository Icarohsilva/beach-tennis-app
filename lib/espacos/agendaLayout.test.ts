import { describe, it, expect } from 'vitest'
import {
  layoutLanes, statusAt, nextBusy, widenRange, countConflictingForced, conflictingForcedIds,
  type AgendaBlock, type OccRange,
} from './agendaLayout'

function blk(id: string, spaceNumber: number, start: string, end: string, over: Partial<AgendaBlock> = {}): AgendaBlock {
  return {
    id, spaceNumber, start, end, kind: 'aula', source: 'class_session', sourceId: `s-${id}`,
    title: id, detail: '', href: `/admin/grade/s-${id}`, forced: false, forcedReason: null, draggable: false,
    ...over,
  }
}

describe('layoutLanes', () => {
  const a = blk('a', 1, '18:00', '19:00')
  const b = blk('b', 1, '18:30', '19:30', { forced: true })
  const c = blk('c', 1, '20:00', '21:00')

  it('sobrepostos ganham faixas lado a lado; o isolado fica com 1', () => {
    expect(layoutLanes([a, b, c]).map((x) => [x.id, x.lane, x.lanes]))
      .toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 1]])
  })
  it('espaços diferentes não se misturam', () => {
    expect(layoutLanes([blk('x', 1, '18:00', '19:00'), blk('y', 2, '18:00', '19:00')]).every((x) => x.lanes === 1)).toBe(true)
  })
  it('blocos que só encostam (fim == início) não se sobrepõem', () => {
    expect(layoutLanes([blk('p', 1, '18:00', '19:00'), blk('q', 1, '19:00', '20:00')]).map((x) => [x.lane, x.lanes]))
      .toEqual([[0, 1], [0, 1]])
  })
  it('cluster transitivo: A-B e B-C sobrepõem, A-C não, e a faixa de A é reaproveitada por C', () => {
    const r = layoutLanes([blk('A', 1, '18:00', '19:00'), blk('B', 1, '18:30', '20:00'), blk('C', 1, '19:30', '20:30')])
    expect(r.map((x) => [x.id, x.lane, x.lanes])).toEqual([['A', 0, 2], ['B', 1, 2], ['C', 0, 2]])
  })
  it('três ao mesmo tempo precisam de três faixas', () => {
    const r = layoutLanes([blk('a', 1, '18:00', '19:00'), blk('b', 1, '18:00', '19:00'), blk('c', 1, '18:00', '19:00')])
    expect(r.map((x) => [x.lane, x.lanes])).toEqual([[0, 3], [1, 3], [2, 3]])
  })
  it('ordena por espaço, início e id, independente da entrada', () => {
    const r = layoutLanes([blk('z', 2, '08:00', '09:00'), blk('b', 1, '10:00', '11:00'), blk('a', 1, '10:00', '11:00'), blk('m', 1, '07:00', '08:00')])
    expect(r.map((x) => x.id)).toEqual(['m', 'a', 'b', 'z'])
  })
  it('lista vazia', () => {
    expect(layoutLanes([])).toEqual([])
  })
})

describe('statusAt', () => {
  const a = blk('a', 1, '18:00', '19:00')
  const b = blk('b', 1, '18:30', '19:30', { forced: true })
  it('com dois, devolve o não forçado', () => {
    expect(statusAt([a, b], 1, '18:45')?.id).toBe('a')
    expect(statusAt([b, a], 1, '18:45')?.id).toBe('a')
  })
  it('início incluso, fim excluso', () => {
    expect(statusAt([a], 1, '18:00')?.id).toBe('a')
    expect(statusAt([a], 1, '19:00')).toBeNull()
  })
  it('com dois forçados devolve o primeiro', () => {
    const f1 = blk('f1', 1, '18:00', '19:00', { forced: true })
    const f2 = blk('f2', 1, '18:00', '19:00', { forced: true })
    expect(statusAt([f1, f2], 1, '18:10')?.id).toBe('f1')
  })
  it('só olha o espaço pedido', () => {
    expect(statusAt([a], 2, '18:10')).toBeNull()
  })
  it('bloco até 24:00 cobre 23:59', () => {
    expect(statusAt([blk('n', 1, '23:00', '24:00')], 1, '23:59')?.id).toBe('n')
  })
})

describe('nextBusy', () => {
  const a = blk('a', 1, '18:00', '19:00')
  const c = blk('c', 1, '20:00', '21:00')
  it('próximo início depois do horário', () => {
    expect(nextBusy([a, c], 1, '19:10')).toBe('20:00')
    expect(nextBusy([a], 1, '19:10')).toBeNull()
  })
  it('início exatamente no horário conta (>=)', () => {
    expect(nextBusy([a, c], 1, '20:00')).toBeNull()
    expect(nextBusy([a, c], 1, '19:00')).toBe('20:00')
    expect(nextBusy([a, c], 1, '17:00')).toBe('18:00')
  })
  it('ignora o bloco que está cobrindo o horário', () => {
    expect(nextBusy([a, c], 1, '18:30')).toBe('20:00')
  })
  it('ignora outros espaços e devolve o mais cedo', () => {
    expect(nextBusy([blk('o', 2, '19:20', '20:00'), c, blk('d', 1, '22:00', '23:00')], 1, '19:10')).toBe('20:00')
  })
  it('coberto por um bloco que começa antes, com outro começando no mesmo instante', () => {
    expect(nextBusy([blk('x', 1, '18:00', '20:00'), blk('y', 1, '18:00', '19:00')], 1, '18:00')).toBeNull()
  })
})

describe('widenRange', () => {
  it('mantém a faixa quando todos cabem', () => {
    expect(widenRange(['06:00', '23:00'], [blk('a', 1, '08:00', '09:00')])).toEqual(['06:00', '23:00'])
  })
  it('amplia para antes da abertura e depois do fechamento', () => {
    expect(widenRange(['08:00', '22:00'], [blk('a', 1, '06:30', '07:00'), blk('b', 1, '21:00', '24:00')])).toEqual(['06:30', '24:00'])
  })
})

describe('countConflictingForced', () => {
  const now = '2026-12-08T12:00:00.000Z'
  const occ = (id: string, space: string, a: string, b: string, forced = false): OccRange => ({
    id, spaceId: space, forced, startMs: Date.parse(a), endMs: Date.parse(b),
  })
  it('conta forçada futura que ainda sobrepõe OUTRA do mesmo espaço', () => {
    const rows = [
      occ('a', 's1', '2026-12-10T20:00:00Z', '2026-12-10T21:00:00Z'),
      occ('f', 's1', '2026-12-10T20:30:00Z', '2026-12-10T21:30:00Z', true),
    ]
    expect(countConflictingForced(rows, Date.parse(now))).toBe(1)
  })
  it('parceiro apagado: a forçada sozinha não conta', () => {
    expect(countConflictingForced([occ('f', 's1', '2026-12-10T20:30:00Z', '2026-12-10T21:30:00Z', true)], Date.parse(now))).toBe(0)
  })
  it('espaço diferente e apenas encostar não contam', () => {
    const rows = [
      occ('a', 's2', '2026-12-10T20:00:00Z', '2026-12-10T21:00:00Z'),
      occ('b', 's1', '2026-12-10T21:00:00Z', '2026-12-10T22:00:00Z'),
      occ('f', 's1', '2026-12-10T20:00:00Z', '2026-12-10T21:00:00Z', true),
    ]
    expect(countConflictingForced(rows, Date.parse(now))).toBe(0)
  })
  it('forçada que já terminou não conta', () => {
    const rows = [
      occ('a', 's1', '2026-12-01T20:00:00Z', '2026-12-01T21:00:00Z'),
      occ('f', 's1', '2026-12-01T20:30:00Z', '2026-12-01T21:30:00Z', true),
    ]
    expect(countConflictingForced(rows, Date.parse(now))).toBe(0)
  })
  it('duas forçadas que se sobrepõem entre si contam as duas', () => {
    const rows = [
      occ('f1', 's1', '2026-12-10T20:00:00Z', '2026-12-10T21:00:00Z', true),
      occ('f2', 's1', '2026-12-10T20:30:00Z', '2026-12-10T21:30:00Z', true),
    ]
    expect(countConflictingForced(rows, Date.parse(now))).toBe(2)
  })
})

describe('conflictingForcedIds', () => {
  const now = Date.parse('2026-12-08T12:00:00.000Z')
  const occ = (id: string, a: string, b: string, forced: boolean): OccRange => ({
    id, spaceId: 's1', forced, startMs: Date.parse(a), endMs: Date.parse(b),
  })
  it('devolve os ids em ordem de início, os mesmos que a contagem soma', () => {
    const rows = [
      occ('base', '2026-12-10T20:00:00Z', '2026-12-10T23:00:00Z', false),
      occ('f2', '2026-12-10T22:00:00Z', '2026-12-10T22:30:00Z', true),
      occ('f1', '2026-12-10T21:00:00Z', '2026-12-10T21:30:00Z', true),
    ]
    expect(conflictingForcedIds(rows, now)).toEqual(['f1', 'f2'])
    expect(countConflictingForced(rows, now)).toBe(2)
  })
})
