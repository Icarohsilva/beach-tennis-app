import { describe, it, expect } from 'vitest'
import { buildAttentionSignals, totalAttentionCount } from './attentionQueue'

describe('buildAttentionSignals', () => {
  const zero = { trialsPending: 0, dayUseReceiptsToReview: 0, wellhubChecksToReview: 0, dayUseUnpaid: 0 }

  it('não lista nenhum sinal quando tudo está em zero', () => {
    expect(buildAttentionSignals(zero)).toEqual([])
  })

  it('lista só os sinais com contagem maior que zero', () => {
    const signals = buildAttentionSignals({ ...zero, wellhubChecksToReview: 2 })
    expect(signals).toHaveLength(1)
    expect(signals[0].id).toBe('wellhub')
    expect(signals[0].count).toBe(2)
  })

  it('cada sinal tem um href pra onde resolver', () => {
    const signals = buildAttentionSignals({ ...zero, dayUseReceiptsToReview: 1, dayUseUnpaid: 1 })
    for (const signal of signals) expect(signal.href.startsWith('/admin/')).toBe(true)
  })

  it('inclui os três sinais com id, rótulo e href corretos quando todos têm contagem', () => {
    const signals = buildAttentionSignals({
      trialsPending: 0,
      dayUseReceiptsToReview: 2,
      wellhubChecksToReview: 1,
      dayUseUnpaid: 3,
    })
    expect(signals).toEqual([
      { id: 'dayuse-receipts', label: 'Comprovante de day use a conferir', count: 2, href: '/admin/grade/dayuse' },
      { id: 'wellhub', label: 'Check-in Wellhub a conferir', count: 1, href: '/admin/wellhub' },
      { id: 'dayuse-unpaid', label: 'Day use confirmado sem pagamento', count: 3, href: '/admin/grade/dayuse' },
    ])
  })
})

describe('totalAttentionCount', () => {
  it('soma os quatro sinais, incluindo experimentais', () => {
    expect(totalAttentionCount({
      trialsPending: 2,
      dayUseReceiptsToReview: 1,
      wellhubChecksToReview: 0,
      dayUseUnpaid: 3,
    })).toBe(6)
  })

  it('é zero quando tudo está zerado', () => {
    expect(totalAttentionCount({
      trialsPending: 0,
      dayUseReceiptsToReview: 0,
      wellhubChecksToReview: 0,
      dayUseUnpaid: 0,
    })).toBe(0)
  })

  it('conta trialsPending mesmo sozinho, mesmo não aparecendo como sinal listado', () => {
    expect(totalAttentionCount({
      trialsPending: 10,
      dayUseReceiptsToReview: 0,
      wellhubChecksToReview: 0,
      dayUseUnpaid: 0,
    })).toBe(10)
  })
})
