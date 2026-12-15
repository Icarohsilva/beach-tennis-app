// lib/aluguel/nextSlot.ts
// Horário inicial sugerido para "Novo aluguel" no botão do topo da agenda. Puro.
import { toHHMM, toMinutes } from '@/lib/espacos/agendaDrag'

/**
 * Hoje: a próxima hora cheia depois de agora; outro dia: a abertura da grade. Sempre dentro
 * da faixa visível (começo e último passo de 30 min antes do fecho).
 */
export function nextFullHour(i: { date: string; today: string; nowMinutes: number; range: [string, string] }): string {
  const lo = toMinutes(i.range[0])
  const hi = Math.max(lo, toMinutes(i.range[1]) - 30)
  const want = i.date === i.today ? (Math.floor(i.nowMinutes / 60) + 1) * 60 : lo
  return toHHMM(Math.min(Math.max(want, lo), hi))
}
