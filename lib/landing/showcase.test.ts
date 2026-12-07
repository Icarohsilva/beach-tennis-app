// lib/landing/showcase.test.ts
//
// O que estes testes seguram é a vitrine não mentir. A landing exibe peso de
// ponto, escada de divisão e janela de cancelamento; se esses números forem
// digitados no JSX, mudar o motor deixa a página prometendo o que o app não
// paga mais — e ninguém descobre, porque página não quebra, só mente.
import { describe, it, expect } from 'vitest'
import { ligaPointRows, ligaDivisions, showcaseMedalLabels, classRuleHighlights } from './showcase'
import { DEFAULT_LIGA_WEIGHTS } from '@/lib/liga/points'
import { DIVISION_ORDER } from '@/lib/liga/divisions'
import { MEDALS } from '@/lib/liga/medals'
import { CANCELLATION_WINDOW_HOURS } from '@/lib/utils/creditRules'
import { AUTO_ENTRY_CUTOFF_HOURS } from '@/lib/aulas/waitlistPromotion'

describe('showcase da landing', () => {
  it('os pontos vêm dos pesos de fábrica, não de número digitado', () => {
    expect(ligaPointRows().map((r) => r.points)).toEqual([
      DEFAULT_LIGA_WEIGHTS.attendance,
      DEFAULT_LIGA_WEIGHTS.streakWeek,
      DEFAULT_LIGA_WEIGHTS.tournamentEntry,
      DEFAULT_LIGA_WEIGHTS.tournamentWin,
    ])
  })

  it('as divisões saem na ordem real da escada', () => {
    expect(ligaDivisions().map((d) => d.key)).toEqual(DIVISION_ORDER)
  })

  it('as medalhas mostradas existem no catálogo', () => {
    const labels = MEDALS.map((m) => m.label)
    for (const shown of showcaseMedalLabels(3)) expect(labels).toContain(shown)
  })

  it('as regras de aula citam as constantes reais', () => {
    const texto = classRuleHighlights().map((h) => h.value).join(' ')
    expect(texto).toContain(String(CANCELLATION_WINDOW_HOURS))
    expect(texto).toContain(String(AUTO_ENTRY_CUTOFF_HOURS))
  })
})
