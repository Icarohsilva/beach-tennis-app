// lib/landing/showcase.ts
//
// Os números que a landing exibe saem DAQUI, e aqui eles são derivados das
// mesmas constantes que o app roda. A vitrine mostrava "10 pontos por presença"
// digitado no JSX; mudar DEFAULT_LIGA_WEIGHTS deixava a página prometendo um
// peso que o motor não paga mais, e isso não quebra build nem teste — só mente
// para quem está decidindo se assina.
//
// Puro: sem React, sem banco, sem `async`. É a configuração DE FÁBRICA, que é
// o que a vitrine pode honestamente mostrar — a academia pode ter mudado os
// pesos dela, e a página não fala da academia de ninguém.
import { DEFAULT_LIGA_WEIGHTS } from '@/lib/liga/points'
import { DIVISION_ORDER, type Division } from '@/lib/liga/divisions'
import { MEDALS } from '@/lib/liga/medals'
import { CANCELLATION_WINDOW_HOURS } from '@/lib/utils/creditRules'
import { AUTO_ENTRY_CUTOFF_HOURS } from '@/lib/aulas/waitlistPromotion'

export interface LigaPointRow {
  label: string
  points: number
}

/**
 * As quatro fontes de ponto que valem a pena mostrar, na ordem em que contam a
 * história: aparecer na quadra vale mais que tudo, e torneio vale mais que
 * presença solta.
 */
export function ligaPointRows(): LigaPointRow[] {
  return [
    { label: 'Presença na aula', points: DEFAULT_LIGA_WEIGHTS.attendance },
    { label: 'Semana sem faltar', points: DEFAULT_LIGA_WEIGHTS.streakWeek },
    { label: 'Entrar num torneio', points: DEFAULT_LIGA_WEIGHTS.tournamentEntry },
    { label: 'Vencer o torneio', points: DEFAULT_LIGA_WEIGHTS.tournamentWin },
  ]
}

/**
 * A escada, na ordem real de DIVISION_ORDER. O rótulo é derivado da chave em vez
 * de mapeado à mão: divisão nova aparece sozinha, sem este arquivo ficar para trás.
 */
export function ligaDivisions(): { key: Division; label: string }[] {
  return DIVISION_ORDER.map((key) => ({
    key,
    label: key.charAt(0).toUpperCase() + key.slice(1),
  }))
}

/** Os primeiros `count` rótulos do catálogo de medalhas. */
export function showcaseMedalLabels(count: number): string[] {
  return MEDALS.slice(0, count).map((m) => m.label)
}

/**
 * As duas regras de aula que a vitrine cita de nome. São específicas de
 * propósito: quem já paga por sistema reconhece a regra, e é isso que separa
 * "mais um SaaS" de "isso foi feito por quem roda arena".
 */
export function classRuleHighlights(): { label: string; value: string }[] {
  return [
    {
      label: 'Cancelou a tempo, vira crédito',
      value: `até ${CANCELLATION_WINDOW_HOURS}h antes`,
    },
    {
      label: 'A fila de espera entra sozinha',
      value: `até ${AUTO_ENTRY_CUTOFF_HOURS}h antes`,
    },
  ]
}
