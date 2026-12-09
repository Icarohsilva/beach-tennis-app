// lib/retrospectiva/stats.ts
// Estatísticas da Retrospectiva: as de UM aluno (`computeStudentStats`) e as da arena
// inteira, para o dono (`computeOrgStats`). Puro, sem I/O: recebe as linhas já lidas e
// filtradas (RetroRows) e devolve só números e datas.
//
// Datas são strings `YYYY-MM-DD`. Todo cálculo de calendário (dia da semana,
// semana) usa aritmética UTC sobre a string: `new Date('2026-09-01')` e
// `getDay()` no fuso local deslocariam o dia em quem roda em Brasília.

import type { RetroRows } from './types'

export interface StudentStats {
  /** Linhas de presença (chamada do professor) do aluno. */
  presencas: number
  /** Check-ins do app + de parceiro, um por linha (eventos, não dias). */
  checkins: number
  /** Dias DISTINTOS com presença, check-in do app ou de parceiro. */
  treinos: number
  /** Menor dia de treino, ou null. */
  firstTrainingDate: string | null
  /** weekday: 0 = domingo ... 6 = sábado; days: dias de treino naquele dia da semana. */
  favoriteWeekday: { weekday: number; days: number } | null
  /** Hora de início mais frequente nas presenças que têm horário. */
  favoriteHour: { hour: number; count: number } | null
  /** Mês (`YYYY-MM`) com mais dias de treino. */
  strongestMonth: { month: string; treinos: number } | null
  /** Maior número de semanas (segunda a domingo) seguidas com algum treino. */
  longestStreakWeeks: number
}

const MS_PER_DAY = 86_400_000

/** Dias desde 1970-01-01 (UTC) de uma data `YYYY-MM-DD`. */
function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY)
}

/** 0 = domingo ... 6 = sábado, pela data em UTC (nunca pelo fuso local). */
function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/**
 * Número da semana (começando na segunda) em que a data cai. 1970-01-01 foi
 * quinta (dia 0), então a segunda dessa semana é o dia -3: somar 3 alinha os
 * blocos de 7 dias à segunda-feira.
 */
function mondayWeekIndex(date: string): number {
  return Math.floor((dayNumber(date) + 3) / 7)
}

/**
 * Maior sequência de semanas seguidas com pelo menos uma data. A semana começa
 * na segunda: domingo e a segunda seguinte são semanas vizinhas. Aceita datas
 * repetidas e fora de ordem; duas datas na mesma semana contam uma só.
 */
export function longestWeekStreak(dates: string[]): number {
  const weeks = Array.from(new Set(dates.map(mondayWeekIndex))).sort((a, b) => a - b)
  let best = 0
  let run = 0
  let prev: number | null = null
  for (const w of weeks) {
    run = prev !== null && w === prev + 1 ? run + 1 : 1
    if (run > best) best = run
    prev = w
  }
  return best
}

/** Posição do dia da semana na ordem segunda a domingo (domingo é o último). */
function mondayFirstOrder(weekday: number): number {
  return (weekday + 6) % 7
}

/**
 * Chave com mais ocorrências; no empate vence a de menor `rank`. Devolve null
 * para um mapa vazio.
 */
function topKey<K>(
  counts: Map<K, number>,
  rank: (key: K) => number,
): { key: K; count: number } | null {
  let best: { key: K; count: number } | null = null
  counts.forEach((count, key) => {
    if (
      best === null ||
      count > best.count ||
      (count === best.count && rank(key) < rank(best.key))
    ) {
      best = { key, count }
    }
  })
  return best
}

function increment<K>(map: Map<K, number>, key: K): void {
  map.set(key, (map.get(key) ?? 0) + 1)
}

/**
 * Dias DISTINTOS (ordenados) com presença, check-in do app ou de parceiro nas
 * linhas recebidas. Trata todas as linhas como de uma pessoa só: quem chama
 * filtra por aluno antes. Treino é o DIA: duas aulas no mesmo dia, ou um
 * check-in mais uma presença, contam uma vez só.
 */
function trainingDaysOf(rows: RetroRows): string[] {
  return Array.from(
    new Set([
      ...rows.attendance.map((r) => r.date),
      ...rows.selfCheckins.map((r) => r.date),
      ...rows.partnerCheckins.map((r) => r.date),
    ]),
  ).sort()
}

/** Ordem cronológica de um mês `YYYY-MM`: o mais antigo vence o empate. */
function monthRank(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7))
}

export function computeStudentStats(rows: RetroRows, studentId: string): StudentStats {
  const attendance = rows.attendance.filter((r) => r.studentId === studentId)
  const selfCheckins = rows.selfCheckins.filter((r) => r.studentId === studentId)
  const partnerCheckins = rows.partnerCheckins.filter((r) => r.studentId === studentId)

  const trainingDays = trainingDaysOf({ attendance, selfCheckins, partnerCheckins })

  const weekdayCounts = new Map<number, number>()
  const monthCounts = new Map<string, number>()
  for (const day of trainingDays) {
    increment(weekdayCounts, weekdayOf(day))
    increment(monthCounts, day.slice(0, 7))
  }

  // Hora favorita vem das presenças com horário: check-in de parceiro não tem aula.
  const hourCounts = new Map<number, number>()
  for (const r of attendance) {
    if (r.startTime === null) continue
    increment(hourCounts, parseInt(r.startTime.slice(0, 2), 10))
  }

  const weekday = topKey(weekdayCounts, mondayFirstOrder)
  const hour = topKey(hourCounts, (h) => h)
  const month = topKey(monthCounts, monthRank)

  return {
    presencas: attendance.length,
    checkins: selfCheckins.length + partnerCheckins.length,
    treinos: trainingDays.length,
    firstTrainingDate: trainingDays.length > 0 ? trainingDays[0] : null,
    favoriteWeekday: weekday ? { weekday: weekday.key, days: weekday.count } : null,
    favoriteHour: hour ? { hour: hour.key, count: hour.count } : null,
    strongestMonth: month ? { month: month.key, treinos: month.count } : null,
    longestStreakWeeks: longestWeekStreak(trainingDays),
  }
}

