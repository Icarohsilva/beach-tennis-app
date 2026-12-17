// lib/duelos/points.ts
// Quanto vale cada duelo, para a tela "Como pontua". Pura, sem I/O.
//
// A FONTE DA VERDADE É O SQL: quem calcula e grava os pontos é a RPC `duel_confirm_result`
// (supabase/migrations/20261215120300_duelos_result_rpcs.sql), porque o teto por par e o bônus
// dependem de ler e escrever de forma atômica. Estas constantes só ESPELHAM os números dela para a
// tela não prometer outra coisa; `points.test.ts` lê a migração e falha se os dois divergirem. Mudou
// um valor aqui? Mude na RPC (numa migração nova) e no teste, ou a tela mente.
import { DUEL_LIMITS } from './rules'

export const DUEL_POINTS = {
  /** Vitória: cada jogador do lado vencedor recebe o valor inteiro (dupla não divide). */
  win: 12,
  /** Derrota: cada jogador do lado perdedor recebe o valor inteiro. */
  loss: 3,
  /** Bônus somado à vitória sobre lado com média de pontos maior na temporada (esporte × formato). */
  upsetBonus: 4,
} as const

/**
 * As regras de pontuação em linhas curtas, uma por frase, para a tela "Como pontua". Os números
 * saem de `DUEL_POINTS` e `DUEL_LIMITS`, nunca digitados à mão, para a tela acompanhar o código.
 * Devolve uma lista nova a cada chamada.
 */
export function duelRulesText(): string[] {
  const { win, loss, upsetBonus } = DUEL_POINTS
  const { pairMonthlyCap, confirmTtlHours, championMinDuels } = DUEL_LIMITS
  return [
    `Vitória vale ${win} pontos e derrota vale ${loss} pontos, para cada jogador do lado.`,
    `Quem vence um lado com média de pontos maior na temporada ganha +${upsetBonus} de bônus.`,
    'Em dupla e mista ninguém divide: cada jogador do lado recebe o valor inteiro.',
    'Amistoso não pontua, mas entra no seu retrospecto.',
    `Do ${pairMonthlyCap + 1}º duelo valendo contra a mesma pessoa no mês, o duelo conta no retrospecto mas não soma pontos.`,
    `O adversário tem ${confirmTtlHours}h para confirmar o placar. Sem confirmação o duelo expira e não pontua; se ele contestar, o duelo é anulado, sem pontos.`,
    `A temporada é trimestral, e os pontos vão para a do dia em que o placar é confirmado. Para ser campeão são precisos ${championMinDuels} duelos valendo confirmados.`,
  ]
}
