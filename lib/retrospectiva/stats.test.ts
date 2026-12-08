import { describe, expect, it } from 'vitest'
import { computeStudentStats, longestWeekStreak } from './stats'
import type { AttendanceRow, PartnerCheckinRow, RetroRows, SelfCheckinRow } from './types'

const A = 'a'
const B = 'b'

function att(
  date: string,
  opts: Partial<Omit<AttendanceRow, 'date'>> = {},
): AttendanceRow {
  return {
    studentId: A,
    sessionId: `s-${date}-${opts.startTime ?? 'x'}`,
    date,
    startTime: null,
    className: null,
    ...opts,
  }
}

function self(date: string, studentId = A): SelfCheckinRow {
  return { studentId, date }
}

function partner(date: string, studentId = A): PartnerCheckinRow {
  return { studentId, date }
}

function rows(parts: Partial<RetroRows> = {}): RetroRows {
  return { attendance: [], selfCheckins: [], partnerCheckins: [], ...parts }
}

describe('computeStudentStats: contagens', () => {
  it('conta só as presenças do professor, um treino por dia', () => {
    const r = rows({
      attendance: [att('2026-09-01'), att('2026-09-02'), att('2026-09-03')],
    })
    const s = computeStudentStats(r, A)
    expect(s.presencas).toBe(3)
    expect(s.checkins).toBe(0)
    expect(s.treinos).toBe(3)
  })

  it('aluno de Wellhub sem aula: check-ins viram treinos e a hora favorita fica nula', () => {
    const r = rows({
      partnerCheckins: [partner('2026-09-01'), partner('2026-09-03'), partner('2026-09-08')],
    })
    const s = computeStudentStats(r, A)
    expect(s.presencas).toBe(0)
    expect(s.checkins).toBe(3)
    expect(s.treinos).toBe(3)
    expect(s.favoriteHour).toBeNull()
  })

  it('duas aulas, um check-in do app e um de parceiro no mesmo dia contam UM treino', () => {
    const r = rows({
      attendance: [
        att('2026-09-01', { startTime: '19:00:00' }),
        att('2026-09-01', { startTime: '20:00:00' }),
      ],
      selfCheckins: [self('2026-09-01')],
      partnerCheckins: [partner('2026-09-01')],
    })
    const s = computeStudentStats(r, A)
    expect(s.presencas).toBe(2)
    expect(s.checkins).toBe(2)
    expect(s.treinos).toBe(1)
  })

  it('ignora as linhas de outros alunos', () => {
    const r = rows({
      attendance: [
        att('2026-09-01'),
        att('2026-09-02', { studentId: B }),
        att('2026-09-03', { studentId: B }),
      ],
      selfCheckins: [self('2026-09-04', B)],
      partnerCheckins: [partner('2026-09-05', B)],
    })
    const s = computeStudentStats(r, A)
    expect(s.presencas).toBe(1)
    expect(s.checkins).toBe(0)
    expect(s.treinos).toBe(1)
    expect(s.firstTrainingDate).toBe('2026-09-01')
  })
})

describe('computeStudentStats: primeiro treino', () => {
  it('firstTrainingDate é a menor data entre as três fontes', () => {
    const r = rows({
      attendance: [att('2026-09-10')],
      selfCheckins: [self('2026-09-05')],
      partnerCheckins: [partner('2026-08-20')],
    })
    expect(computeStudentStats(r, A).firstTrainingDate).toBe('2026-08-20')
  })

  it('sem linhas, tudo zera e os opcionais ficam nulos', () => {
    expect(computeStudentStats(rows(), A)).toEqual({
      presencas: 0,
      checkins: 0,
      treinos: 0,
      firstTrainingDate: null,
      favoriteWeekday: null,
      favoriteHour: null,
      strongestMonth: null,
      longestStreakWeeks: 0,
    })
  })
})

describe('computeStudentStats: dia da semana favorito', () => {
  it('quartas 02/09 e 09/09 e quinta 03/09 dão quarta com 2 dias', () => {
    const r = rows({
      attendance: [att('2026-09-02'), att('2026-09-09'), att('2026-09-03')],
    })
    expect(computeStudentStats(r, A).favoriteWeekday).toEqual({ weekday: 3, days: 2 })
  })

  it('empate entre sábado e domingo vence o sábado (segunda primeiro, domingo por último)', () => {
    const r = rows({ attendance: [att('2026-09-05'), att('2026-09-06')] })
    expect(computeStudentStats(r, A).favoriteWeekday).toEqual({ weekday: 6, days: 1 })
  })

  it('empate entre domingo e segunda vence a segunda', () => {
    const r = rows({ attendance: [att('2026-09-06'), att('2026-09-07')] })
    expect(computeStudentStats(r, A).favoriteWeekday).toEqual({ weekday: 1, days: 1 })
  })

  it('conta dias distintos, não linhas: duas aulas no mesmo dia pesam uma vez', () => {
    const r = rows({
      attendance: [
        att('2026-09-01', { startTime: '18:00:00' }),
        att('2026-09-01', { startTime: '19:00:00' }),
        att('2026-09-01', { startTime: '20:00:00' }),
        att('2026-09-02'),
        att('2026-09-09'),
      ],
    })
    expect(computeStudentStats(r, A).favoriteWeekday).toEqual({ weekday: 3, days: 2 })
  })

  it('check-ins de parceiro também entram no dia favorito', () => {
    const r = rows({
      partnerCheckins: [partner('2026-09-02'), partner('2026-09-09')],
      selfCheckins: [self('2026-09-03')],
    })
    expect(computeStudentStats(r, A).favoriteWeekday).toEqual({ weekday: 3, days: 2 })
  })
})

