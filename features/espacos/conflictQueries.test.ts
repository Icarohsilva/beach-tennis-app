import { describe, it, expect } from 'vitest'
import {
  conflictOutcome, CONFLICT_NEEDS_OWNER, RENTAL_CONFLICT_MESSAGE, dropInstantiated, findDateConflicts, instanceKey, loadBusyForDate,
  parsePeriod, summarize,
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

describe('conflictOutcome — aluguel não se força', () => {
  const rent: ConflictSummary = { ...sum, label: 'Aluguel', rental: true }
  it('dono com aluguel entre os conflitos recebe erro, mesmo com allowConflicts', () => {
    for (const allow of [undefined, true]) {
      const out = conflictOutcome([sum, rent], allow, true)
      expect(out).toEqual({ error: expect.stringContaining(RENTAL_CONFLICT_MESSAGE) })
    }
  })
  it('o erro manda cancelar o aluguel antes e diz onde', () => {
    const out = conflictOutcome([rent], true, true) as { error: string }
    expect(out.error).toContain('Cancele o aluguel')
    expect(out.error).toContain('Aluguéis')
    expect(out.error).toContain('15/12/2026')
  })
  it('professor continua recebendo o pedido ao dono, não o texto do aluguel', () => {
    expect(conflictOutcome([rent], undefined, false)).toEqual({ error: CONFLICT_NEEDS_OWNER })
    expect(conflictOutcome([rent], true, false)).toEqual({ error: CONFLICT_NEEDS_OWNER })
  })
  it('conflito só com aula e day use segue podendo ser confirmado', () => {
    expect(conflictOutcome([sum], true, true)).toBeNull()
  })
})

describe('summarize — o corte de 20 nunca esconde um aluguel', () => {
  it('aluguel que seria o 25º continua na lista', () => {
    const dates = Array.from({ length: 25 }, (_, i) => `2027-01-${String(i + 1).padStart(2, '0')}`)
    const mk = (d: string, source: 'class_session' | 'rental'): WallInterval => ({
      spaceNumber: 1, date: d, start: '20:30', end: '22:00', source, sourceId: `s-${d}`, label: source,
    })
    const cand = (d: string): WallInterval => ({ ...mk(d, 'class_session'), sourceId: 'novo', start: '20:00' })
    const pairs = findConflicts(
      dates.map(cand),
      dates.map((d, i) => mk(d, i === 24 ? 'rental' : 'class_session')),
    )
    const out = summarize(pairs, new Map())
    expect(out).toHaveLength(20)
    expect(out.some((o) => o.rental)).toBe(true)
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

// ---------------------------------------------------------------------------
// Leitura: cliente falso que responde por tabela, ignorando os filtros.
// ---------------------------------------------------------------------------
function fakeClient(tables: Record<string, unknown[]>) {
  const from = (table: string) => {
    const rows = tables[table] ?? []
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'order', 'overlaps', 'in', 'not', 'gte', 'lte']) b[m] = () => b
    b.range = () => Promise.resolve({ data: rows, error: null })
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok)
    return b
  }
  return { from } as never
}

const occ = (source_type: string, source_id: string, period: string, extra: object = {}) => ({
  id: `${source_type}-${source_id}`, source_type, source_id, period, expires_at: null, spaces: { number: 1 }, ...extra,
})

describe('findDateConflicts / loadBusyForDate', () => {
  // 2026-12-14 é segunda; 21:00-22:00 UTC = 18:00-19:00 BRT.
  const day = '2026-12-14'
  const classRow = occ('class_session', 'sess1', '["2026-12-14 21:00:00+00","2026-12-14 22:00:00+00")')
  const tables = {
    classes: [{ id: 'c1', name: 'A', court: 2, day_of_week: 1, start_time: '08:00:00', end_time: '09:00:00' }],
    class_sessions: [],
    space_occupancies: [classRow],
    spaces: [],
  }
  const cand = (start: string, end: string): WallInterval => ({
    spaceNumber: 1, date: day, start, end, source: 'dayuse_slot', sourceId: 'novo', label: 'Day use',
  })

  it('junta ocupações e moldes projetados', async () => {
    const busy = await loadBusyForDate(fakeClient(tables), 'o1', day)
    expect(busy.map((b) => [b.spaceNumber, b.start, b.end, b.label])).toEqual([
      [1, '18:00', '19:00', 'Turma'],
      [2, '08:00', '09:00', 'Turma A'],
    ])
  })

  it('findDateConflicts devolve o mesmo de antes', async () => {
    const out = await findDateConflicts(fakeClient(tables), 'o1', cand('18:30', '19:30'))
    expect(out).toEqual([{ date: day, start: '18:00', end: '19:00', spaceLabel: 'Espaço 1', label: 'Turma' }])
    expect(await findDateConflicts(fakeClient(tables), 'o1', cand('19:00', '20:00'))).toEqual([])
  })

  it('aluguel vigente conflita e é rotulado "Aluguel"; hold vencido não conflita', async () => {
    const future = new Date(Date.now() + 3600_000).toISOString()
    const vivo = occ('rental', 'r1', '["2026-12-14 23:00:00+00","2026-12-15 00:00:00+00")', { expires_at: future })
    const vencido = occ('rental', 'r2', '["2026-12-15 00:00:00+00","2026-12-15 01:00:00+00")', { expires_at: '2020-01-01 00:00:00+00' })
    const t = { ...tables, space_occupancies: [vivo, vencido] }
    expect(await findDateConflicts(fakeClient(t), 'o1', cand('20:00', '21:00')))
      .toEqual([{ date: day, start: '20:00', end: '21:00', spaceLabel: 'Espaço 1', label: 'Aluguel', rental: true }])
    expect(await findDateConflicts(fakeClient(t), 'o1', cand('21:00', '22:00'))).toEqual([])
  })
})

describe('loadBusyForDate — sessão cancelada de turma ativa continua ocupando (aluguel)', () => {
  // Segunda 2026-12-14, turma 2 das 08:00 às 09:00, quadra 2.
  const day = '2026-12-14'
  const base = {
    classes: [{ id: 'c1', name: 'A', court: 2, day_of_week: 1, start_time: '08:00:00', end_time: '09:00:00' }],
    space_occupancies: [] as unknown[],
    spaces: [],
  }
  const cancelled = { class_id: 'c1', session_date: day, status: 'cancelled' }
  const scheduled = { class_id: 'c1', session_date: day, status: 'scheduled' }

  it('cancelada: a projeção do molde fica (a geração noturna reabre)', async () => {
    const busy = await loadBusyForDate(fakeClient({ ...base, class_sessions: [cancelled] }), 'o1', day)
    expect(busy.map((b) => [b.spaceNumber, b.start, b.end])).toEqual([[2, '08:00', '09:00']])
  })
  it('agendada: a instância real manda (sem a projeção duplicada)', async () => {
    const busy = await loadBusyForDate(fakeClient({ ...base, class_sessions: [scheduled] }), 'o1', day)
    expect(busy).toEqual([])
  })
  it('findDateConflicts (criar turma/day use) NÃO regride: cancelada continua sem conflito falso', async () => {
    const out = await findDateConflicts(fakeClient({ ...base, class_sessions: [cancelled] }), 'o1', {
      spaceNumber: 2, date: day, start: '08:00', end: '09:00',
      source: 'dayuse_slot', sourceId: 'novo', label: 'Day use',
    })
    expect(out).toEqual([])
  })
  it('feriado: a projeção já sai, cancelada ou não', async () => {
    const t = { ...base, class_sessions: [cancelled], org_holidays: [{ date: day, name: 'X' }] }
    const busy = await loadBusyForDate(fakeClient(t), 'o1', day)
    // O fakeClient responde a todas as tabelas com as mesmas linhas por nome; feriado entra
    // por getHolidayMap, que lê `org_holidays`.
    expect(busy.filter((b) => b.label === 'Turma A')).toHaveLength(0)
  })
})
