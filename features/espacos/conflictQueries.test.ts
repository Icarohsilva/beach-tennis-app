import { describe, it, expect } from 'vitest'
import {
  conflictOutcome, CONFLICT_NEEDS_OWNER, dropInstantiated, instanceKey, parsePeriod, summarize,
  type ConflictSummary,
} from './conflictQueries'
import { findConflicts, projectTemplates, type WallInterval } from '@/lib/espacos/intervals'

const sum: ConflictSummary = { date: '2026-12-15', start: '20:00', end: '21:00', spaceLabel: 'Quadra 1', label: 'Turma A' }

describe('conflictOutcome', () => {
  it('sem conflito grava', () => {
    expect(conflictOutcome([], undefined, true)).toBeNull()
    expect(conflictOutcome([], undefined, false)).toBeNull()
  })
  it('dono com conflito e sem flag recebe a lista', () => {
    expect(conflictOutcome([sum], undefined, true)).toEqual({ conflicts: [sum] })
  })
  it('dono com flag grava', () => {
    expect(conflictOutcome([sum], true, true)).toBeNull()
  })
  it('professor com conflito recebe erro, sem lista', () => {
    expect(conflictOutcome([sum], undefined, false)).toEqual({ error: CONFLICT_NEEDS_OWNER })
  })
  it('flag de quem não é dono nunca é ignorada, nem sem conflito', () => {
    expect(conflictOutcome([sum], true, false)).toEqual({ error: CONFLICT_NEEDS_OWNER })
    expect(conflictOutcome([], true, false)).toEqual({ error: CONFLICT_NEEDS_OWNER })
  })
})

describe('parsePeriod', () => {
  it('converte o tstzrange do Postgres para horário de parede de Brasília', () => {
    expect(parsePeriod('["2026-12-15 23:00:00+00","2026-12-16 00:00:00+00")'))
      .toEqual({ date: '2026-12-15', start: '20:00', end: '21:00' })
  })
  it('hora que vira o dia em UTC continua no dia de Brasília', () => {
    expect(parsePeriod('["2026-12-16 01:30:00+00","2026-12-16 02:30:00+00")'))
      .toEqual({ date: '2026-12-15', start: '22:30', end: '23:30' })
  })
  it('texto inválido devolve null', () => {
    expect(parsePeriod('empty')).toBeNull()
  })
})

describe('dropInstantiated', () => {
  const tpl = { spaceNumber: 1, dayOfWeek: 2, start: '20:00', end: '21:00', source: 'class_session' as const, sourceId: 'c1', label: 'Turma A' }
  const projected = projectTemplates([tpl], '2026-12-08', '2026-12-22', {})

  it('descarta a data que já tem instância (qualquer status) e mantém as outras', () => {
    const out = dropInstantiated(projected, new Set([instanceKey('class_session', 'c1', '2026-12-15')]))
    expect(out.map((p) => p.date)).toEqual(['2026-12-08', '2026-12-22'])
  })
  it('instância de outro molde não interfere', () => {
    expect(dropInstantiated(projected, new Set([instanceKey('class_session', 'c2', '2026-12-15')]))).toHaveLength(3)
  })
})

describe('summarize', () => {
  const iv = (date: string, start: string, space = 1): WallInterval => ({
    spaceNumber: space, date, start, end: '22:00', source: 'class_session', sourceId: `s-${date}-${start}`, label: 'Turma A',
  })
  const cand = (date: string): WallInterval => ({ ...iv(date, '20:00'), sourceId: 'new', label: 'novo' })

  it('usa hora e rótulo do ocupante existente, nome do espaço e ordena por data e hora', () => {
    const pairs = findConflicts(
      [cand('2026-12-16'), cand('2026-12-15')],
      [iv('2026-12-16', '21:00'), iv('2026-12-15', '20:30')],
    )
    const out = summarize(pairs, new Map([[1, 'Quadra Central']]))
    expect(out.map((o) => [o.date, o.start, o.spaceLabel, o.label])).toEqual([
      ['2026-12-15', '20:30', 'Quadra Central', 'Turma A'],
      ['2026-12-16', '21:00', 'Quadra Central', 'Turma A'],
    ])
  })
  it('espaço sem cadastro cai em "Espaço N"', () => {
    const out = summarize(findConflicts([cand('2026-12-15')], [iv('2026-12-15', '20:30', 1)]), new Map())
    expect(out[0].spaceLabel).toBe('Espaço 1')
  })
  it('limita a 20', () => {
    const dates = Array.from({ length: 30 }, (_, i) => `2027-01-${String(i + 1).padStart(2, '0')}`)
    const pairs = findConflicts(dates.map(cand), dates.map((d) => iv(d, '20:30')))
    expect(summarize(pairs, new Map())).toHaveLength(20)
  })
})