// ---------------------------------------------------------------------------
// Estatísticas da ARENA (visão do dono)
// ---------------------------------------------------------------------------

export interface OrgStats {
  /** Linhas de presença (chamada do professor) de todos os alunos. */
  presencas: number
  /** Check-ins do app + de parceiro de todos os alunos, um por linha (eventos). */
  checkins: number
  /** Soma dos treinos de cada aluno: aluno-dia, então dois alunos no mesmo dia contam dois. */
  treinos: number
  /** Alunos DISTINTOS com alguma presença, check-in do app ou de parceiro. */
  activeStudents: number
  /** Aulas (sessões) DISTINTAS com pelo menos uma presença. Check-in não tem aula. */
  sessionsHeld: number
  /** Mês (`YYYY-MM`) com mais aluno-dias de treino. */
  strongestMonth: { month: string; treinos: number } | null
  /** weekday: 0 = domingo ... 6 = sábado; treinos: aluno-dias naquele dia da semana. */
  busiestWeekday: { weekday: number; treinos: number } | null
  /** Hora de início com mais presenças (só presenças com horário). */
  busiestHour: { hour: number; presencas: number } | null
  /** Turma com mais presenças (presença sem turma não conta). */
  topClass: { name: string; presencas: number } | null
  /** Até 5 alunos com mais treinos: treinos desc, empate por studentId. */
  topStudents: { studentId: string; treinos: number }[]
}

const TOP_STUDENTS_LIMIT = 5

/** Separa as linhas por aluno numa passada só, para não varrer tudo uma vez por aluno. */
function groupByStudent(rows: RetroRows): Map<string, RetroRows> {
  const groups = new Map<string, RetroRows>()
  const groupOf = (studentId: string): RetroRows => {
    let group = groups.get(studentId)
    if (!group) {
      group = { attendance: [], selfCheckins: [], partnerCheckins: [] }
      groups.set(studentId, group)
    }
    return group
  }
  for (const r of rows.attendance) groupOf(r.studentId).attendance.push(r)
  for (const r of rows.selfCheckins) groupOf(r.studentId).selfCheckins.push(r)
  for (const r of rows.partnerCheckins) groupOf(r.studentId).partnerCheckins.push(r)
  return groups
}

/** Comparação por código, de propósito fora do locale: o desempate tem de ser igual em qualquer máquina. */
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function computeOrgStats(rows: RetroRows): OrgStats {
  const groups = groupByStudent(rows)

  // Os histogramas por dia da semana e por mês contam ALUNO-DIA, então saem dos
  // dias de treino de cada aluno, e não das linhas cruas.
  const weekdayCounts = new Map<number, number>()
  const monthCounts = new Map<string, number>()
  const students: { studentId: string; treinos: number }[] = []
  let treinos = 0
  groups.forEach((group, studentId) => {
    const own = computeStudentStats(group, studentId).treinos
    treinos += own
    students.push({ studentId, treinos: own })
    for (const day of trainingDaysOf(group)) {
      increment(weekdayCounts, weekdayOf(day))
      increment(monthCounts, day.slice(0, 7))
    }
  })

  const hourCounts = new Map<number, number>()
  const classCounts = new Map<string, number>()
  for (const r of rows.attendance) {
    if (r.startTime !== null) increment(hourCounts, parseInt(r.startTime.slice(0, 2), 10))
    if (r.className !== null) increment(classCounts, r.className)
  }

  // topKey desempata por um número: a posição na ordem alfabética pt-BR faz
  // esse papel para o nome da turma ("Águas" antes de "Beach").
  const classOrder = Array.from(classCounts.keys()).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const classRank = new Map(classOrder.map((name, i) => [name, i]))

  const weekday = topKey(weekdayCounts, mondayFirstOrder)
  const month = topKey(monthCounts, monthRank)
  const hour = topKey(hourCounts, (h) => h)
  const turma = topKey(classCounts, (name) => classRank.get(name) ?? 0)

  const topStudents = students
    .filter((s) => s.treinos >= 1)
    .sort((a, b) => b.treinos - a.treinos || compareIds(a.studentId, b.studentId))
    .slice(0, TOP_STUDENTS_LIMIT)

  return {
    presencas: rows.attendance.length,
    checkins: rows.selfCheckins.length + rows.partnerCheckins.length,
    treinos,
    activeStudents: groups.size,
    sessionsHeld: new Set(rows.attendance.map((r) => r.sessionId)).size,
    strongestMonth: month ? { month: month.key, treinos: month.count } : null,
    busiestWeekday: weekday ? { weekday: weekday.key, treinos: weekday.count } : null,
    busiestHour: hour ? { hour: hour.key, presencas: hour.count } : null,
    topClass: turma ? { name: turma.key, presencas: turma.count } : null,
    topStudents,
  }
}
