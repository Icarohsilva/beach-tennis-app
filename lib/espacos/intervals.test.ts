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
  const none = { occupancies: 0, classes: 0, recurrences: 0 }
  it('libera sem uso futuro nem molde ativo', () => expect(canDeactivateSpace(none)).toEqual({ ok: true }))
  it('barra com uso futuro', () => expect(canDeactivateSpace({ ...none, occupancies: 3 })).toEqual({ ok: false, error: 'Este espaço tem 3 uso(s) marcado(s) daqui para frente. Mude-os de espaço antes de desativar.' }))
  it('barra com turma ativa, mesmo sem data gerada', () => expect(canDeactivateSpace({ ...none, classes: 2 })).toEqual({ ok: false, error: 'Este espaço tem 2 turma(s) ativa(s). Mude-as de espaço antes de desativar.' }))
  it('barra com recorrência de day use ativa', () => expect(canDeactivateSpace({ ...none, recurrences: 1 })).toEqual({ ok: false, error: 'Este espaço tem 1 recorrência(s) de day use. Mude-as de espaço antes de desativar.' }))
  it('lista tudo o que prende o espaço', () => expect(canDeactivateSpace({ occupancies: 4, classes: 1, recurrences: 2 })).toEqual({ ok: false, error: 'Este espaço tem 4 uso(s) marcado(s) daqui para frente, 1 turma(s) ativa(s) e 2 recorrência(s) de day use. Mude-os de espaço antes de desativar.' }))
})
