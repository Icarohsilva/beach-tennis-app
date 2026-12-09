import { describe, expect, it } from 'vitest'
import { fetchRetroRows } from './queries'
import { makeFakeAdmin } from './testing/fakeAdmin'

const WINDOW = { from: '2026-07-22', to: '2026-12-08' }
const ORG = 'org-1'

function run(
  tables: Record<string, unknown[]>,
  args: { studentId?: string } = {},
) {
  const fake = makeFakeAdmin(tables)
  const result = fetchRetroRows(fake.client, { orgId: ORG, window: WINDOW, ...args })
  return { fake, result }
}

describe('fetchRetroRows: o que pede ao banco', () => {
  it('lê exatamente attendance, self_checkins e checkins, todas por organization_id', async () => {
    const { fake, result } = run({})
    await result

    expect(fake.queries.map((q) => q.table).sort()).toEqual(['attendance', 'checkins', 'self_checkins'])
    for (const table of ['attendance', 'self_checkins', 'checkins']) {
      expect(fake.filterValue(table, 'eq', 'organization_id')).toBe(ORG)
    }
  })

  it('attendance filtra status = present e self_checkins só validated', async () => {
    const { fake, result } = run({})
    await result

    expect(fake.filterValue('attendance', 'eq', 'status')).toBe('present')
    expect(fake.filterValue('self_checkins', 'eq', 'status')).toBe('validated')
    // Check-in de parceiro não tem status: um registro é um check-in.
    expect(fake.filterValue('checkins', 'eq', 'status')).toBeUndefined()
  })

  it('aplica from/to em class_sessions.session_date e em checkins.checkin_date', async () => {
    const { fake, result } = run({})
    await result

    for (const table of ['attendance', 'self_checkins']) {
      expect(fake.filterValue(table, 'gte', 'class_sessions.session_date')).toBe(WINDOW.from)
      expect(fake.filterValue(table, 'lte', 'class_sessions.session_date')).toBe(WINDOW.to)
    }
    expect(fake.filterValue('checkins', 'gte', 'checkin_date')).toBe(WINDOW.from)
    expect(fake.filterValue('checkins', 'lte', 'checkin_date')).toBe(WINDOW.to)
  })

  it('presença e confirmação em sessão cancelada ficam fora (os relatórios também as excluem)', async () => {
    // 2 das 1.296 presenças da janela, na base real, estão em sessão cancelada: contá-las faria
    // a Retrospectiva contradizer um número que o app já mostra. O filtro vai no embed
    // `class_sessions` (join interno), então a linha cuja sessão é cancelada some da leitura.
    const { fake, result } = run({})
    await result

    for (const table of ['attendance', 'self_checkins']) {
      expect(fake.filterValue(table, 'neq', 'class_sessions.status'), table).toBe('cancelled')
    }
  })

  it('o filtro de sessão cancelada vale também na leitura de um aluno só', async () => {
    const { fake, result } = run({}, { studentId: 'aluno-1' })
    await result

    for (const table of ['attendance', 'self_checkins']) {
      expect(fake.filterValue(table, 'neq', 'class_sessions.status'), table).toBe('cancelled')
    }
  })

  it('check-in de parceiro não tem sessão: nenhum filtro em class_sessions', async () => {
    const { fake, result } = run({})
    await result

    expect(fake.hasFilter('checkins', 'neq', 'class_sessions.status')).toBe(false)
    const filters = fake.of('checkins')[0].filters
    expect(filters.filter((f) => f.column.startsWith('class_sessions'))).toEqual([])
    expect(fake.of('checkins')[0].select).not.toContain('class_sessions')
  })

  it('traz class_sessions por join interno, para o filtro de data valer de verdade', async () => {
    const { fake, result } = run({})
    await result

    expect(fake.of('attendance')[0].select).toContain('class_sessions!inner(')
    expect(fake.of('self_checkins')[0].select).toContain('class_sessions!inner(')
  })

  it('pagina com ordem estável pelo id nas três leituras', async () => {
    const { fake, result } = run({})
    await result

    for (const q of fake.queries) {
      expect(q.order).toEqual({ column: 'id', ascending: true })
      expect(q.ranges.length).toBeGreaterThan(0)
    }
  })

  it('studentId só vira filtro quando informado', async () => {
    const sem = run({})
    await sem.result
    const com = run({}, { studentId: 'aluno-1' })
    await com.result

    for (const table of ['attendance', 'self_checkins', 'checkins']) {
      // hasFilter, e não filterValue: `.eq('student_id', undefined)` também daria
      // `undefined` no valor, e a leitura da arena inteira passaria sem querer.
      expect(sem.fake.hasFilter(table, 'eq', 'student_id')).toBe(false)
      expect(com.fake.hasFilter(table, 'eq', 'student_id')).toBe(true)
      expect(com.fake.filterValue(table, 'eq', 'student_id')).toBe('aluno-1')
    }
  })
})

