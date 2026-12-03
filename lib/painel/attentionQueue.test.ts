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
})
