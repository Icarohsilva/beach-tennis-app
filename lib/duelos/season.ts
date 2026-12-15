// lib/duelos/season.ts
// A temporada dos Duelos é o trimestre civil (jan–mar, abr–jun, jul–set, out–dez) em horário de
// Brasília. Pura, sem I/O. É o espelho TS de `v_qstart := date_trunc('quarter', v_day)` em
// `duel_confirm_result` (supabase/migrations/20261215120300_duelos_result_rpcs.sql), que é quem
// escolhe de fato a temporada de cada ponto: este módulo só deixa a tela e as consultas falarem do
// mesmo trimestre que o banco usou.
import { brtToday } from '@/lib/utils/gridSchedule'

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Primeiro e último dia (YYYY-MM-DD) do trimestre civil de `ref`, em horário de Brasília.
 *
 * Passa por `brtToday` (e não por `ref.getMonth()`) pelo mesmo motivo de `monthBounds` em
 * `features/liga/season.ts`: a Vercel roda em UTC, então nas últimas 3h do trimestre em BRT
 * (21h–meia-noite) o relógio UTC já virou o seguinte. 23:30 BRT de 31/03 é 02:30 UTC de 01/04 e
 * continua no 1º trimestre; um ponto confirmado nesse minuto cairia na temporada errada.
 */
export function quarterBounds(ref: Date): { startsOn: string; endsOn: string } {
  const [yStr, mStr] = brtToday(ref).split('-')
  const y = Number(yStr)
  const m = Number(mStr) // 1-12
  const firstMonth = Math.floor((m - 1) / 3) * 3 + 1 // 1, 4, 7 ou 10
  const lastMonth = firstMonth + 2 // 3, 6, 9 ou 12
  // Date.UTC(y, lastMonth, 0) = dia 0 do mês seguinte = último dia de `lastMonth`. Aritmética em
  // UTC, sem depender do fuso do processo Node. Dezembro (12) vira janeiro do ano seguinte sem
  // quebrar: o Date resolve o estouro do mês.
  const lastDay = new Date(Date.UTC(y, lastMonth, 0)).getUTCDate()
  return {
    startsOn: `${y}-${pad(firstMonth)}-01`,
    endsOn: `${y}-${pad(lastMonth)}-${pad(lastDay)}`,
  }
}