describe('fetchRetroRows: mapeamento das linhas', () => {
  it('mapeia a presença com class_sessions e classes como objeto', async () => {
    const { result } = run({
      attendance: [
        {
          student_id: 'a1',
          session_id: 's1',
          class_sessions: {
            session_date: '2026-09-01',
            start_time: '19:00:00',
            classes: { name: 'Iniciante', start_time: '18:00:00' },
          },
        },
      ],
    })

    expect((await result).attendance).toEqual([
      { studentId: 'a1', sessionId: 's1', date: '2026-09-01', startTime: '19:00:00', className: 'Iniciante' },
    ])
  })

  it('aceita class_sessions e classes vindos como array (pega o primeiro)', async () => {
    const { result } = run({
      attendance: [
        {
          student_id: 'a1',
          session_id: 's1',
          class_sessions: [
            {
              session_date: '2026-09-02',
              start_time: '07:00:00',
              classes: [{ name: 'Manhã', start_time: '06:00:00' }],
            },
          ],
        },
      ],
      self_checkins: [{ student_id: 'a1', class_sessions: [{ session_date: '2026-09-03' }] }],
    })

    const rows = await result
    expect(rows.attendance).toEqual([
      { studentId: 'a1', sessionId: 's1', date: '2026-09-02', startTime: '07:00:00', className: 'Manhã' },
    ])
    expect(rows.selfCheckins).toEqual([{ studentId: 'a1', date: '2026-09-03' }])
  })

  it('startTime: o da sessão vence, senão o da turma, senão null', async () => {
    const session = (start: string | null, cls: string | null) => ({
      student_id: 'a1',
      session_id: `s-${start}-${cls}`,
      class_sessions: {
        session_date: '2026-09-01',
        start_time: start,
        classes: cls === null ? null : { name: 'T', start_time: cls },
      },
    })
    const { result } = run({
      attendance: [
        session('20:00:00', '18:00:00'), // sessão remarcada: vence o da sessão
        session(null, '18:00:00'), // sem override: herda da turma
        session(null, null), // nenhum dos dois
      ],
    })

    expect((await result).attendance.map((r) => r.startTime)).toEqual(['20:00:00', '18:00:00', null])
  })

  it('presença sem turma fica com className null', async () => {
    const { result } = run({
      attendance: [
        {
          student_id: 'a1',
          session_id: 's1',
          class_sessions: { session_date: '2026-09-01', start_time: null, classes: null },
        },
      ],
    })

    expect((await result).attendance[0].className).toBeNull()
  })

  it('descarta a linha sem sessão em vez de quebrar (não dá para datar)', async () => {
    const { result } = run({
      attendance: [
        { student_id: 'a1', session_id: 's1', class_sessions: null },
        { student_id: 'a1', session_id: 's2', class_sessions: [] },
        {
          student_id: 'a2',
          session_id: 's3',
          class_sessions: { session_date: '2026-09-01', start_time: null, classes: null },
        },
      ],
      self_checkins: [{ student_id: 'a1', class_sessions: null }],
    })

    const rows = await result
    expect(rows.attendance.map((r) => r.sessionId)).toEqual(['s3'])
    expect(rows.selfCheckins).toEqual([])
  })

  it('check-in de parceiro usa checkin_date', async () => {
    const { result } = run({
      checkins: [
        { student_id: 'a1', checkin_date: '2026-10-10' },
        { student_id: 'a2', checkin_date: '2026-10-11' },
      ],
    })

    expect((await result).partnerCheckins).toEqual([
      { studentId: 'a1', date: '2026-10-10' },
      { studentId: 'a2', date: '2026-10-11' },
    ])
  })

  it('devolve listas vazias quando não há nada na janela', async () => {
    const { result } = run({})

    expect(await result).toEqual({ attendance: [], selfCheckins: [], partnerCheckins: [] })
  })
})

describe('fetchRetroRows: volume', () => {
  it('lê todas as páginas: passar de 1.000 linhas não corta o resultado', async () => {
    const attendance = Array.from({ length: 1500 }, (_, i) => ({
      student_id: 'a1',
      session_id: `s${i}`,
      class_sessions: { session_date: '2026-09-01', start_time: null, classes: null },
    }))
    const { fake, result } = run({ attendance })

    expect((await result).attendance).toHaveLength(1500)
    expect(fake.of('attendance')).toHaveLength(2)
  })
})
