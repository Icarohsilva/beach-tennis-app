// lib/retrospectiva/stats.ts
// Estatísticas da Retrospectiva de UM aluno. Puro, sem I/O: recebe as linhas já
// lidas e filtradas (RetroRows) e devolve só números e datas.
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

export function computeStudentStats(rows: RetroRows, studentId: string): StudentStats {
  const attendance = rows.attendance.filter((r) => r.studentId === studentId)
  const selfCheckins = rows.selfCheckins.filter((r) => r.studentId === studentId)
  const partnerCheckins = rows.partnerCheckins.filter((r) => r.studentId === studentId)

  // Treino é o DIA: duas aulas no mesmo dia, ou um check-in mais uma presença,
  // contam uma vez só.
  const trainingDays = Array.from(
    new Set([
      ...attendance.map((r) => r.date),
      ...selfCheckins.map((r) => r.date),
      ...partnerCheckins.map((r) => r.date),
    ]),
  ).sort()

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
  // Mês mais antigo primeiro: `YYYY-MM` vira um número crescente no tempo.
  const month = topKey(monthCounts, (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)))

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
