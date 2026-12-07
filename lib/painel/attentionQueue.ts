// Sinais de pendência operacional que já existem espalhados em telas próprias
// (day use, Wellhub), resumidos numa fila só no dashboard. Puro: quem chama já
// trouxe as contagens prontas do banco.
//
// "Aulas experimentais pendentes" não vira um `AttentionSignal` aqui — ela já
// tem cards com Confirmar/Excluir no dashboard, e resumir isso numa linha de
// contagem perderia a ação direta. `trialsPending` entra só na soma do total.

export interface AttentionSignalCounts {
  trialsPending: number
  dayUseReceiptsToReview: number
  wellhubChecksToReview: number
  dayUseUnpaid: number
}

export interface AttentionSignal {
  id: string
  label: string
  count: number
  href: string
}

export function buildAttentionSignals(counts: AttentionSignalCounts): AttentionSignal[] {
  const all: AttentionSignal[] = [
    {
      id: 'dayuse-receipts',
      label: 'Comprovante de day use a conferir',
      count: counts.dayUseReceiptsToReview,
      href: '/admin/grade/dayuse',
    },
    {
      id: 'wellhub',
      label: 'Check-in Wellhub a conferir',
      count: counts.wellhubChecksToReview,
      href: '/admin/wellhub',
    },
    {
      id: 'dayuse-unpaid',
      label: 'Day use confirmado sem pagamento',
      count: counts.dayUseUnpaid,
      href: '/admin/grade/dayuse',
    },
  ]
  return all.filter((signal) => signal.count > 0)
}

export function totalAttentionCount(counts: AttentionSignalCounts): number {
  return (
    counts.trialsPending
    + counts.dayUseReceiptsToReview
    + counts.wellhubChecksToReview
    + counts.dayUseUnpaid
  )
}
