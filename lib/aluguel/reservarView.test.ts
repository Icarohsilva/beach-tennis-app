import { describe, it, expect } from 'vitest'
import { parseSelection, selectionUrl, formatBRL } from './reservarView'

const o = { today: '2026-12-11', durations: [60, 90], sports: ['beach_tennis'] }

describe('reservarView', () => {
  it('parse e url são inversos', () => {
    const s = { sport: 'beach_tennis', date: '2026-12-14', durationMin: 90, start: '18:00', spaceId: 'abc' }
    const url = selectionUrl('arena', s)
    const q = Object.fromEntries(new URL(url, 'http://x').searchParams)
    expect(parseSelection(q, o)).toEqual(s)
  })
  it('descarta valores inválidos', () => {
    expect(parseSelection({ data: '2020-01-01', duracao: '45', inicio: 'x', espaco: 'abc', modalidade: 'padel' }, o))
      .toEqual({ sport: null, date: '2026-12-11', durationMin: 60, start: null, spaceId: null })
  })
  it('data além do horizonte volta para hoje', () => {
    expect(parseSelection({ data: '2027-03-01' }, { ...o, lastDay: '2027-01-10' }).date).toBe('2026-12-11')
  })
  it('formata centavos', () => expect(formatBRL(12050)).toBe('R$ 120,50'))
})
