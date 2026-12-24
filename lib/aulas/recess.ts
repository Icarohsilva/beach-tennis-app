// lib/aulas/recess.ts
// Recesso da arena (férias coletivas): regra pura. A gravação e o cancelamento das
// aulas estão em features/aulas/recessActions.ts; aqui só o que dá para testar sem banco.
//
// Um recesso é um período fechado [início, fim]. Ele se desdobra em um feriado por dia
// (org_holidays.recess_id), e é por isso que a geração da grade, a agenda do aluno e o
// aluguel de quadra já o respeitam sem código novo.

import { addDaysStr } from '@/lib/utils/gridSchedule'
import { sessionStartIso } from '@/lib/utils/sessionTime'

/** Nome do recesso: "Férias de verão", "Recesso de fim de ano". */
export const MAX_RECESS_NAME = 60
/** Maior período aceito. Espelha o check `org_recesses_max_days` do banco (119 dias de diferença). */
export const MAX_RECESS_DAYS = 120

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export interface RecessInput {
  name: string
  start: string
  end: string
}

export type RecessCheck =
  | { ok: true; name: string; days: number }
  | { ok: false; error: string }

function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}

/** Dias corridos do período, contando o primeiro e o último. */
export function recessDayCount(start: string, end: string): number {
  const [y0, m0, d0] = start.split('-').map(Number)
  const [y1, m1, d1] = end.split('-').map(Number)
  const ms = Date.UTC(y1, m1 - 1, d1) - Date.UTC(y0, m0 - 1, d0)
  return Math.round(ms / 86_400_000) + 1
}

/** Todas as datas do período, em ordem. */
export function recessDates(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end; d = addDaysStr(d, 1)) out.push(d)
  return out
}

/**
 * Valida o que o admin digitou. `today` é o dia de hoje em BRT.
 *
 * Não aceita começar num dia que já passou: o que já aconteceu não se desfaz (e
 * cancelar aula de ontem devolveria crédito de aula que o aluno teve).
 */
export function validateRecess(input: RecessInput, today: string): RecessCheck {
  const name = input.name.trim().replace(/\s+/g, ' ')
  if (!name) return { ok: false, error: 'Dê um nome ao recesso (ex.: Férias de verão).' }
  if (name.length > MAX_RECESS_NAME) {
    return { ok: false, error: `Nome com no máximo ${MAX_RECESS_NAME} caracteres.` }
  }
  if (!isRealDate(input.start) || !isRealDate(input.end)) {
    return { ok: false, error: 'Informe o primeiro e o último dia do recesso.' }
  }
  if (input.end < input.start) {
    return { ok: false, error: 'O último dia não pode ser antes do primeiro.' }
  }
  if (input.start < today) {
    return { ok: false, error: 'O recesso não pode começar num dia que já passou.' }
  }
  const days = recessDayCount(input.start, input.end)
  if (days > MAX_RECESS_DAYS) {
    return { ok: false, error: `O recesso pode ter no máximo ${MAX_RECESS_DAYS} dias. Para um período maior, marque em partes.` }
  }
  return { ok: true, name, days }
}

/** Dois períodos fechados se tocam? */
export function recessesOverlap(
  a: { start: string; end: string },
  b: { start: string; end: string },
): boolean {
  return a.start <= b.end && b.start <= a.end
}

/**
 * A aula já começou? Só importa no primeiro dia do recesso quando ele é hoje: a aula
 * das 7h que já aconteceu não se cancela às 10h (devolveria crédito de aula dada).
 */
export function sessionAlreadyStarted(
  sessionDate: string,
  startTime: string,
  now: Date,
): boolean {
  return new Date(sessionStartIso(sessionDate, startTime.slice(0, 5))).getTime() <= now.getTime()
}

/** "22/12/2026 a 05/01/2027", ou "26/12/2026" para um dia só. */
export function recessPeriodLabel(start: string, end: string): string {
  const br = (d: string) => d.split('-').reverse().join('/')
  return start === end ? br(start) : `${br(start)} a ${br(end)}`
}

/** O texto único que cada aluno afetado recebe (uma notificação, não uma por aula). */
export function recessNotice(name: string, start: string, end: string): { title: string; body: string } {
  return {
    title: 'Recesso da arena',
    body:
      `A arena entra em recesso (${name}) de ${recessPeriodLabel(start, end)}. ` +
      'As aulas desse período foram canceladas, você não levou falta: quem usou crédito recebeu de volta, ' +
      'e as aulas não contam na cota do plano. As aulas voltam depois do recesso.',
  }
}
