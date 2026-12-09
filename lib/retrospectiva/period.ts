// lib/retrospectiva/period.ts
// Janela, constantes e regra de entrada da Retrospectiva 2026. Puro, sem I/O.
//
// Datas são strings `YYYY-MM-DD` e se comparam como texto: nesse formato a ordem
// lexicográfica é a cronológica, e fugir de `Date` evita deslocamento de fuso
// (um "dia" que cai no dia anterior às 21h de Brasília).

import { ATTENDANCE_TRACKING_START } from '@/lib/utils/attendanceReport'

/**
 * Primeiro dia que entra na Retrospectiva. É a MESMA constante do rastreio de
 * frequência (não uma cópia do literal): antes dela a presença não era
 * registrada, então qualquer número contado dali para trás seria chute.
 */
export const RETRO_WINDOW_START = ATTENDANCE_TRACKING_START

/** Último dia contado: a Retrospectiva é do ano de 2026, mesmo vista em 2027. */
export const RETRO_YEAR_END = '2026-12-31'

/** Último dia em que a porta de entrada (card/aviso) aparece para o aluno. */
export const ENTRY_UNTIL = '2027-01-31'

/** Treinos mínimos para o aluno ter uma Retrospectiva que valha mostrar. */
export const MIN_TREINOS = 3

/** Semanas seguidas mínimas para a sequência virar destaque. */
export const MIN_STREAK_WEEKS = 2

export interface RetroWindow {
  /** YYYY-MM-DD, inclusivo */
  from: string
  /** YYYY-MM-DD, inclusivo */
  to: string
}

/**
 * Janela contada para quem olha a Retrospectiva em `today`: do início do
 * rastreio até hoje, travada no fim do ano (em janeiro a janela não cresce).
 *
 * Antes do início do rastreio devolve a janela de um dia só (`from === to`):
 * `{ from: início, to: today }` ficaria invertida (to < from).
 */
export function retroWindow(today: string): RetroWindow {
  const to = today < RETRO_YEAR_END ? today : RETRO_YEAR_END
  return {
    from: RETRO_WINDOW_START,
    to: to < RETRO_WINDOW_START ? RETRO_WINDOW_START : to,
  }
}

/**
 * Se a porta de entrada da Retrospectiva aparece: o aluno treinou o mínimo e
 * ainda estamos dentro do prazo. Não há limite inferior para `today`, quem
 * barra o início é a janela (`retroWindow`), não a porta.
 */
export function shouldShowEntry(treinos: number, today: string): boolean {
  return treinos >= MIN_TREINOS && today <= ENTRY_UNTIL
}
