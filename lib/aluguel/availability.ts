// Horários livres do aluguel de quadra. Puro: sem I/O e sem depender do fuso da máquina
// (a arena é BRT; o servidor roda em UTC).
import type { OpeningHours } from '@/types'
import { dayHours } from '@/lib/espacos/openingHours'
import { toHHMM, toMinutes } from '@/lib/espacos/agendaDrag'
import { addDaysStr, brtToday } from '@/lib/utils/gridSchedule'
import { rentalBaseCents, type PriceBand } from './pricing'

const BRT_OFFSET_MS = 3 * 60 * 60 * 1000
const DAY_END = 1440

/**
 * Janela em que o espaço aceita aluguel naquele dia da semana (0 = domingo).
 * `'any'`: o espaço não cadastrou horário em dia nenhum, então só as faixas de preço
 * decidem. Vale para `{}` e também para os sete dias `null` (espaço da fase 1 salvo assim):
 * sem nenhuma janela cadastrada não há o que respeitar, e tratar como "fechado" zeraria os
 * horários sem a arena ter pedido. Com pelo menos um dia cadastrado, dia sem horário é
 * fechado (`null`).
 */
export function rentalWindow(opening: OpeningHours, dayOfWeek: number): [string, string] | 'any' | null {
  if (Object.values(opening ?? {}).every((v) => v == null)) return 'any'
  return dayHours(opening, dayOfWeek)
}

export interface FreeStartsInput {
  date: string
  durationMin: number
  stepMin: 30 | 60
  opening: OpeningHours
  bands: PriceBand[]
  busy: Array<{ start: string; end: string }>
  notBefore: string | null
}

/**
 * Inícios possíveis do dia: de 00:00 em diante, a cada `stepMin`, que cabem na janela,
 * têm preço em todas as fatias, não sobrepõem ocupação ([) — encostar vale) e terminam
 * até 24:00. Com `notBefore`, só o que começa DEPOIS dele (nunca o que já passou).
 */
export function freeStarts(i: FreeStartsInput): string[] {
  const dow = new Date(`${i.date}T12:00:00Z`).getUTCDay()
  const win = rentalWindow(i.opening, dow)
  if (win === null) return []
  const [from, to] = win === 'any' ? [0, DAY_END] : [toMinutes(win[0]), toMinutes(win[1])]
  const busy = i.busy.map((b) => ({ s: toMinutes(b.start), e: toMinutes(b.end) }))
  const after = i.notBefore === null ? -1 : toMinutes(i.notBefore)

  const out: string[] = []
  for (let s = 0; s + i.durationMin <= DAY_END; s += i.stepMin) {
    const e = s + i.durationMin
    if (s < from || e > to || s <= after) continue
    if (busy.some((b) => s < b.e && b.s < e)) continue
    const start = toHHMM(s)
    if (rentalBaseCents(i.bands, i.date, start, i.durationMin) === null) continue
    out.push(start)
  }
  return out
}

/** Data passada (BRT) -> 'past'; hoje -> HH:MM de agora em BRT; futuro -> null. */
export function notBeforeFor(date: string, now: Date): string | null | 'past' {
  const today = brtToday(now)
  if (date < today) return 'past'
  if (date > today) return null
  const b = new Date(now.getTime() - BRT_OFFSET_MS)
  return toHHMM(b.getUTCHours() * 60 + b.getUTCMinutes())
}

/** De hoje (BRT) até hoje + `horizonDays`, inclusive. */
export function withinHorizon(date: string, now: Date, horizonDays: number): boolean {
  const today = brtToday(now)
  return date >= today && date <= addDaysStr(today, horizonDays)
}
