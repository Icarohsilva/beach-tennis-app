// lib/retrospectiva/format.ts
// Rótulos em pt-BR da Retrospectiva. Puro, sem I/O.
//
// Tabelas próprias em vez de date-fns/Intl: a saída precisa ser idêntica no
// servidor, no navegador e no gerador de PNG (next/og), sem depender do ICU da
// máquina, e o texto vai impresso na imagem que o aluno compartilha.

import type { RetroWindow } from './period'

/** Nome do dia por extenso, indexado como `Date.getDay()` (0 = domingo). */
export const WEEKDAY_NAMES: readonly string[] = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
]

const MONTH_NAMES: readonly string[] = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

const MONTH_ABBR: readonly string[] = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
]

/** "2026-07-22" → "22 jul" (dia sem zero à esquerda, mês abreviado). */
function shortDate(ymd: string): string {
  const [, month, day] = ymd.split('-')
  return `${Number(day)} ${MONTH_ABBR[Number(month) - 1]}`
}

/** "22 jul a 8 dez": o período que a Retrospectiva cobre, em uma linha. */
export function formatWindowLabel(w: RetroWindow): string {
  return `${shortDate(w.from)} a ${shortDate(w.to)}`
}

/** "2026-09" (ou uma data completa) → "setembro". */
export function monthName(ym: string): string {
  return MONTH_NAMES[Number(ym.split('-')[1]) - 1]
}

/** 19 → "19h", 7 → "7h" (sem zero à esquerda). */
export function hourLabel(hour: number): string {
  return `${hour}h`
}

/** Inteiro em pt-BR: milhar com ponto (1234 → "1.234"). */
export function formatInt(n: number): string {
  const rounded = Math.round(n)
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return rounded < 0 ? `-${digits}` : digits
}
