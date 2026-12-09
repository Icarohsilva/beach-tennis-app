import { describe, expect, it } from 'vitest'
import { computeOrgStats } from './stats'
import type { AttendanceRow, PartnerCheckinRow, RetroRows, SelfCheckinRow } from './types'

function att(
  studentId: string,
  date: string,
  opts: Partial<Omit<AttendanceRow, 'studentId' | 'date'>> = {},
): AttendanceRow {
  return {
    studentId,
    sessionId: `s-${date}-${opts.startTime ?? 'x'}`,
    date,
    startTime: null,
    className: null,
    ...opts,
  }
}

function self(studentId: string, date: string): SelfCheckinRow {
  return { studentId, date }
}

function partner(studentId: string, date: string): PartnerCheckinRow {
  return { studentId, date }
}

function rows(parts: Partial<RetroRows> = {}): RetroRows {
  return { attendance: [], selfCheckins: [], partnerCheckins: [], ...parts }
}

/** `n` presenças do aluno em dias distintos (2026-09-01 em diante, no mês de setembro). */
function treinos(studentId: string, n: number): AttendanceRow[] {
  return Array.from({ length: n }, (_, i) => {
    const date = `2026-09-${String(i + 1).padStart(2, '0')}`
    return att(studentId, date, { sessionId: `${studentId}-${date}` })
  })
}

describe('computeOrgStats: contagens', () => {
  it('soma treinos por aluno-dia e conta alunos e aulas realizadas', () => {
    // 2026-09-01 é terça, 2026-09-02 é quarta.
    const r = rows({
      attendance: [
        att('a', '2026-09-01', { sessionId: 's1' }),
        att('a', '2026-09-02', { sessionId: 's2' }),
      ],
      partnerCheckins: [partner('b', '2026-09-01')],
    })
    const s = computeOrgStats(r)
    expect(s.presencas).toBe(2)
    expect(s.checkins).toBe(1)
    expect(s.treinos).toBe(3)
    expect(s.activeStudents).toBe(2)
    expect(s.sessionsHeld).toBe(2)
    expect(s.busiestWeekday).toEqual({ weekday: 2, treinos: 2 })
    expect(s.strongestMonth).toEqual({ month: '2026-09', treinos: 3 })
  })

  it('o mesmo aluno no mesmo dia conta um treino; dois alunos no mesmo dia contam dois', () => {
    const r = rows({
      attendance: [
        att('a', '2026-09-01', { sessionId: 'manha' }),
        att('a', '2026-09-01', { sessionId: 'noite' }),
        att('b', '2026-09-01', { sessionId: 'manha' }),
      ],
      selfCheckins: [self('a', '2026-09-01')],
    })
    const s = computeOrgStats(r)
    expect(s.treinos).toBe(2)
    expect(s.presencas).toBe(3)
    expect(s.checkins).toBe(1)
    expect(s.sessionsHeld).toBe(2)
  })

  it('aluno que só tem check-in entra em alunos ativos, e check-in não conta como aula', () => {
    const r = rows({
      attendance: [att('a', '2026-09-01', { sessionId: 's1' })],
      selfCheckins: [self('b', '2026-09-02')],
      partnerCheckins: [partner('c', '2026-09-03'), partner('c', '2026-09-04')],
    })
    const s = computeOrgStats(r)
    expect(s.activeStudents).toBe(3)
    expect(s.checkins).toBe(3)
    expect(s.sessionsHeld).toBe(1)
    expect(s.treinos).toBe(4)
  })

  it('a mesma aula com vários alunos presentes conta uma vez em aulas realizadas', () => {
    const r = rows({
      attendance: [
        att('a', '2026-09-01', { sessionId: 'turma' }),
        att('b', '2026-09-01', { sessionId: 'turma' }),
        att('c', '2026-09-01', { sessionId: 'turma' }),
      ],
    })
    const s = computeOrgStats(r)
    expect(s.sessionsHeld).toBe(1)
    expect(s.presencas).toBe(3)
  })

  it('linhas vazias: zeros, nulos e lista vazia', () => {
    expect(computeOrgStats(rows())).toEqual({
      presencas: 0,
      checkins: 0,
      treinos: 0,
      activeStudents: 0,
      sessionsHeld: 0,
      strongestMonth: null,
      busiestWeekday: null,
      busiestHour: null,
      topClass: null,
      topStudents: [],
    })
  })

  it('não altera as linhas recebidas', () => {
    const r = rows({
      attendance: [
        att('b', '2026-09-02', { startTime: '19:00', className: 'Beach Tennis' }),
        att('a', '2026-09-01', { startTime: '07:00', className: 'Funcional' }),
      ],
      selfCheckins: [self('c', '2026-09-03')],
      partnerCheckins: [partner('a', '2026-09-04')],
    })
    const antes = structuredClone(r)
    computeOrgStats(r)
    expect(r).toEqual(antes)
  })
})