describe('computeStudentStats: hora favorita', () => {
  it('19:00:00, 19:30:00 e 07:00:00 dão 19h com 2 aulas', () => {
    const r = rows({
      attendance: [
        att('2026-09-01', { startTime: '19:00:00' }),
        att('2026-09-02', { startTime: '19:30:00' }),
        att('2026-09-03', { startTime: '07:00:00' }),
      ],
    })
    expect(computeStudentStats(r, A).favoriteHour).toEqual({ hour: 19, count: 2 })
  })

  it('empate entre 07h e 19h vence a hora menor', () => {
    const r = rows({
      attendance: [
        att('2026-09-01', { startTime: '19:00:00' }),
        att('2026-09-02', { startTime: '07:00:00' }),
      ],
    })
    expect(computeStudentStats(r, A).favoriteHour).toEqual({ hour: 7, count: 1 })
  })

  it('presença sem horário não entra na conta', () => {
    const r = rows({
      attendance: [
        att('2026-09-01'),
        att('2026-09-02'),
        att('2026-09-03', { startTime: '18:00' }),
      ],
    })
    expect(computeStudentStats(r, A).favoriteHour).toEqual({ hour: 18, count: 1 })
  })

  it('só olha as presenças do próprio aluno', () => {
    const r = rows({
      attendance: [
        att('2026-09-01', { startTime: '06:00:00' }),
        att('2026-09-02', { startTime: '20:00:00', studentId: B }),
        att('2026-09-03', { startTime: '20:00:00', studentId: B }),
      ],
    })
    expect(computeStudentStats(r, A).favoriteHour).toEqual({ hour: 6, count: 1 })
  })
})

describe('computeStudentStats: mês mais forte', () => {
  it('3 treinos em setembro e 2 em outubro dão setembro', () => {
    const r = rows({
      attendance: [
        att('2026-09-01'),
        att('2026-09-02'),
        att('2026-09-03'),
        att('2026-10-01'),
        att('2026-10-02'),
      ],
    })
    expect(computeStudentStats(r, A).strongestMonth).toEqual({ month: '2026-09', treinos: 3 })
  })

  it('empate vence o mês anterior', () => {
    const r = rows({
      attendance: [att('2026-10-01'), att('2026-10-02'), att('2026-09-01'), att('2026-09-02')],
    })
    expect(computeStudentStats(r, A).strongestMonth).toEqual({ month: '2026-09', treinos: 2 })
  })

  it('conta dias de treino, não linhas', () => {
    const r = rows({
      attendance: [
        att('2026-09-01', { startTime: '18:00:00' }),
        att('2026-09-01', { startTime: '19:00:00' }),
        att('2026-09-01', { startTime: '20:00:00' }),
        att('2026-10-01'),
        att('2026-10-02'),
      ],
    })
    expect(computeStudentStats(r, A).strongestMonth).toEqual({ month: '2026-10', treinos: 2 })
  })
})

describe('computeStudentStats: sequência', () => {
  it('longestStreakWeeks usa os dias de treino distintos de todas as fontes', () => {
    const r = rows({
      attendance: [att('2026-09-01')],
      selfCheckins: [self('2026-09-08')],
      partnerCheckins: [partner('2026-09-15')],
    })
    expect(computeStudentStats(r, A).longestStreakWeeks).toBe(3)
  })
})

describe('longestWeekStreak', () => {
  it('três semanas seguidas e uma solta dão 3', () => {
    expect(longestWeekStreak(['2026-09-01', '2026-09-08', '2026-09-15', '2026-09-30'])).toBe(3)
  })

  it('duas datas na mesma semana contam uma só', () => {
    expect(longestWeekStreak(['2026-09-01', '2026-09-02'])).toBe(1)
  })

  it('a semana começa na segunda: domingo e a segunda seguinte são semanas vizinhas', () => {
    expect(longestWeekStreak(['2026-09-06', '2026-09-07'])).toBe(2)
  })

  it('lista vazia dá 0', () => {
    expect(longestWeekStreak([])).toBe(0)
  })

  it('aceita datas fora de ordem e repetidas', () => {
    expect(
      longestWeekStreak(['2026-09-15', '2026-09-01', '2026-09-08', '2026-09-08', '2026-09-01']),
    ).toBe(3)
  })

  it('devolve a maior sequência, não a primeira nem a última', () => {
    expect(
      longestWeekStreak([
        '2026-09-01',
        '2026-09-08',
        '2026-09-29',
        '2026-10-06',
        '2026-10-13',
        '2026-10-20',
        '2026-11-10',
      ]),
    ).toBe(4)
  })

  it('a sequência atravessa a virada de mês e de ano', () => {
    expect(longestWeekStreak(['2026-12-28', '2027-01-04', '2027-01-11'])).toBe(3)
  })
})
