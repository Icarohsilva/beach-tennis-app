import { describe, it, expect } from 'vitest'
import { overlaps, projectTemplates, findConflicts, canDeactivateSpace, type WallInterval, type WeeklyTemplate } from './intervals'
import { holidaysBetween } from '@/lib/aulas/holidays'

const iv = (start: string, end: string, spaceNumber = 1): WallInterval => ({
  spaceNumber, date: '2026-12-15', start, end, source: 'class_session', sourceId: 'x', label: 'L',
})
const a = iv('18:00', '19:00')

describe('overlaps', () => {
  it('encostar não conflita', () => expect(overlaps(iv('18:00', '19:00'), iv('19:00', '20:00'))).toBe(false))
  it('sobrepor conflita', () => expect(overlaps(iv('18:00', '19:00'), iv('18:30', '19:30'))).toBe(true))
  it('quadras diferentes não conflitam', () => expect(overlaps(iv('18:00', '19:00', 1), iv('18:00', '19:00', 2))).toBe(false))
  it('datas diferentes não conflitam', () => expect(overlaps(a, { ...a, date: '2026-12-16' })).toBe(false))
})

describe('projectTemplates', () => {
  const tue: WeeklyTemplate = { spaceNumber: 1, dayOfWeek: 2, start: '20:00', end: '21:00', source: 'class_session', sourceId: 'c1', label: 'Turma' }
  it('uma ocorrência por data, intervalo fechado', () => {
    expect(projectTemplates([tue], '2026-12-01', '2026-12-31', {}).map((i) => i.date))
      .toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29'])
  })
  it('pula feriado', () => {
    const h = holidaysBetween('2026-12-01', '2026-12-31', [{ date: '2026-12-15', name: 'Aniversário da cidade' }])
    expect(projectTemplates([tue], '2026-12-01', '2026-12-31', h).map((i) => i.date)).not.toContain('2026-12-15')
  })
})

describe('findConflicts', () => {
  it('acha e exclui a própria origem', () => {
    expect(findConflicts([a], [a])).toHaveLength(1)
    expect(findConflicts([a], [a], a.sourceId)).toHaveLength(0)
  })
})

describe('canDeactivateSpace', () => {
  it('libera sem uso futuro', () => expect(canDeactivateSpace(0)).toEqual({ ok: true }))
  it('barra com uso futuro', () => expect(canDeactivateSpace(3)).toEqual({ ok: false, error: 'Este espaço tem 3 uso(s) marcado(s) daqui para frente. Mude-os de espaço antes de desativar.' }))
})