describe('computeOrgStats: dia da semana e mês mais fortes', () => {
  it('empate de dia da semana vence a ordem segunda a domingo (domingo perde)', () => {
    // 2026-09-06 é domingo, 2026-09-07 é segunda: um treino em cada.
    const r = rows({
      attendance: [att('a', '2026-09-06'), att('a', '2026-09-07')],
    })
    expect(computeOrgStats(r).busiestWeekday).toEqual({ weekday: 1, treinos: 1 })
  })

  it('domingo vence quando tem mais treinos que os outros dias', () => {
    const r = rows({
      attendance: [att('a', '2026-09-06'), att('b', '2026-09-06'), att('a', '2026-09-07')],
    })
    expect(computeOrgStats(r).busiestWeekday).toEqual({ weekday: 0, treinos: 2 })
  })

  it('o mês mais forte soma os treinos de todos os alunos', () => {
    const r = rows({
      attendance: [
        att('a', '2026-08-03'),
        att('b', '2026-08-04'),
        att('a', '2026-09-01'),
      ],
    })
    expect(computeOrgStats(r).strongestMonth).toEqual({ month: '2026-08', treinos: 2 })
  })

  it('empate de mês vence o mês mais antigo', () => {
    const r = rows({
      attendance: [att('a', '2026-10-05'), att('a', '2026-03-02')],
    })
    expect(computeOrgStats(r).strongestMonth).toEqual({ month: '2026-03', treinos: 1 })
  })
})

describe('computeOrgStats: horário mais cheio', () => {
  it('conta presenças por hora de início e ignora linhas sem horário', () => {
    const r = rows({
      attendance: [
        att('a', '2026-09-01', { startTime: '18:00:00' }),
        att('b', '2026-09-01', { startTime: '18:30' }),
        att('c', '2026-09-02', { startTime: '07:00' }),
        att('d', '2026-09-02', { startTime: null }),
        att('e', '2026-09-02', { startTime: null }),
        att('f', '2026-09-02', { startTime: null }),
      ],
    })
    expect(computeOrgStats(r).busiestHour).toEqual({ hour: 18, presencas: 2 })
  })

  it('empate vence a hora mais cedo', () => {
    const r = rows({
      attendance: [
        att('a', '2026-09-01', { startTime: '19:00' }),
        att('b', '2026-09-01', { startTime: '07:00' }),
      ],
    })
    expect(computeOrgStats(r).busiestHour).toEqual({ hour: 7, presencas: 1 })
  })

  it('só check-ins e presenças sem horário: nulo', () => {
    const r = rows({
      attendance: [att('a', '2026-09-01')],
      partnerCheckins: [partner('b', '2026-09-01')],
    })
    expect(computeOrgStats(r).busiestHour).toBeNull()
  })
})

describe('computeOrgStats: turma mais frequentada', () => {
  it('conta presenças por nome da turma e ignora as sem turma', () => {
    const r = rows({
      attendance: [
        att('a', '2026-09-01', { className: 'Funcional' }),
        att('b', '2026-09-01', { className: 'Beach Tennis' }),
        att('c', '2026-09-01', { className: 'Beach Tennis' }),
        att('d', '2026-09-01', { className: null }),
        att('e', '2026-09-01', { className: null }),
        att('f', '2026-09-01', { className: null }),
      ],
    })
    expect(computeOrgStats(r).topClass).toEqual({ name: 'Beach Tennis', presencas: 2 })
  })

  it('empate vence a ordem alfabética pt-BR, com acento no lugar da letra', () => {
    // Em ordem de código, "Á" viria depois de "B"; em pt-BR, "Águas" vem antes.
    const r = rows({
      attendance: [
        att('a', '2026-09-01', { className: 'Beach Tennis' }),
        att('b', '2026-09-01', { className: 'Águas' }),
      ],
    })
    expect(computeOrgStats(r).topClass).toEqual({ name: 'Águas', presencas: 1 })
  })

  it('nenhuma turma nomeada: nulo', () => {
    const r = rows({ attendance: [att('a', '2026-09-01', { className: null })] })
    expect(computeOrgStats(r).topClass).toBeNull()
  })
})

describe('computeOrgStats: alunos mais assíduos', () => {
  it('ordena por treinos decrescente, desempata por studentId e corta em 5', () => {
    // g, b, d e a empatam com 3; as vagas 3 a 5 ficam com a, b, d e o g sai.
    const r = rows({
      attendance: [
        ...treinos('g', 3),
        ...treinos('f', 1),
        ...treinos('b', 3),
        ...treinos('e', 5),
        ...treinos('d', 3),
        ...treinos('c', 4),
        ...treinos('a', 3),
      ],
    })
    const s = computeOrgStats(r)
    expect(s.activeStudents).toBe(7)
    expect(s.topStudents).toEqual([
      { studentId: 'e', treinos: 5 },
      { studentId: 'c', treinos: 4 },
      { studentId: 'a', treinos: 3 },
      { studentId: 'b', treinos: 3 },
      { studentId: 'd', treinos: 3 },
    ])
  })

  it('com menos de 5 alunos devolve todos', () => {
    const r = rows({
      attendance: treinos('x', 2),
      partnerCheckins: [partner('y', '2026-09-01')],
    })
    expect(computeOrgStats(r).topStudents).toEqual([
      { studentId: 'x', treinos: 2 },
      { studentId: 'y', treinos: 1 },
    ])
  })

  it('treinos do aluno contam dias distintos entre presença e check-ins', () => {
    const r = rows({
      attendance: [att('a', '2026-09-01', { sessionId: 's1' })],
      selfCheckins: [self('a', '2026-09-01'), self('a', '2026-09-02')],
      partnerCheckins: [partner('a', '2026-09-02')],
    })
    expect(computeOrgStats(r).topStudents).toEqual([{ studentId: 'a', treinos: 2 }])
  })
})
