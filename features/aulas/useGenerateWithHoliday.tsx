'use client'
// features/aulas/useGenerateWithHoliday.tsx
// Os botões de gerar UMA data (dia, turma, calendário do painel) recebem
// `holiday` quando a data é feriado e nada foi gerado. Este hook pergunta ao
// admin e, se ele confirmar, chama de novo com `evenIfHoliday`. Um lugar só para
// os três botões fazerem a mesma pergunta com o mesmo texto.
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { holidayLabel, type Holiday } from '@/lib/aulas/holidays'
import { formatDate } from '@/lib/utils/dateHelpers'

export function useGenerateWithHoliday() {
  const { confirm, dialog } = useConfirm()

  /** Devolve o resultado final, ou null se o admin desistiu no feriado. */
  async function run<R extends { holiday?: Holiday }>(
    generate: (evenIfHoliday: boolean) => Promise<R>,
  ): Promise<R | null> {
    const first = await generate(false)
    if (!first.holiday) return first
    const { ok } = await confirm({
      title: `${formatDate(first.holiday.date, "dd/MM")} é feriado`,
      message:
        `${holidayLabel(first.holiday)}.\n` +
        'A grade não gera aula em feriado. Gerar as aulas deste dia mesmo assim? Os alunos fixos voltam a ser reservados.',
      confirmLabel: 'Gerar mesmo assim',
      cancelLabel: 'Não gerar',
    })
    if (!ok) return null
    return generate(true)
  }

  return { run, dialog }
}

/** "pulou o feriado de 25/12 (Natal)" — para a resposta da geração em lote. */
export function describeSkippedHolidays(holidays: Holiday[] | undefined): string | null {
  if (!holidays || holidays.length === 0) return null
  const list = holidays.map((h) => `${formatDate(h.date, 'dd/MM')} (${h.name})`).join(', ')
  return `${holidays.length === 1 ? 'feriado pulado' : 'feriados pulados'}: ${list}`
}
